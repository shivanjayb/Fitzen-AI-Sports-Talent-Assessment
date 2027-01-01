import SwiftUI

struct Movement: Decodable, Identifiable {
  let id, name, category, summary, mode: String
  let setup: [String]
  var unit: String { mode == "hold" ? "sec" : mode == "event" ? "attempts" : "reps" }
  var photo: String { "m_" + id.replacingOccurrences(of: "-", with: "_") + ".jpg" }
}

struct Record: Codable, Identifiable {
  var id = UUID()
  var date = Date()
  var title: String
  var amount: Double
  var unit: String
  var source: String
  var note: String = ""
  var protein: Double?
  var carbs: Double?
  var fat: Double?
  var weightKg: Double?
  var reading: String { amount.formatted(.number.precision(.fractionLength(0...2))) + " " + unit }
}

final class Journal: ObservableObject {
  let moves: [Movement]
  @Published private(set) var records: [Record] = []
  @Published var error: String?
  @Published var reports: [Assessment] = []
  @Published var excluded = 0
  func saveReport(_ item: Assessment) -> Bool {
    do {
      guard !demo else { return false }
      try Vault.save(item, folder: folder)
      reports.insert(item, at: 0)
      return true
    } catch { return false }
  }
  let file: URL
  let owner: String
  let folder: URL
  private var writable = true
  let demo: Bool
  init(owner: String = "", demo: Bool = false) {
    self.demo = demo
    self.owner = owner
    let base =
      owner.isEmpty
      ? URL.applicationSupportDirectory : URL.applicationSupportDirectory.appending(path: owner)
    folder = base.appending(path: "assessments")
    file = base.appending(path: "journal.json")
    do {
      let data = try Data(
        contentsOf: Bundle.main.bundleURL.appending(path: "movements.json"))
      moves = try JSONDecoder().decode([Movement].self, from: data)
    } catch {
      moves = []
      self.error = "Could not open the exercise library."
    }
    if demo {
      do {
        reports = try TourData.reports()
        records = TourData.entries()
      } catch { self.error = "The sample reports could not be loaded." }
      return
    }
    do { (reports, excluded) = try Vault.load(folder: folder) } catch {
      self.error = "Unable to read saved assessments."
    }
    if FileManager.default.fileExists(atPath: file.path) {
      do { records = try JSONDecoder().decode([Record].self, from: Data(contentsOf: file)) } catch {
        writable = false
        self.error = "Could not read your journal. Saving is paused to protect existing entries."
      }
    }
  }
  func save(_ entry: Record) -> Bool {
    if demo {
      records.insert(entry, at: 0)
      return true
    }
    guard writable else {
      error = "The journal could not be opened."
      return false
    }
    do {
      try FileManager.default.createDirectory(
        at: file.deletingLastPathComponent(), withIntermediateDirectories: true)
      let next = [entry] + records
      try JSONEncoder().encode(next).write(to: file, options: [.atomic, .completeFileProtection])
      records = next
      return true
    } catch {
      self.error = "Could not save the entry on this device."
      return false
    }
  }
}
let midnight = Color(red: 0.075, green: 0.105, blue: 0.17)
let ember = Color(red: 1, green: 0.40, blue: 0.13)

struct Brand: View {
  var body: some View {
    HStack(spacing: 4) {
      Canvas { context, size in
        context.scaleBy(x: size.width / 40, y: size.height / 40)
        for points: [CGPoint] in [
          [.init(x: 9, y: 4), .init(x: 40, y: 4), .init(x: 35, y: 12), .init(x: 5, y: 12)],
          [
            .init(x: 5, y: 16), .init(x: 32, y: 16), .init(x: 27, y: 24), .init(x: 15, y: 24),
            .init(x: 9, y: 36), .init(x: 0, y: 36), .init(x: 10, y: 16),
          ],
        ] {
          var mark = Path()
          mark.addLines(points)
          mark.closeSubpath()
          context.fill(mark, with: .color(ember))
        }
      }.frame(width: 31, height: 31)
      Text("fitzen").font(.system(size: 28, weight: .bold)).tracking(-1.2)
    }.accessibilityElement(children: .combine)
  }
}

struct Atmosphere: View {
  @Environment(\.accessibilityReduceMotion) private var reduced
  @State private var revealed = false
  var body: some View {
    ZStack {
      Color(red: 0.958, green: 0.965, blue: 0.979)
      RadialGradient(
        colors: [Color(red: 1, green: 0.82, blue: 0.66).opacity(0.85), .clear],
        center: UnitPoint(x: revealed ? 0.94 : 0.55, y: 0.02), startRadius: 0, endRadius: 335)
      RadialGradient(
        colors: [Color(red: 0.72, green: 0.82, blue: 1).opacity(0.55), .clear],
        center: UnitPoint(x: 0.01, y: revealed ? 0.54 : 0.3), startRadius: 0, endRadius: 350)
    }.ignoresSafeArea().allowsHitTesting(false)
      .onAppear { withAnimation(reduced ? nil : .easeOut(duration: 1.2)) { revealed = true } }
  }
}

// A single surface vocabulary for the dashboard, sheets and camera controls.
// The camera feed stays in its existing preview layer.
private struct Lens: ViewModifier {
  @Environment(\.accessibilityReduceTransparency) private var solid
  var radius: CGFloat
  var tint: Color?
  var interactive: Bool

  @ViewBuilder func body(content: Content) -> some View {
    let shape = RoundedRectangle(cornerRadius: radius, style: .continuous)
    if solid {
      content.background(tint ?? .clear, in: shape)
        .background(Color(uiColor: .secondarySystemBackground), in: shape)
    } else if #available(iOS 26, *) {
      content.glassEffect(.regular.tint(tint).interactive(interactive), in: shape)
    } else {
      content.background(tint ?? .clear, in: shape)
        .background(.thinMaterial, in: shape)
        .overlay(
          shape.strokeBorder(
            LinearGradient(
              colors: [.white.opacity(0.85), .white.opacity(0.08), .white.opacity(0.5)],
              startPoint: .topLeading, endPoint: .bottomTrailing), lineWidth: 0.8
          )
          .allowsHitTesting(false))
    }
  }
}

struct FitPress: ButtonStyle {
  @Environment(\.accessibilityReduceMotion) private var reduced
  func makeBody(configuration: Configuration) -> some View {
    configuration.label
      .scaleEffect(!reduced && configuration.isPressed ? 0.967 : 1)
      .brightness(configuration.isPressed ? 0.055 : 0)
      .animation(
        reduced ? nil : .spring(duration: 0.30, bounce: 0.29), value: configuration.isPressed)
  }
}

struct FitPrimary: ButtonStyle {
  @Environment(\.isEnabled) private var enabled
  @Environment(\.accessibilityReduceMotion) private var reduced
  func makeBody(configuration: Configuration) -> some View {
    configuration.label.primaryAction().opacity(enabled ? 1 : 0.52)
      .scaleEffect(!reduced && configuration.isPressed ? 0.97 : 1)
      .animation(
        reduced ? nil : .spring(duration: 0.28, bounce: 0.24), value: configuration.isPressed)
  }
}

struct FitButton: ButtonStyle {
  @Environment(\.isEnabled) private var enabled
  @Environment(\.accessibilityReduceMotion) private var reduced
  var selected = false
  func makeBody(configuration: Configuration) -> some View {
    configuration.label.font(.subheadline.weight(.semibold))
      .foregroundStyle(
        configuration.role == .destructive ? Color.red : selected ? .white : midnight
      )
      .padding(.horizontal, 14).frame(minHeight: 44)
      .lens(24, tint: selected ? midnight : .white.opacity(0.53), interactive: true)
      .opacity(enabled ? 1 : 0.52)
      .scaleEffect(!reduced && configuration.isPressed ? 0.957 : 1)
      .animation(
        reduced ? nil : .spring(duration: 0.32, bounce: 0.27), value: configuration.isPressed)
  }
}

struct FitField: TextFieldStyle {
  func _body(configuration: TextField<Self._Label>) -> some View {
    configuration.textFieldStyle(.plain).padding(.horizontal, 14).padding(.vertical, 11)
      .frame(minHeight: 48).lens(19, tint: .white.opacity(0.37))
  }
}

extension View {
  func lens(_ radius: CGFloat, tint: Color? = nil, interactive: Bool = false) -> some View {
    modifier(Lens(radius: radius, tint: tint, interactive: interactive))
  }
  func glassPanel() -> some View { lens(26, tint: .white.opacity(0.48)) }
  func panel() -> some View {
    padding(17).frame(maxWidth: .infinity, alignment: .leading).glassPanel()
  }
  func primaryAction() -> some View {
    font(.headline).foregroundStyle(.white).frame(maxWidth: .infinity).padding(.vertical, 16)
      .lens(28, tint: midnight, interactive: true).contentShape(Capsule())
  }
}
struct Page<Content: View>: View {
  @ViewBuilder let content: () -> Content
  var body: some View {
    ZStack {
      Atmosphere()
      ScrollView {
        LazyVStack(alignment: .leading, spacing: 16, content: content)
          .padding(.horizontal, 16)
          .padding(.vertical, 12)
      }.scrollDismissesKeyboard(.interactively)
    }
  }
}

@main
struct FitzenApp: App {
  @StateObject var account = Account()
  var body: some Scene {
    WindowGroup {
      LaunchView(account: account)
        .environmentObject(account)
        .onOpenURL { account.receiveGoogle($0) }
        .buttonStyle(FitPress()).id(account.owner).defaultAppStorage(
          account.signed
            ? (UserDefaults(suiteName: "fitzen." + account.owner) ?? .standard) : .standard)
    }
  }
}
struct RootView: View {
  @ObservedObject var account: Account
  @StateObject var data: Journal
  @Binding var demo: Bool
  @Binding var signIn: Bool
  init(account: Account, demo: Binding<Bool>, signIn: Binding<Bool>) {
    _demo = demo
    _signIn = signIn
    self.account = account
    let useSamples = LaunchView.showsSamples(requested: demo.wrappedValue, owner: account.owner)
    let owner = account.owner
    _data = StateObject(wrappedValue: Journal(owner: owner, demo: useSamples))
  }
  @Environment(\.scenePhase) var phase
  @Environment(\.dynamicTypeSize) private var size
  @State var selected: Assessment?
  @State var tab = 0
  @State var focusSearch = false
  @State var exercise: Movement?
  @AppStorage("name") var name = "Athlete"
  @AppStorage("sleepGoal") var goal = 8.0
  var body: some View {
    VStack(spacing: 0) {
      if data.demo {
        HStack {
          HStack(spacing: 7) {
            Circle().fill(ember).frame(width: 8, height: 8)
            Text(size.isAccessibilitySize ? "Demo" : "Demo · Sample data")
              .font(.caption.bold()).accessibilityLabel("Demo · Sample data")
          }
          Spacer()
          if !account.signed {
            Button("Sign in") { signIn = true }.font(.subheadline.bold()).frame(minHeight: 44)
          }
          Button("Exit demo") { demo = false }.buttonStyle(FitButton())
        }.dynamicTypeSize(...DynamicTypeSize.accessibility1).padding(.horizontal).background(
          .regularMaterial)
      }
      TabView(selection: $tab) {
        Home(
          signIn: { signIn = true },
          search: {
            focusSearch = true
            tab = 1
          }, latest: $selected, tab: $tab, selected: $exercise
        ).tabItem {
          Label("Home", systemImage: "house.fill")
        }
        .tag(0)
        Library(selected: $exercise, focusSearch: $focusSearch).tabItem {
          Label("Train", systemImage: "figure.strengthtraining.traditional")
        }.tag(1)
        Page {
          Text("Reports").font(.largeTitle.bold())
          Week()
          if data.demo {
            Text("Sample replays").font(.title2.bold())
          } else {
            Button {
              tab = 1
            } label: {
              Label("Start assessment", systemImage: "camera.fill")
            }.buttonStyle(FitPrimary())
          }
          if account.includesCloud(data) && !account.remote.isEmpty {
            Text("From your account").font(.headline)
            ForEach(account.remote) { item in
              Button {
                selected = item
              } label: {
                VStack(alignment: .leading) {
                  Text(item.name + " · " + item.reading).bold()
                  Text(item.date.formatted()).font(.caption)
                }.panel()
              }
            }
          }
          Reports(selected: $selected)
          if account.includesCloud(data) && !account.manual.isEmpty {
            Text("Other devices · manual log").font(.headline)
            ForEach(account.manual.indices, id: \.self) { i in
              let row = account.manual[i]
              Text(
                row.str("title") + " · " + row.num("amount").formatted() + " " + row.str("unit")
                  + " · " + row.str("recorded_at").prefix(10)
              ).panel()
            }
          }
          Text("Training history").font(.title2.bold())
          let workouts = data.records.filter { ["reps", "sec", "attempts"].contains($0.unit) }
          if workouts.isEmpty && account.combinedReports(data).isEmpty
            && (!account.includesCloud(data) || account.manual.isEmpty)
          {
            ContentUnavailableView(
              "No sets yet", systemImage: "chart.xyaxis.line",
              description: Text("Your first set will appear here."))
          } else {
            let manual = workouts.filter { $0.source == "Manual" }
            if !manual.isEmpty {
              let sets = manual.filter { $0.unit == "reps" }
              let volume = sets.reduce(0.0) { $0 + ($1.weightKg ?? 0) * $1.amount }
              VStack(alignment: .leading, spacing: 6) {
                Label("Manual sets on this iPhone", systemImage: "dumbbell.fill").font(.headline)
                Text(
                  "\(manual.count) sets  ·  \(Set(manual.map(\.title)).count) movements  ·  \(sets.reduce(0.0){$0+$1.amount}.formatted()) reps"
                )
                .font(.subheadline)
                if volume > 0 {
                  Text(volume.formatted() + " kg total load").font(.title3.bold())
                }
              }.panel()
            }
            Button("Log a workout") { tab = 1 }.buttonStyle(FitPrimary())
          }
          ForEach(workouts) { EntryView(record: $0) }
        }.tabItem { Label("Reports", systemImage: "chart.bar.fill") }.tag(2)
        Health().tabItem { Label("Health", systemImage: "heart.fill") }.tag(3)
        Page {
          Text("Profile").font(.largeTitle.bold())
          if data.demo {
            VStack(alignment: .leading, spacing: 12) {
              Label("Avery’s sample week", systemImage: "play.circle.fill").font(.title2.bold())
              Text(
                "Practice entries disappear when you leave. Your personal journal stays separate.")
              Button("Exit demo") { demo = false }.buttonStyle(FitPrimary())
            }.panel()
          } else {
            AccountPanel()
            VStack(alignment: .leading, spacing: 14) {
              Label("Personal settings", systemImage: "slider.horizontal.3").font(.headline)
              TextField("Display name", text: $name).textFieldStyle(FitField())
                .accessibilityLabel("Display name")
              WeeklyGoal()
              Stepper(
                "Sleep goal   " + goal.formatted() + " h", value: $goal, in: 1...24, step: 0.5)
            }.panel()
            DisclosureGroup("Privacy and storage") {
              Text(
                "Camera frames are processed on this iPhone and discarded. Deleting the app removes local copies. Synced data stays in your account."
              ).padding(.top, 10)
            }.panel()
            if !account.signed {
              Button {
                demo = true
              } label: {
                Label("Explore Demo with sample data", systemImage: "play.circle").frame(
                  maxWidth: .infinity)
              }.buttonStyle(FitButton()).disabled(account.busy || account.waitingForGoogle)
            }
          }
        }.tabItem { Label("Profile", systemImage: "person.fill") }.tag(4)
      }
      .sensoryFeedback(.selection, trigger: tab)
      .sheet(item: $exercise) { move in Exercise(move: move).presentationDragIndicator(.visible) }
      .sheet(item: $selected) { item in
        ReportSheet(original: item) {
          exercise = data.moves.first { $0.id == item.exercise }
        }.presentationDragIndicator(.visible)
      }
      .environmentObject(account)
      .onChange(of: account.owner, initial: true) { _, owner in
        selected = nil
        exercise = nil

        account.sync(data)
      }
      .onChange(of: phase) { _, value in if value == .active { account.sync(data) } }
      .onChange(of: data.reports.count + data.records.count) { _, _ in account.sync(data) }
      .environmentObject(data)
      .tint(midnight).preferredColorScheme(.light)
      .alert(
        "Fitzen", isPresented: Binding(get: { data.error != nil }, set: { _ in data.error = nil })
      ) {
        Button("OK") { data.error = nil }
      } message: {
        Text(data.error ?? "")
      }
      #if DEBUG
        .onAppear {
          if ProcessInfo.processInfo.arguments.contains("-previewReplay"),
            let bytes = try? Data(contentsOf: URL.cachesDirectory.appending(path: "demo.json")),
            let raw = try? JSONSerialization.jsonObject(with: bytes) as? JSON
          {
            selected = Assessment(raw: raw)
          }
          if let index = ProcessInfo.processInfo.arguments.firstIndex(of: "-previewTab"),
            let n = Int(ProcessInfo.processInfo.arguments.dropFirst(index + 1).first ?? "")
          {
            tab = n
          }
          if data.demo && ProcessInfo.processInfo.arguments.contains("-tourReplay") {
            selected = data.reports.first
          }
        }
      #endif
    }
  }
}
// Keep a single presentation alive when stepping through sample reports.
// Replacing the binding of sheet(item:) can race an in-flight dismissal.
private struct ReportSheet: View {
  @EnvironmentObject var data: Journal
  @Environment(\.dismiss) private var dismiss
  @Environment(\.accessibilityReduceMotion) private var reduced
  let original: Assessment
  let retry: () -> Void
  @State private var sample: Assessment?

  var body: some View {
    let current = sample ?? original
    ReportView(
      item: current,
      nextSample: {
        guard data.demo, let index = data.reports.firstIndex(where: { $0.id == current.id }) else {
          return
        }
        withAnimation(reduced ? nil : .easeInOut(duration: 0.23)) {
          sample = data.reports[(index + 1) % data.reports.count]
        }
      }, close: { dismiss() },
      retry: {
        dismiss()
        retry()
      }
    )
    .id(current.id)
    .sensoryFeedback(.selection, trigger: current.id)
  }
}

struct EntryView: View {
  let record: Record
  var body: some View {
    VStack(alignment: .leading, spacing: 8) {
      Text(
        record.source + "  ·  "
          + record.date.formatted(
            date: .abbreviated,
            time: record.source == "Account" && record.unit == "kcal" ? .omitted : .shortened)
      )
      .font(.caption).foregroundStyle(.secondary)
      HStack {
        Text(record.title).bold()
        Spacer()
        Text(record.reading).bold()
      }
      if let load = record.weightKg {
        Label(
          load.formatted() + " kg"
            + (record.unit == "reps"
              ? "  ·  " + (load * record.amount).formatted() + " kg total" : ""),
          systemImage: "dumbbell.fill"
        ).font(.subheadline)
      }
      if let protein = record.protein { Text("\(protein.formatted()) g protein") }
      if let carbs = record.carbs, let fat = record.fat {
        Text("\(carbs.formatted()) g carbs · \(fat.formatted()) g fat")
      }
      if !record.note.isEmpty { Text(record.note).font(.subheadline) }
    }.panel()
  }
}
