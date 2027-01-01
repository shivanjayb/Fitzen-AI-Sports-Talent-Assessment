import SwiftUI

enum TourData {
  static func time(_ days: Int, _ hour: Int) -> Date {
    let now = Date()
    let calendar = Calendar.current
    let day = calendar.date(byAdding: .day, value: -days, to: now) ?? now
    let start = calendar.startOfDay(for: day)
    return start.addingTimeInterval(min(86400, now.timeIntervalSince(start)) * Double(hour) / 24)
  }

  static func reports() throws -> [Assessment] {
    guard let file = Bundle.main.url(forResource: "demo", withExtension: "json"),
      let rows = try JSONSerialization.jsonObject(with: Data(contentsOf: file)) as? [JSON],
      rows.count == 4
    else { throw CocoaError(.fileReadCorruptFile) }
    return rows.enumerated().map { index, raw in
      var sample = raw
      sample["captured"] = time(2 * index, 11).timeIntervalSince1970
      return Assessment(raw: sample)
    }
  }

  static func entries() -> [Record] {
    var items = [Record]()
    for d in 0...6 {
      func add(_ title: String, _ amount: Double, _ unit: String, _ hour: Int) {
        items.append(
          Record(date: time(d, hour), title: title, amount: amount, unit: unit, source: "Health"))
      }
      add("Sleep", [7.9, 7.3, 7.6, 8.1, 6.8, 7.5, 7.2][d], "hours", 6)
      add("Resting pulse", [57, 59, 60, 58, 62, 60, 61][d], "bpm", 7)
      add("HRV", [61, 57, 55, 59, 48, 56, 53][d], "ms", 7)
      add("Weight", 70.3 + Double(d) * 0.08, "kg", 8)
      for h in [8, 13, 19] { add("Water", 500, "ml", h) }
      items.append(
        Record(
          date: time(d, 9), title: "Oats and banana", amount: 330, unit: "kcal",
          source: "Health", protein: 12, carbs: 57, fat: 6))
      items.append(
        Record(
          date: time(d, 14), title: "Rice and dal", amount: 405, unit: "kcal",
          source: "Health", protein: 14, carbs: 67, fat: 9))
      if d.isMultiple(of: 2) {
        items.append(
          Record(
            date: time(d, 10), title: "Goblet Squat", amount: 10, unit: "reps", source: "Manual"))
      }
    }
    return items.sorted { $0.date > $1.date }
  }
}

struct WeeklyGoal: View {
  @AppStorage("weeklyGoal") private var days = 3
  var body: some View {
    Stepper("Training goal   \(days) days/week", value: $days, in: 1...7)
  }
}

struct LaunchView: View {
  @ObservedObject var account: Account
  @AppStorage("introComplete") private var completed = false
  @AppStorage("name") private var name = "Athlete"
  @State private var demo = false
  @State private var signIn = false
  @Environment(\.accessibilityReduceMotion) private var reduced
  // An authenticated owner always takes precedence, even if a callback arrives during a demo.
  static func showsSamples(requested: Bool, owner: String) -> Bool { requested && owner.isEmpty }

  private var intro: Bool {
    #if DEBUG
      if ProcessInfo.processInfo.arguments.contains("-previewWelcome") { return !account.signed }
    #endif
    return
      !completed && !account.signed && name == "Athlete"
      && !FileManager.default.fileExists(
        atPath: URL.applicationSupportDirectory.appending(path: "journal.json").path)
      && !FileManager.default.fileExists(
        atPath: URL.applicationSupportDirectory.appending(path: "assessments").path)
  }
  var body: some View {
    Group {
      if !demo && intro {
        Welcome(explore: { demo = true }, finish: { completed = true }, signIn: { signIn = true })
      } else {
        RootView(account: account, demo: $demo, signIn: $signIn)
          .id(Self.showsSamples(requested: demo, owner: account.owner))
      }
    }
    .sheet(isPresented: $signIn) { SignInSheet().environmentObject(account) }
    .onChange(of: account.owner) { _, _ in
      demo = false
      signIn = false
    }
    .animation(reduced ? nil : .easeInOut(duration: 0.32), value: demo)
    .animation(reduced ? nil : .easeInOut(duration: 0.32), value: completed)
    #if DEBUG
      .onAppear {
        if ProcessInfo.processInfo.arguments.contains("-tour") && !account.signed { demo = true }
        if ProcessInfo.processInfo.arguments.contains("-previewLogin") { signIn = true }
        if ProcessInfo.processInfo.arguments.contains("-checkMotion") {
          let sample = Journal(demo: true)
          let before = try? Data(contentsOf: sample.file)
          let practice = Record(title: "Test", amount: 5, unit: "reps", source: "Manual")
          let passed =
            sample.reports.count == 4
            && sample.reports.allSatisfy {
              $0.assessed && !$0.comparable && FormReplay(item: $0).samples.count > 1
            } && sample.save(practice) && sample.records.first?.id == practice.id
            && !Journal(demo: true).records.contains(where: { $0.id == practice.id })
            && before == (try? Data(contentsOf: sample.file))
          try? (passed ? "OK" : "FAILED").write(
            to: URL.cachesDirectory.appending(path: "tour-check.txt"), atomically: true,
            encoding: .utf8)
          let loginChecks =
            Self.showsSamples(requested: true, owner: "")
            && !Self.showsSamples(requested: true, owner: UUID().uuidString)
            && !Self.showsSamples(requested: false, owner: "")
            && !account.includesCloud(sample)
            && Account.callbackCode(URL(string: "fitzenios://auth/callback?code=sample")!)
              == "sample"
            && Account.callbackCode(URL(string: "fitzenios://auth/callback?error=denied")!) == nil
            && Account.callbackCode(URL(string: "fitzenios://other/callback?code=sample")!) == nil
            && Account.callbackCode(URL(string: "fitzenios://auth/callback?code=a&code=b")!) == nil
          let stamps = Account.cloudTrainingDates([
            ["unit": "reps", "recorded_at": "2026-12-10T12:10:10.235+00:00"],
            ["unit": "sec", "recorded_at": "2026-12-10T10:00:00Z"],
            ["unit": "ml", "recorded_at": "2026-12-10T10:00:00Z"],
          ])
          try? (loginChecks && stamps.count == 2 ? "OK" : "FAILED").write(
            to: URL.cachesDirectory.appending(path: "login-check.txt"), atomically: true,
            encoding: .utf8)
          let checks = [
            "account": Account.offlineChecks(),
            "health": HealthChecks.run(),
            "sets": SetInput.checks(),
            "artwork": sample.moves.count == 90
              && sample.moves.allSatisfy {
                Bundle.main.url(
                  forResource: $0.photo, withExtension: nil, subdirectory: "drawable-nodpi") != nil
              },
          ]
          let failures = checks.filter { !$0.value }.keys.sorted()
          try? (failures.isEmpty ? "OK" : failures.joined(separator: ", ")).write(
            to: URL.cachesDirectory.appending(path: "feature-check.txt"), atomically: true,
            encoding: .utf8)
          PracticeEngine.check(sample.moves)
        }
      }
    #endif
  }
}

struct Welcome: View {
  let explore, finish, signIn: () -> Void
  @State private var page = 0
  @State private var setup = false
  @State private var firstName = ""
  @AppStorage("name") private var name = "Athlete"
  @Environment(\.accessibilityReduceMotion) var reduced
  let photos = ["runner_sunrise.webp", "runner_stride.webp", "runner_coast.webp"]
  let titles = ["See how\nyou move.", "Replay\nevery rep.", "Find your\nrhythm."]
  let copy = [
    "Check your form with your iPhone camera. Your video stays off the cloud.",
    "Drag along the angle curve to see where a rep fell short.",
    "Bring training, sleep and recovery together in one place.",
  ]
  var body: some View {
    ZStack {
      TabView(selection: $page) {
        ForEach(photos.indices, id: \.self) { i in
          GeometryReader { proxy in
            if let image = Artwork.load(photos[i]) {
              let width = max(
                proxy.size.width, proxy.size.height * image.size.width / image.size.height)
              let focus: CGFloat = [0.65, 0.50, 0.61][i]
              Image(uiImage: image).resizable().scaledToFill()
                .frame(width: max(0, width), height: max(0, proxy.size.height))
                .offset(x: (proxy.size.width - width) * focus)
            }
          }.clipped().ignoresSafeArea().tag(i)
        }
      }.tabViewStyle(.page(indexDisplayMode: .never)).ignoresSafeArea()
      LinearGradient(
        colors: [.black.opacity(0.55), .clear, midnight.opacity(0.86), midnight],
        startPoint: .top, endPoint: .bottom
      ).ignoresSafeArea().allowsHitTesting(false)
      ViewThatFits(in: .vertical) {
        introduction
        ScrollView { introduction }.background(midnight.opacity(0.50))
      }
    }.background(midnight).preferredColorScheme(.dark).sensoryFeedback(.selection, trigger: page)
      .animation(reduced ? nil : .spring(duration: 0.44), value: page)
      .sheet(isPresented: $setup) {
        ScrollView {
          VStack(alignment: .leading, spacing: 18) {
            Text("Make it yours").font(.largeTitle.bold())
            Text("Start on this iPhone. Sign in from Profile to sync new activity.").font(
              .subheadline
            ).foregroundStyle(.secondary)
            TextField("First name (optional)", text: $firstName).textFieldStyle(FitField())
            WeeklyGoal()
            Button("Start training") {
              let clean = firstName.trimmingCharacters(in: .whitespacesAndNewlines)
              setup = false
              finish()
              if !clean.isEmpty { name = clean }
            }.buttonStyle(FitPrimary())
          }.padding(24)
        }.presentationDetents([.medium, .large]).preferredColorScheme(.light)
      }
  }
  private var introduction: some View {
    VStack(alignment: .leading, spacing: 16) {
      HStack {
        Brand()
        Spacer()
        Button("Sign in", action: signIn).buttonStyle(FitButton()).fixedSize(
          horizontal: true, vertical: false)
      }
      Spacer()
      HStack {
        ForEach(0..<3) { i in
          Capsule().fill(i == page ? ember : .white.opacity(0.6)).frame(
            width: i == page ? 40 : 12, height: 5)
        }
      }
      .accessibilityElement().accessibilityLabel("Introduction \(page + 1) of 3")
      Text(titles[page]).font(.system(size: 52, weight: .bold)).lineLimit(2).minimumScaleFactor(0.6)
        .id(page).accessibilityAddTraits(.isHeader)
      Text(copy[page]).font(.body).fixedSize(horizontal: false, vertical: true)
      Button {
        setup = true
      } label: {
        Label("Get started", systemImage: "arrow.right").font(.headline).foregroundStyle(midnight)
          .frame(maxWidth: .infinity, minHeight: 60).background(ember, in: Capsule())
      }
      HStack {
        Button(action: explore) {
          Label("Explore Demo", systemImage: "play.fill").font(.headline)
            .frame(maxWidth: .infinity, minHeight: 50).lens(
              26, tint: midnight.opacity(0.5), interactive: true)
        }
        if page < 2 {
          Button {
            page += 1
          } label: {
            Image(systemName: "chevron.right").frame(width: 52, height: 52)
              .background(.white.opacity(0.18), in: Circle())
          }.accessibilityLabel("Next introduction")
        }
      }
    }.padding(26).foregroundStyle(.white)
  }
}
