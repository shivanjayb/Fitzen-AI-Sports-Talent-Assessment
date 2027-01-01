import AuthenticationServices
import CryptoKit
import SwiftUI

private let project = "https://rmaheshfcwbwspgujghe.supabase.co"
private let publishable = "sb_publishable_7qXTu55xLba0yb5Uz2uRTQ_56kzYISJ"
private let callback = "fitzenios://auth/callback"

private enum LoginIssue: String, Error {
  case confirm = "Confirm your email before signing in."
  case credentials =
    "Check your email and password. If you joined with Google, use Continue with Google."
  case profile = "Finish your leaderboard profile in Profile before asking a coach."
  case parentConsent = "Your account needs parent confirmation before contacting a coach."
  case unavailableCoach = "This coach is no longer available. Refresh the list."
  case expired =
    "Your session has expired. Sign out and sign in again to resume syncing. Your local records are safe."
  case rate = "Too many attempts. Wait a few minutes before trying again."
}

private enum Credentials {
  static let query: [String: Any] = [
    kSecClass as String: kSecClassGenericPassword,
    kSecAttrService as String: "app.fitzen.nativeios", kSecAttrAccount as String: "auth.v1",
  ]
  static func read() -> JSON {
    var params = query
    params[kSecReturnData as String] = true
    var result: CFTypeRef?
    guard SecItemCopyMatching(params as CFDictionary, &result) == errSecSuccess,
      let d = result as? Data, let value = try? JSONSerialization.jsonObject(with: d) as? JSON
    else { return [:] }
    return value
  }
  static func set(_ session: JSON) throws {
    if session.isEmpty {
      let status = SecItemDelete(query as CFDictionary)
      guard status == errSecSuccess || status == errSecItemNotFound else {
        throw CocoaError(.fileWriteNoPermission)
      }
      return
    }
    let update = [kSecValueData as String: try JSONSerialization.data(withJSONObject: session)]
    let status = SecItemUpdate(query as CFDictionary, update as CFDictionary)
    if status == errSecSuccess { return }
    var create = query
    create[kSecValueData as String] = update[kSecValueData as String]
    create[kSecAttrAccessible as String] = kSecAttrAccessibleWhenUnlockedThisDeviceOnly
    guard status == errSecItemNotFound, SecItemAdd(create as CFDictionary, nil) == errSecSuccess
    else { throw CocoaError(.fileWriteNoPermission) }
  }
}
@MainActor
final class Account: NSObject, ObservableObject, ASWebAuthenticationPresentationContextProviding {
  #if DEBUG && targetEnvironment(simulator)
    // Exercise the actual callback, account change and sync paths without a browser,
    // Keychain access or network traffic. Never compiled into a phone build.
    private static let testingLogin = ProcessInfo.processInfo.arguments.contains(
      "-testLoginResponse")
    @Published private(set) var session: JSON = testingLogin ? [:] : Credentials.read()
    private func fixture(_ path: String, body: Any?) throws -> Any {
      if path == "/auth/v1/token?grant_type=pkce",
        let fields = body as? JSON, fields.str("auth_code") == "local-test",
        !fields.str("code_verifier").isEmpty
      {
        return [
          "user": ["id": UUID().uuidString, "email": "test@example.invalid"],
          "access_token": "fixture", "refresh_token": "fixture", "expires_in": 3600,
        ] as JSON
      }
      guard signed, body == nil else { throw URLError(.unsupportedURL) }
      if path.hasPrefix("/rest/v1/profiles?id=eq." + owner) {
        return [["display_name": "Sam"]]
      }
      if path.hasPrefix("/rest/v1/training_log?user_id=eq." + owner) {
        return [
          [
            "id": UUID().uuidString, "title": "Fixture row", "unit": "reps", "amount": 5,
            "recorded_at": "2026-12-26T12:00:00Z",
          ] as JSON
        ]
      }
      guard path.hasPrefix("/rest/v1/"), path.contains("user_id=eq." + owner)
      else { throw URLError(.unsupportedURL) }
      return [JSON]()
    }
  #else
    @Published private(set) var session = Credentials.read()
  #endif

  private func saveCredentials(_ value: JSON) throws {
    #if DEBUG && targetEnvironment(simulator)
      if Self.testingLogin { return }
    #endif
    try Credentials.set(value)
  }
  @Published var message = ""
  @Published var busy = false
  @Published var profile: JSON = [:]
  @Published var ranks: [JSON] = []
  @Published var manual: [JSON] = []
  @Published var wellness: [JSON] = []
  @Published private(set) var importedHealth: [Record] = []
  @Published var remote: [Assessment] = []
  @Published var boardTitle = ""
  private weak var queuedSync: Journal?
  @Published private(set) var waitingForGoogle = false
  private var pendingGoogle: (id: UUID, verifier: String)?
  private var browser: ASWebAuthenticationSession?
  var owner: String { session.str("id") }
  var signed: Bool { !owner.isEmpty }

  // The shared training_log has one numeric column. Match Android's syncTitle representation.
  static func syncTitle(_ title: String, weightKg: Double?) -> String {
    let title = title.trimmingCharacters(in: .whitespacesAndNewlines)
    var suffix = ""
    if let kg = weightKg, kg.isFinite, kg > 0 {
      let number = String(kg)
      let label = number.hasSuffix(".0") ? String(number.dropLast(2)) : number
      suffix = " · " + label + " kg"
    }
    // Leave room for the suffix without splitting a composed character or surrogate pair.
    let budget = 100 - suffix.utf16.count
    var prefix = ""
    for character in title {
      guard prefix.utf16.count + String(character).utf16.count <= budget else { break }
      prefix.append(character)
    }
    return prefix + suffix
  }

  private static func allowsCloud(owner: String, journalOwner: String, demo: Bool) -> Bool {
    !owner.isEmpty && !demo && owner == journalOwner
  }

  #if DEBUG
    static func offlineChecks() -> Bool {
      let long = syncTitle(String(repeating: "🏋️", count: 120), weightKg: 12.5)
      let water: JSON = [
        "id": UUID().uuidString, "recorded_at": "2026-12-01T12:01:35.003Z", "unit": "ml",
        "amount": 250.0,
      ]
      let meal: JSON = [
        "id": UUID().uuidString, "recorded_on": "2026-12-01", "kind": "nutrition", "title": "Roti",
        "values": ["calories": 120.0, "protein": 3.0],
      ]
      let readings = importedEntries([water, water, [:]], wellness: [meal, meal, [:]])
      return readings.count == 2 && readings.first?.amount == 250 && readings.last?.protein == 3
        && long.utf16.count <= 100 && long.hasSuffix(" · 12.5 kg")
        && syncTitle(" Squat ", weightKg: 10) == "Squat · 10 kg"
        && syncTitle("Water", weightKg: nil) == "Water"
        && syncTitle("Set", weightKg: .nan) == "Set"
        && !allowsCloud(owner: "", journalOwner: "", demo: false)
        && !allowsCloud(owner: "one", journalOwner: "two", demo: false)
        && !allowsCloud(owner: "one", journalOwner: "one", demo: true)
        && allowsCloud(owner: "one", journalOwner: "one", demo: false)
        && callbackCode(URL(string: "fitzenios://auth/callback?code=abc")!) == "abc"
        && callbackCode(URL(string: "fitzenios://auth/callback?code=%20")!) == nil
        && callbackCode(URL(string: "fitzenios://auth/callback?code=abc&error_code=failed")!) == nil
        && callbackCode(URL(string: "fitzenios://auth/callback?code=abc#access_token=invalid")!)
          == nil
    }
  #endif

  func includesCloud(_ journal: Journal) -> Bool {
    Self.allowsCloud(owner: owner, journalOwner: journal.owner, demo: journal.demo)
  }

  func combinedReports(_ journal: Journal) -> [Assessment] {
    guard includesCloud(journal) else { return journal.reports }
    return (journal.reports + remote).sorted { $0.date > $1.date }
  }

  // Cloud entries remain read-only. Never include them in journal.records or
  // they would be uploaded again as new device entries.
  static func importedEntries(_ rows: [JSON], wellness: [JSON]) -> [Record] {
    var seen = Set<UUID>()
    var entries = [Record]()
    for row in rows where row.str("unit") == "ml" {
      let amount = row.num("amount")
      let stamp = row.str("recorded_at")
      guard let id = UUID(uuidString: row.str("id")), amount > 0, amount <= 5000,
        let date = (try? Date(stamp, strategy: .iso8601))
          ?? (try? Date(stamp, strategy: .iso8601.time(includingFractionalSeconds: true))),
        seen.insert(id).inserted
      else { continue }
      entries.append(
        Record(id: id, date: date, title: "Water", amount: amount, unit: "ml", source: "Account"))
    }
    let day = DateFormatter()
    day.locale = Locale(identifier: "en_US_POSIX")
    day.dateFormat = "yyyy-MM-dd"
    for row in wellness where row.str("kind") == "nutrition" {
      let values = row.obj("values")
      let kcal = values.num("calories")
      guard let id = UUID(uuidString: row.str("id")), kcal > 0, kcal <= 10000,
        let date = day.date(from: row.str("recorded_on")), seen.insert(id).inserted
      else { continue }
      func grams(_ key: String) -> Double? {
        guard let n = values[key] as? Double, (0...1000).contains(n) else { return nil }
        return n
      }
      // Meals carry a day rather than a reliable time of consumption.
      entries.append(
        Record(
          id: id, date: date, title: row.str("title"), amount: kcal, unit: "kcal",
          source: "Account", note: row.str("note"), protein: grams("protein"),
          carbs: grams("carbs"), fat: grams("fat")))
    }
    return entries
  }

  static func cloudTrainingDates(_ rows: [JSON]) -> [Date] {
    rows.compactMap { row in
      guard ["reps", "attempts", "sec"].contains(row.str("unit")) else { return nil }
      let value = row.str("recorded_at")
      return (try? Date(value, strategy: .iso8601))
        ?? (try? Date(value, strategy: .iso8601.time(includingFractionalSeconds: true)))
    }
  }

  var displayName: String {
    let profileName = profile.str("display_name").trimmingCharacters(in: .whitespacesAndNewlines)
    if !profileName.isEmpty { return profileName }
    let googleName = session.str("name")
    return googleName.isEmpty ? "Athlete" : googleName
  }
  func presentationAnchor(for session: ASWebAuthenticationSession) -> ASPresentationAnchor {
    UIApplication.shared.connectedScenes.compactMap { ($0 as? UIWindowScene)?.keyWindow }.first
      ?? ASPresentationAnchor()
  }
  func request(_ path: String, _ body: Any? = nil, method: String? = nil) async throws -> Any {
    #if DEBUG && targetEnvironment(simulator)
      if Self.testingLogin {
        let response = try fixture(path, body: body)
        return try JSONSerialization.jsonObject(
          with: JSONSerialization.data(withJSONObject: response))
      }
    #endif
    guard let url = URL(string: project + path) else { throw URLError(.badURL) }
    var r = URLRequest(url: url, cachePolicy: .reloadIgnoringLocalCacheData, timeoutInterval: 20)
    r.setValue(publishable, forHTTPHeaderField: "apikey")
    if path.hasPrefix("/rest/") || path.contains("logout") {
      guard signed, !session.str("access_token").isEmpty else { throw LoginIssue.expired }
      r.setValue("Bearer " + session.str("access_token"), forHTTPHeaderField: "Authorization")
    }
    if let method { r.httpMethod = method }
    if let body {
      r.httpMethod = method ?? "POST"
      r.setValue("application/json", forHTTPHeaderField: "Content-Type")
      if path.contains("on_conflict") {
        r.setValue("resolution=ignore-duplicates,return=minimal", forHTTPHeaderField: "Prefer")
      }
      r.httpBody = try JSONSerialization.data(withJSONObject: body)
    }
    let (bytes, response) = try await URLSession.shared.data(for: r)
    guard let http = response as? HTTPURLResponse, (200..<300).contains(http.statusCode) else {
      if path.hasPrefix("/auth/"),
        let data = try? JSONSerialization.jsonObject(with: bytes) as? JSON
      {
        switch data.str("error_code") {
        case "email_not_confirmed": throw LoginIssue.confirm
        case "invalid_credentials": throw LoginIssue.credentials
        case "refresh_token_not_found", "refresh_token_already_used", "session_not_found":
          throw LoginIssue.expired
        case "over_request_rate_limit", "over_email_send_rate_limit": throw LoginIssue.rate
        default: break
        }
      }
      if path.hasSuffix("/rpc/ask_coach"),
        let data = try? JSONSerialization.jsonObject(with: bytes) as? JSON
      {
        switch data.str("message") {
        case "create your profile first": throw LoginIssue.profile
        case "a parent must confirm your account before you can contact a coach":
          throw LoginIssue.parentConsent
        case "coach not found": throw LoginIssue.unavailableCoach
        default: break
        }
      }
      throw URLError(.badServerResponse)
    }
    if bytes.isEmpty { return JSON() }
    return try JSONSerialization.jsonObject(with: bytes, options: [.fragmentsAllowed])
  }
  func authorize(_ endpoint: String, _ fields: JSON) async throws {
    guard let result = try await request("/auth/v1/" + endpoint, fields) as? JSON else {
      throw URLError(.cannotParseResponse)
    }
    let user = result.obj("user")
    if result.str("access_token").isEmpty && endpoint == "signup" {
      message = "Check your email to confirm, then sign in."
      return
    }
    guard UUID(uuidString: user.str("id")) != nil, !result.str("refresh_token").isEmpty,
      !result.str("access_token").isEmpty, !signed || owner == user.str("id")
    else { throw URLError(.userAuthenticationRequired) }
    let next: JSON = [
      "name": user.obj("user_metadata").str("full_name"),
      "id": user.str("id"), "email": user.str("email"), "access_token": result.str("access_token"),
      "refresh_token": result.str("refresh_token"),
      "expires": Date().timeIntervalSince1970 + result.num("expires_in"),
    ]
    try saveCredentials(next)
    session = next
  }
  func run(_ activity: @escaping () async throws -> Void) {
    guard !busy && !waitingForGoogle else { return }
    busy = true
    message = ""
    Task {
      defer {
        busy = false
        if let journal = queuedSync {
          queuedSync = nil
          sync(journal)
        }
      }
      do {
        if signed && session.num("expires") < Date().timeIntervalSince1970 + 90 {
          try await authorize(
            "token?grant_type=refresh_token", ["refresh_token": session.str("refresh_token")])
        }
        try await activity()
      } catch let issue as LoginIssue {
        message = issue.rawValue
      } catch {
        message =
          signed
          ? "Couldn’t sync. Local sets are safe. Check your connection or sign in again."
          : "Sign-in failed. Check your connection, provider or email details."
      }
    }
  }
  func signOut() {
    guard !busy && !waitingForGoogle else { return }
    do {
      try saveCredentials([:])
      queuedSync = nil
      session = [:]
      profile = [:]
      ranks = []
      manual = []
      wellness = []
      importedHealth = []
      remote = []
      boardTitle = ""
      message = ""
    } catch { message = "Couldn’t clear this sign-in. Try again." }
  }
  func google() {
    guard !signed, !waitingForGoogle, !busy else { return }
    message = ""
    let attempt = UUID()
    let verifier = UUID().uuidString + UUID().uuidString
    let challenge = Data(SHA256.hash(data: Data(verifier.utf8))).base64EncodedString()
      .replacingOccurrences(of: "+", with: "-").replacingOccurrences(of: "/", with: "_")
      .replacingOccurrences(of: "=", with: "")
    var parts = URLComponents(string: project + "/auth/v1/authorize")
    parts?.queryItems = [
      URLQueryItem(name: "provider", value: "google"),
      URLQueryItem(name: "redirect_to", value: callback),
      URLQueryItem(name: "code_challenge", value: challenge),
      URLQueryItem(name: "code_challenge_method", value: "s256"),
    ]
    guard let url = parts?.url else { return }
    let flow = ASWebAuthenticationSession(url: url, callbackURLScheme: "fitzenios") {
      [weak self] url, error in
      Task { @MainActor in
        guard let self, self.pendingGoogle?.id == attempt else { return }
        if let url {
          self.receiveGoogle(url, fromBrowser: true)
        } else {
          self.clearGoogle()
          self.message =
            (error as? ASWebAuthenticationSessionError)?.code == .canceledLogin
            ? "Sign-in cancelled." : "Google couldn’t open. Try again or use email."
        }
      }
    }
    flow.presentationContextProvider = self
    pendingGoogle = (attempt, verifier)
    waitingForGoogle = true
    #if DEBUG && targetEnvironment(simulator)
      if Self.testingLogin {
        receiveGoogle(URL(string: callback + "?code=local-test")!, fromBrowser: true)
        return
      }
    #endif
    browser = flow
    if !flow.start() {
      clearGoogle()
      message = "Unable to open Google sign-in."
    }
  }

  private func clearGoogle() {
    pendingGoogle = nil
    waitingForGoogle = false
    browser = nil
  }

  static func callbackCode(_ url: URL) -> String? {
    guard url.scheme == "fitzenios", url.host == "auth", url.path == "/callback",
      url.user == nil, url.password == nil, url.port == nil, url.fragment == nil,
      let items = URLComponents(url: url, resolvingAgainstBaseURL: false)?.queryItems,
      !items.contains(where: { ["error", "error_code", "error_description"].contains($0.name) })
    else { return nil }
    let codes = items.filter { $0.name == "code" }
    guard codes.count == 1, let code = codes.first?.value, !code.isEmpty,
      code.rangeOfCharacter(from: .whitespacesAndNewlines) == nil
    else { return nil }
    return code
  }

  func receiveGoogle(_ url: URL, fromBrowser: Bool = false) {
    guard let pending = pendingGoogle, !signed else { return }
    guard let code = Self.callbackCode(url) else {
      if fromBrowser {
        clearGoogle()
        message = "Google didn’t return a sign-in code. Please try again."
      }
      return
    }
    let current = browser
    clearGoogle()
    if !fromBrowser { current?.cancel() }
    run {
      try await self.authorize(
        "token?grant_type=pkce",
        [
          "auth_code": code, "code_verifier": pending.verifier,
        ])
    }
  }
  func sync(_ journal: Journal) {
    guard includesCloud(journal) else { return }
    if busy {
      queuedSync = journal
      return
    }
    run {
      let uid = self.owner
      let filter = "?user_id=eq." + uid
      let profiles =
        try await self.request(
          "/rest/v1/profiles?id=eq." + uid + "&select=display_name,public_boards,birth_year")
        as? [JSON]
      self.profile = profiles?.first ?? [:]
      let key = "synced." + uid
      var sent = Set((UserDefaults.standard.stringArray(forKey: key) ?? []).map { $0.lowercased() })
      let attempts = journal.reports.filter {
        $0.raw.str("source") != "demo" && !sent.contains($0.id.lowercased())
      }.map(\.raw)
      let day = DateFormatter()
      day.locale = Locale(identifier: "en_US_POSIX")
      day.dateFormat = "yyyy-MM-dd"
      let entries: [JSON] = journal.records.filter {
        !sent.contains($0.id.uuidString.lowercased())
      }.map { e in
        var row: JSON = [
          "manual": e.source == "Manual", "id": e.id.uuidString,
          "time": e.date.timeIntervalSince1970 * 1000,
          "day": day.string(from: e.date),
          "title": Self.syncTitle(e.title, weightKg: e.source == "Manual" ? e.weightKg : nil),
          "unit": e.unit, "amount": e.amount,
          "note": e.note,
        ]
        if e.title == "Heart rate" { row["unit"] = "heart rate" }
        row["protein"] = e.protein
        row["carbs"] = e.carbs
        row["fat"] = e.fat
        return row
      }
      let payload = try JSONSerialization.data(
        withJSONObject: ["owner": uid, "attempts": attempts, "entries": entries] as JSON)
      guard let engine = PracticeEngine(),
        let plan = engine.object("accountRows", [String(decoding: payload, as: UTF8.self)])
      else { throw URLError(.cannotParseResponse) }
      for (name, table) in [
        ("sessions", "sessions"), ("wellness", "wellness_records"), ("manual", "training_log"),
        ("results", "results"),
      ] {
        if name == "results" && self.profile.isEmpty { continue }
        let rows = plan.rows(name)
        for i in stride(from: 0, to: rows.count, by: 20) {
          let batch = Array(rows[i..<min(i + 20, rows.count)])
          _ = try await self.request("/rest/v1/" + table + "?on_conflict=id", batch)
        }
      }
      let deferred = Set(self.profile.isEmpty ? plan.rows("results").map { $0.str("id") } : [])
      for row in plan.rows("sessions") + plan.rows("wellness") + plan.rows("manual")
      where !deferred.contains(row.str("id")) {
        sent.insert(row.str("id").lowercased())
      }
      UserDefaults.standard.set(Array(sent), forKey: key)
      let rows = try await self.request(
        "/rest/v1/sessions" + filter
          + "&select=id,source,started_at,data&order=started_at.desc&limit=100")
      let bytes = try JSONSerialization.data(withJSONObject: rows)
      guard let output = engine.call("cloudReports", [String(decoding: bytes, as: UTF8.self)]),
        let decoded = try JSONSerialization.jsonObject(with: Data(output.utf8)) as? [JSON]
      else { throw URLError(.cannotParseResponse) }
      let local = Set(journal.reports.map { $0.id.lowercased() })
      self.remote = decoded.filter { !local.contains($0.str("id").lowercased()) }.map {
        var raw = $0
        raw["captured"] = raw.num("captured") / 1000
        return Assessment(raw: raw)
      }
      let wellnessRows =
        try await self.request(
          "/rest/v1/wellness_records" + filter
            + "&deleted_at=is.null&select=id,kind,recorded_on,title,values,note&order=updated_at.desc&limit=100"
        ) as? [JSON] ?? []
      let localIDs = Set(journal.records.map { $0.id.uuidString.lowercased() })
      let records =
        try await self.request(
          "/rest/v1/training_log" + filter + "&order=recorded_at.desc&limit=100") as? [JSON] ?? []
      let remoteHealth = wellnessRows.filter { !localIDs.contains($0.str("id").lowercased()) }
      let remoteLog = records.filter { !localIDs.contains($0.str("id").lowercased()) }
      self.importedHealth = Self.importedEntries(remoteLog, wellness: remoteHealth)
      let projected = Set(self.importedHealth.map { $0.id.uuidString.lowercased() })
      self.wellness = remoteHealth.filter { !projected.contains($0.str("id").lowercased()) }
      self.manual = remoteLog.filter { ["reps", "sec", "attempts"].contains($0.str("unit")) }
      self.message = "Updated " + Date().formatted(date: .omitted, time: .shortened)
    }
  }
}
struct SignInOptions: View {
  @EnvironmentObject var account: Account
  @State private var email = ""
  @State private var password = ""
  @State private var creating = false
  @State private var emailOpen = false
  @Environment(\.accessibilityReduceMotion) private var reduced

  var body: some View {
    VStack(alignment: .leading, spacing: 14) {
      Button {
        account.google()
      } label: {
        Label("Continue with Google", systemImage: "person.crop.circle.badge.checkmark")
      }.buttonStyle(FitPrimary())
      DisclosureGroup("Use email", isExpanded: $emailOpen) {
        VStack(spacing: 12) {
          Picker("Account action", selection: $creating) {
            Text("Sign in").tag(false)
            Text("Create account").tag(true)
          }.pickerStyle(.segmented)
          TextField("Email", text: $email).textInputAutocapitalization(.never)
            .autocorrectionDisabled().keyboardType(.emailAddress).textContentType(.emailAddress)
          SecureField(creating ? "Password · 8+ characters" : "Password", text: $password)
            .textContentType(creating ? .newPassword : .password)
          Button(creating ? "Create account" : "Sign in") {
            let action = creating ? "signup" : "token?grant_type=password"
            let fields = [
              "email": email.trimmingCharacters(in: .whitespacesAndNewlines),
              "password": password,
            ]
            account.run {
              try await account.authorize(action, fields)
              password = ""
            }
          }.buttonStyle(FitPrimary())
            .disabled(
              email.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty || password.isEmpty
                || (creating && password.count < 8))
        }.padding(.top, 12)
      }.font(.headline).padding(.vertical, 6)
      if account.busy || account.waitingForGoogle { ProgressView("Signing in…") }
      if !account.message.isEmpty {
        Text(account.message).font(.callout).foregroundStyle(.secondary)
      }
    }.textFieldStyle(FitField()).disabled(account.busy || account.waitingForGoogle)
      .animation(reduced ? nil : .smooth(duration: 0.28), value: emailOpen)
  }
}

struct SignInSheet: View {
  @Environment(\.dismiss) private var dismiss
  @EnvironmentObject var account: Account
  var body: some View {
    Page {
      HStack {
        Brand()
        Spacer()
        Button("Close") { dismiss() }.buttonStyle(FitButton())
          .disabled(account.busy || account.waitingForGoogle)
      }.padding(.top, 12)
      ZStack(alignment: .bottomLeading) {
        Artwork("runner_coast.webp")
        LinearGradient(
          colors: [.clear, midnight.opacity(0.91)], startPoint: .top, endPoint: .bottom)
        Text("Sign in").font(.largeTitle.bold()).foregroundStyle(.white).padding(20)
      }.frame(height: 195).clipShape(.rect(cornerRadius: 30))
      VStack(alignment: .leading, spacing: 18) {
        Text("Bring your training history to this iPhone. Guest entries stay on this device.")
          .font(.subheadline)
        SignInOptions()
      }.panel()
    }.preferredColorScheme(.light).tint(midnight).presentationDragIndicator(.visible)
      .interactiveDismissDisabled(account.busy || account.waitingForGoogle)
      .onChange(of: account.signed) { _, signed in if signed { dismiss() } }
  }
}

struct AccountPanel: View {
  @EnvironmentObject var account: Account
  @EnvironmentObject var journal: Journal
  @State var name = ""
  @State var year = ""
  @State var publish = false
  @State var exercise = "bodyweight-squat"
  @State private var confirmSignOut = false
  private var displayName: String { name.trimmingCharacters(in: .whitespacesAndNewlines) }
  private var validProfile: Bool {
    guard !displayName.isEmpty, displayName.unicodeScalars.count <= 40, let birth = Int(year) else {
      return false
    }
    return (1920...Calendar(identifier: .gregorian).component(.year, from: Date())).contains(birth)
  }
  var body: some View {
    VStack(alignment: .leading, spacing: 12) {
      if !account.signed {
        Text("Sign in").font(.title2.bold())
        Text("Sync your training across devices. Guest entries stay on this iPhone.").font(
          .subheadline)
        SignInOptions()
      } else {
        Label("Signed in", systemImage: "checkmark.seal.fill").foregroundStyle(Color.teal).bold()
        Text(account.session.str("email")).font(.headline).textSelection(.enabled)
        if account.busy { ProgressView("Updating…") }
        if !account.message.isEmpty { Text(account.message).font(.caption) }
        DisclosureGroup("Coach messages") { CoachPanel(item: nil) }
        HStack {
          Button("Sync now") { account.sync(journal) }.buttonStyle(FitButton())
          Spacer()
          Button("Sign out") { confirmSignOut = true }.buttonStyle(FitButton())
            .confirmationDialog(
              "Sign out on this iPhone?", isPresented: $confirmSignOut, titleVisibility: .visible
            ) {
              Button("Sign out", role: .destructive) { account.signOut() }
              Button("Cancel", role: .cancel) {}
            } message: {
              Text("Your local account records will be available when you sign back in.")
            }
        }
        DisclosureGroup("Leaderboard") {
          if account.profile.isEmpty {
            Text("Leaderboard profile").font(.headline)
            TextField("Display name", text: $name)
            if displayName.unicodeScalars.count > 40 {
              Text("Use up to 40 characters.").font(.caption).foregroundStyle(.red)
            }
            TextField("Birth year", text: $year).keyboardType(.numberPad)
            Toggle("Share eligible results publicly", isOn: $publish)
            Button("Save profile") {
              account.run {
                _ = try await account.request(
                  "/rest/v1/profiles",
                  [
                    "id": account.owner, "display_name": displayName, "birth_year": Int(year) ?? 0,
                    "public_boards": publish,
                  ] as JSON)
                account.profile = ["display_name": displayName, "public_boards": publish]
                account.sync(journal)
              }
            }.buttonStyle(FitButton()).disabled(!validProfile)
          } else {
            Toggle(
              "Public leaderboard",
              isOn: Binding(
                get: { account.profile.flag("public_boards") },
                set: { value in
                  account.run {
                    _ = try await account.request(
                      "/rest/v1/profiles?id=eq." + account.owner, ["public_boards": value],
                      method: "PATCH")
                    account.profile["public_boards"] = value
                  }
                }))
            Picker("Exercise", selection: $exercise) {
              ForEach(journal.moves) { m in Text(m.name).tag(m.id) }
            }
            .onChange(of: exercise) { _, _ in
              account.ranks = []
              account.boardTitle = ""
            }
            Button("World leaderboard") {
              account.run {
                account.ranks =
                  try await account.request(
                    "/rest/v1/rpc/leaderboard", ["exercise": exercise, "scope": "world"]) as? [JSON]
                  ?? []
                account.boardTitle = journal.moves.first { $0.id == exercise }?.name ?? ""
              }
            }.buttonStyle(FitButton())
            Text(account.boardTitle).bold()
            if !account.boardTitle.isEmpty && account.ranks.isEmpty {
              Text("No eligible scores yet.")
            }
            ForEach(account.ranks.indices, id: \.self) { i in
              let row = account.ranks[i]
              HStack {
                Text(
                  "#\(Int(row.num("rank"))) " + row.str("display_name")
                    + (row.flag("is_me") ? " (you)" : ""))
                Spacer()
                Text(row.num("value").formatted() + " " + row.str("metric"))
              }
            }
          }
        }
      }
    }.textFieldStyle(FitField()).disabled(account.busy).panel()
  }
}

struct CoachPanel: View {
  @EnvironmentObject var account: Account
  let item: Assessment?
  @State var coaches: [JSON] = []
  @State var offers: [JSON] = []
  @State var connections: [JSON] = []
  @State var messages: [JSON] = []
  @State var coach: JSON = [:]
  @State var selected: JSON = [:]
  @State var draft = ""
  @State var confirm = false
  @State var loaded = false
  @State var end = false
  var thread: String { selected.str("id") }
  private var trimmedDraft: String {
    draft.trimmingCharacters(in: .whitespacesAndNewlines)
  }

  private func select(_ connection: JSON) {
    if thread != connection.str("id") {
      messages = []
      draft = ""
    }
    selected = connection
  }

  private func reloadConnections(open id: String) async throws {
    guard let rows = try await account.request("/rest/v1/rpc/my_connections", JSON()) as? [JSON]
    else { throw URLError(.cannotParseResponse) }
    connections = rows
    select(rows.first { $0.str("id") == id } ?? [:])
    loaded = true
    if !thread.isEmpty { try await loadMessages() }
  }

  func refresh() {
    account.run {
      if item != nil {
        coaches = try await account.request("/rest/v1/rpc/coach_directory", JSON()) as? [JSON] ?? []
        offers = try await account.request("/rest/v1/coach_offers?listed=eq.true") as? [JSON] ?? []
      }
      try await reloadConnections(open: thread)
    }
  }
  func loadMessages() async throws {
    let id = thread
    guard UUID(uuidString: id) != nil else { return }
    guard
      let rows = try await account.request(
        "/rest/v1/messages?connection_id=eq." + id + "&order=id.desc&limit=80") as? [JSON]
    else { throw URLError(.cannotParseResponse) }
    guard thread == id else { return }
    messages = Array(rows.reversed())
  }
  var body: some View {
    VStack(alignment: .leading, spacing: 10) {
      if !account.signed {
        Text("Sign in from Profile to ask a coach.")
      } else {
        HStack {
          Text("Coaching").font(.title2.bold())
          Spacer()
          Button("Refresh") { refresh() }.buttonStyle(FitButton())
        }
        if let item {
          if account.profile.isEmpty && loaded {
            Text(LoginIssue.profile.rawValue).font(.subheadline)
          }
          if coaches.isEmpty && loaded { Text("No coaches available yet.") }
          ForEach(coaches.indices, id: \.self) { i in
            let c = coaches[i]
            let offer = offers.first { $0.str("coach_id") == c.str("id") }
            VStack(alignment: .leading, spacing: 6) {
              Text(c.str("display_name") + (c.flag("temporary") ? " · Trial coach" : "")).bold()
              if let offer {
                Text(offer.str("expertise"))
                Text("₹\(Int(offer.num("rate_inr"))) per " + offer.str("billing_unit")).bold()
                if offer["athletes_coached"] is NSNumber {
                  Text("\(Int(offer.num("athletes_coached"))) athletes coached · self-reported")
                    .font(.caption)
                }
              } else {
                Text("Fees and expertise not listed")
              }
              Button("Ask about " + item.name) {
                coach = c
                confirm = true
              }.buttonStyle(FitButton()).disabled(account.profile.isEmpty)
            }.panel()
          }
        }
        Text("Conversations").font(.headline)
        if connections.isEmpty && loaded { Text("No requests yet.") }
        ForEach(connections.indices, id: \.self) { i in
          let c = connections[i]
          Button(c.str("other_name") + " · " + c.str("status")) {
            select(c)
            account.run { try await loadMessages() }
          }.buttonStyle(FitButton())
        }
        if !thread.isEmpty {
          Text(selected.str("other_name")).bold()
          ForEach(messages.indices, id: \.self) { i in
            let m = messages[i]
            let mine = m.str("sender") == account.owner
            Text(m.str("body")).textSelection(.enabled).padding(10).background(
              mine ? ember.opacity(0.2) : Color.white.opacity(0.6),
              in: .rect(cornerRadius: 14)
            )
            .frame(maxWidth: .infinity, alignment: mine ? .trailing : .leading)
            .accessibilityLabel((mine ? "You" : selected.str("other_name")) + ", " + m.str("body"))
          }
          if selected.str("status") == "accepted" {
            TextField("Your message", text: $draft, axis: .vertical).textFieldStyle(FitField())
            if trimmedDraft.unicodeScalars.count > 2000 {
              Text("Shorten your message to 2,000 characters.").font(.caption).foregroundStyle(.red)
            }
            Button("Send") {
              let id = thread
              let body = trimmedDraft
              account.run {
                _ = try await account.request(
                  "/rest/v1/messages", ["connection_id": id, "body": body])
                guard id == thread else { return }
                draft = ""
                do { try await loadMessages() } catch {
                  account.message = "Message sent. Refresh to see it."
                }
              }
            }.buttonStyle(FitButton()).disabled(
              trimmedDraft.isEmpty || trimmedDraft.unicodeScalars.count > 2000)
          } else if selected.str("status") == "pending" && selected.flag("started_by_me") {
            Text("Waiting for a response. Refresh to check for updates.").font(.subheadline)
          } else if selected.str("status") == "pending" {
            Text("Accepting enables chat and shares the athlete’s synced reports with the coach.")
            HStack {
              ForEach(["Accept", "Decline"], id: \.self) { choice in
                Button(choice) {
                  account.run {
                    let changed =
                      try await account.request(
                        "/rest/v1/rpc/answer_connection",
                        ["c": thread, "accept": choice == "Accept"] as JSON) as? Bool
                    try await reloadConnections(open: thread)
                    if changed != true { account.message = "This request has already changed." }
                  }
                }.buttonStyle(FitButton())
              }
            }
          }
          Button("End connection", role: .destructive) { end = true }
        }
        if account.busy { ProgressView() }
        Text(account.message).font(.caption)
      }
    }.disabled(account.busy)
      .task(id: account.owner) {
        guard account.signed else { return }
        // A background journal sync may still be using the account on first appearance.
        while account.busy {
          do { try await Task.sleep(for: .milliseconds(180)) } catch { return }
        }
        if account.signed && !Task.isCancelled { refresh() }
      }
      .alert("Share with " + coach.str("display_name") + "?", isPresented: $confirm) {
        Button("Cancel", role: .cancel) {}
        Button("Send request") {
          guard let item else { return }
          account.run {
            let result = try await account.request(
              "/rest/v1/rpc/ask_coach",
              [
                "coach": coach.str("id"), "exercise": item.exercise,
                "note": "Please review " + item.name + " · " + item.reading + " · " + item.verdict,
              ])
            guard let id = result as? String, UUID(uuidString: id) != nil else {
              account.message = "Refresh conversations to check your request."
              return
            }
            do {
              try await reloadConnections(open: id)
              account.message =
                selected.str("status") == "accepted"
                ? "Summary sent." : "Request pending. Only the first note is shared until accepted."
            } catch { account.message = "Refresh conversations to check your request." }
          }
        }
      } message: {
        Text(
          "Send this summary now. Once accepted, the coach can read past and future synced training reports until you disconnect. No payment is taken."
        )
      }
      .alert("Delete this conversation for both people and revoke access?", isPresented: $end) {
        Button("Cancel", role: .cancel) {}
        Button("End", role: .destructive) {
          account.run {
            guard UUID(uuidString: thread) != nil else { return }
            _ = try await account.request("/rest/v1/connections?id=eq." + thread, method: "DELETE")
            let id = thread
            connections.removeAll { $0.str("id") == id }
            select([:])
          }
        }
      }
  }
}
