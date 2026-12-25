import AuthenticationServices
import CryptoKit
import SwiftUI

private let project = "https://rmaheshfcwbwspgujghe.supabase.co"
private let publishable = "sb_publishable_7qXTu55xLba0yb5Uz2uRTQ_56kzYISJ"
private let callback = "fitzenios://auth/callback"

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
  @Published private(set) var session = Credentials.read()
  @Published var message = ""
  @Published var busy = false
  @Published var profile: JSON = [:]
  @Published var ranks: [JSON] = []
  @Published var manual: [JSON] = []
  @Published var wellness: [JSON] = []
  @Published var remote: [Assessment] = []
  @Published var boardTitle = ""
  private weak var queuedSync: Journal?
  private var browser: ASWebAuthenticationSession?
  var owner: String { session.str("id") }
  var signed: Bool { !owner.isEmpty }
  func presentationAnchor(for session: ASWebAuthenticationSession) -> ASPresentationAnchor {
    UIApplication.shared.connectedScenes.compactMap { ($0 as? UIWindowScene)?.keyWindow }.first
      ?? ASPresentationAnchor()
  }
  func request(_ path: String, _ body: Any? = nil, method: String? = nil) async throws -> Any {
    guard let url = URL(string: project + path) else { throw URLError(.badURL) }
    var r = URLRequest(url: url, cachePolicy: .reloadIgnoringLocalCacheData, timeoutInterval: 20)
    r.setValue(publishable, forHTTPHeaderField: "apikey")
    if path.hasPrefix("/rest/") || path.contains("logout") {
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
      "id": user.str("id"), "email": user.str("email"), "access_token": result.str("access_token"),
      "refresh_token": result.str("refresh_token"),
      "expires": Date().timeIntervalSince1970 + result.num("expires_in"),
    ]
    try Credentials.set(next)
    session = next
  }
  func run(_ activity: @escaping () async throws -> Void) {
    guard !busy else { return }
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
      } catch {
        message =
          signed
          ? "Couldn’t sync. Local sets are safe. Check your connection or sign in again."
          : "Sign-in failed. Check your connection, provider or email details."
      }
    }
  }
  func signOut() {
    guard !busy else { return }
    do {
      try Credentials.set([:])
      session = [:]
      profile = [:]
      ranks = []
      manual = []
      wellness = []
      remote = []
      boardTitle = ""
      message = ""
    } catch { message = "Couldn’t clear this sign-in. Try again." }
  }
  func google() {
    let verifier = UUID().uuidString + UUID().uuidString
    let challenge = Data(SHA256.hash(data: Data(verifier.utf8))).base64EncodedString()
      .replacingOccurrences(of: "+", with: "-").replacingOccurrences(of: "/", with: "_")
      .replacingOccurrences(of: "=", with: "")
    guard
      let url = URL(
        string: project + "/auth/v1/authorize?provider=google&redirect_to=" + callback
          + "&code_challenge=" + challenge + "&code_challenge_method=s256")
    else { return }
    let flow = ASWebAuthenticationSession(url: url, callbackURLScheme: "fitzenios") {
      [weak self] url, _ in
      Task { @MainActor in
        guard let self else { return }
        self.browser = nil
        guard let url, url.host == "auth", url.path == "/callback",
          let code = URLComponents(url: url, resolvingAgainstBaseURL: false)?.queryItems?.first(
            where: { $0.name == "code" })?.value
        else {
          self.message = "Google sign-in was cancelled or is unavailable."
          return
        }
        self.run {
          try await self.authorize(
            "token?grant_type=pkce", ["auth_code": code, "code_verifier": verifier])
        }
      }
    }
    flow.presentationContextProvider = self
    browser = flow
    if !flow.start() { message = "Unable to open Google sign-in." }
  }
  func sync(_ journal: Journal) {
    guard signed, owner == journal.owner else { return }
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
      var sent = Set(UserDefaults.standard.stringArray(forKey: key) ?? [])
      let attempts = journal.reports.filter { !sent.contains($0.id) }.map(\.raw)
      let day = DateFormatter()
      day.locale = Locale(identifier: "en_US_POSIX")
      day.dateFormat = "yyyy-MM-dd"
      let entries: [JSON] = journal.records.filter {
        !sent.contains($0.id.uuidString)
      }.map { e in
        var row: JSON = [
          "manual": e.source == "Manual", "id": e.id.uuidString,
          "time": e.date.timeIntervalSince1970 * 1000,
          "day": day.string(from: e.date), "title": e.title, "unit": e.unit, "amount": e.amount,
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
        sent.insert(row.str("id"))
        sent.insert(row.str("id").uppercased())
      }
      UserDefaults.standard.set(Array(sent), forKey: key)
      let rows = try await self.request(
        "/rest/v1/sessions" + filter
          + "&select=id,source,started_at,data&order=started_at.desc&limit=100")
      let bytes = try JSONSerialization.data(withJSONObject: rows)
      if let output = engine.call("cloudReports", [String(decoding: bytes, as: UTF8.self)]),
        let decoded = try JSONSerialization.jsonObject(with: Data(output.utf8)) as? [JSON]
      {
        let local = Set(journal.reports.map { $0.id.lowercased() })
        self.remote = decoded.filter { !local.contains($0.str("id")) }.map {
          var raw = $0
          raw["captured"] = raw.num("captured") / 1000
          return Assessment(raw: raw)
        }
      }
      self.wellness =
        try await self.request(
          "/rest/v1/wellness_records" + filter
            + "&deleted_at=is.null&select=id,recorded_on,title,values&order=updated_at.desc&limit=100"
        ) as? [JSON] ?? []
      let localIDs = Set(journal.records.map { $0.id.uuidString.lowercased() })
      let records =
        try await self.request(
          "/rest/v1/training_log" + filter + "&order=recorded_at.desc&limit=100") as? [JSON] ?? []
      self.manual = records.filter { !localIDs.contains($0.str("id")) }
      self.message = "Updated " + Date().formatted(date: .omitted, time: .shortened)
    }
  }
}
struct AccountPanel: View {
  @EnvironmentObject var account: Account
  @EnvironmentObject var journal: Journal
  @State var email = ""
  @State var password = ""
  @State var name = ""
  @State var year = ""
  @State var publish = false
  @State var exercise = "bodyweight-squat"
  var body: some View {
    VStack(alignment: .leading, spacing: 12) {
      if !account.signed {
        Text("Sync your training").font(.title2.bold())
        Text(
          "Signed-in sets and supported health readings sync privately. Guest records stay on this phone."
        ).font(.subheadline)
        Button("Continue with Google") { account.google() }.buttonStyle(FitPrimary())
        TextField("Email", text: $email).textInputAutocapitalization(.never).keyboardType(
          .emailAddress
        ).textContentType(.emailAddress)
        SecureField("Password", text: $password)
        HStack {
          ForEach(["Sign in", "Create account"], id: \.self) { action in
            Button(action) {
              account.run {
                try await account.authorize(
                  action == "Sign in" ? "token?grant_type=password" : "signup",
                  [
                    "email": email.trimmingCharacters(in: .whitespacesAndNewlines),
                    "password": password,
                  ])
                password = ""
              }
            }.buttonStyle(FitButton())
          }.disabled(email.isEmpty || password.count < 8)
        }
      } else {
        Text(account.session.str("email")).bold()
        DisclosureGroup("Coach messages") { CoachPanel(item: nil) }
        HStack {
          Button("Sync now") { account.sync(journal) }.buttonStyle(FitButton())
          Spacer()
          Button("Sign out") { account.signOut() }.buttonStyle(FitButton())
        }
        if account.profile.isEmpty {
          Text("Leaderboard profile").font(.headline)
          TextField("Display name", text: $name)
          TextField("Birth year", text: $year).keyboardType(.numberPad)
          Toggle("Share eligible results publicly", isOn: $publish)
          Button("Save profile") {
            account.run {
              _ = try await account.request(
                "/rest/v1/profiles",
                [
                  "id": account.owner, "display_name": name, "birth_year": Int(year) ?? 0,
                  "public_boards": publish,
                ] as JSON)
              account.profile = ["display_name": name, "public_boards": publish]
              account.message = "Profile saved. Tap Sync now to submit eligible results."
            }
          }.buttonStyle(FitButton()).disabled(
            name.isEmpty
              || !(1920...Calendar.current.component(.year, from: Date())).contains(Int(year) ?? 0))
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
              Text("#\(Int(row.num("rank"))) " + row.str("display_name"))
              Spacer()
              Text(row.num("value").formatted() + " " + row.str("metric"))
            }
          }
        }
      }
      if account.busy { ProgressView() }
      if !account.message.isEmpty { Text(account.message).font(.caption) }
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
  func refresh() {
    account.run {
      if item != nil {
        coaches = try await account.request("/rest/v1/rpc/coach_directory", JSON()) as? [JSON] ?? []
        offers = try await account.request("/rest/v1/coach_offers?listed=eq.true") as? [JSON] ?? []
      }
      connections =
        try await account.request("/rest/v1/rpc/my_connections", JSON()) as? [JSON] ?? []
      selected = connections.first { $0.str("id") == thread } ?? [:]
      loaded = true
      if !thread.isEmpty { try await loadMessages() }
    }
  }
  func loadMessages() async throws {
    guard UUID(uuidString: thread) != nil else { return }
    let rows =
      try await account.request(
        "/rest/v1/messages?connection_id=eq." + thread + "&order=id.desc&limit=80") as? [JSON] ?? []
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
              }.buttonStyle(FitButton())
            }.panel()
          }
        }
        Text("Conversations").font(.headline)
        if connections.isEmpty && loaded { Text("No requests yet.") }
        ForEach(connections.indices, id: \.self) { i in
          let c = connections[i]
          Button(c.str("other_name") + " · " + c.str("status")) {
            messages = []
            draft = ""
            selected = c
            account.run { try await loadMessages() }
          }.buttonStyle(FitButton())
        }
        if !thread.isEmpty {
          Text(selected.str("other_name")).bold()
          ForEach(messages.indices, id: \.self) { i in
            let m = messages[i]
            Text(m.str("body")).padding(10).background(
              m.str("sender") == account.owner ? ember.opacity(0.2) : Color.white.opacity(0.6),
              in: .rect(cornerRadius: 14))
          }
          if selected.str("status") == "accepted" {
            TextField("Your message", text: $draft, axis: .vertical).textFieldStyle(FitField())
            Button("Send") {
              account.run {
                _ = try await account.request(
                  "/rest/v1/messages", ["connection_id": thread, "body": draft])
                draft = ""
                try await loadMessages()
              }
            }.buttonStyle(FitButton()).disabled(
              draft.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty || draft.count > 2000)
          } else if selected.str("status") == "pending" && !selected.flag("started_by_me") {
            Text("Accepting enables chat and shares the athlete’s synced reports with the coach.")
            HStack {
              ForEach(["Accept", "Decline"], id: \.self) { choice in
                Button(choice) {
                  account.run {
                    _ = try await account.request(
                      "/rest/v1/rpc/answer_connection",
                      ["c": thread, "accept": choice == "Accept"] as JSON)
                    selected = [:]
                    connections =
                      try await account.request("/rest/v1/rpc/my_connections", JSON()) as? [JSON]
                      ?? []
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
    }.disabled(account.busy).onAppear { if account.signed { refresh() } }
      .alert("Share with " + coach.str("display_name") + "?", isPresented: $confirm) {
        Button("Cancel", role: .cancel) {}
        Button("Send request") {
          guard let item else { return }
          account.run {
            _ = try await account.request(
              "/rest/v1/rpc/ask_coach",
              [
                "coach": coach.str("id"), "exercise": item.exercise,
                "note": "Please review " + item.name + " · " + item.reading + " · " + item.verdict,
              ])
            account.message = "Request sent. Refresh conversations to check for a reply."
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
            connections.removeAll { $0.str("id") == thread }
            selected = [:]
            messages = []
          }
        }
      }
  }
}
