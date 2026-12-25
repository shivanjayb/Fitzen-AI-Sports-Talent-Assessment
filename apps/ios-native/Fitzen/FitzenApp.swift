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
      try Vault.save(item, folder: folder)
      reports.insert(item, at: 0)
      return true
    } catch { return false }
  }
  let file: URL
  let owner: String
  let folder: URL
  private var writable = true
  init(owner: String = "") {
    self.owner = owner
    let base =
      owner.isEmpty
      ? URL.applicationSupportDirectory : URL.applicationSupportDirectory.appending(path: owner)
    folder = base.appending(path: "assessments")
    file = base.appending(path: "journal.json")
    do {
      let data = try Data(
        contentsOf: Bundle.main.url(forResource: "movements", withExtension: "json")!)
      moves = try JSONDecoder().decode([Movement].self, from: data)
    } catch {
      moves = []
      self.error = "Could not open the exercise library."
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
let ember = Color(red: 1, green: 0.38, blue: 0.14)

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
      content.background(tint ?? Color(uiColor: .secondarySystemBackground), in: shape)
    } else if #available(iOS 26, *) {
      content.glassEffect(.regular.tint(tint).interactive(interactive), in: shape)
    } else {
      content.background(tint ?? .clear, in: shape)
        .background(.thinMaterial, in: shape)
        .overlay(shape.strokeBorder(
          LinearGradient(colors: [.white.opacity(0.85), .white.opacity(0.08), .white.opacity(0.5)],
            startPoint: .topLeading, endPoint: .bottomTrailing), lineWidth: 0.8)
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
      .animation(reduced ? nil : .spring(duration: 0.30, bounce: 0.29), value: configuration.isPressed)
  }
}

struct FitPrimary: ButtonStyle {
  @Environment(\.accessibilityReduceMotion) private var reduced
  func makeBody(configuration: Configuration) -> some View {
    configuration.label.primaryAction()
      .scaleEffect(!reduced && configuration.isPressed ? 0.97 : 1)
      .animation(reduced ? nil : .spring(duration: 0.28, bounce: 0.24), value: configuration.isPressed)
  }
}

struct FitButton: ButtonStyle {
  @Environment(\.isEnabled) private var enabled
  @Environment(\.accessibilityReduceMotion) private var reduced
  var selected = false
  func makeBody(configuration: Configuration) -> some View {
    configuration.label.font(.subheadline.weight(.semibold))
      .foregroundStyle(configuration.role == .destructive ? Color.red : selected ? .white : midnight)
      .padding(.horizontal, 14).frame(minHeight: 44)
      .lens(24, tint: selected ? midnight : .white.opacity(0.53), interactive: true)
      .opacity(enabled ? 1 : 0.52)
      .scaleEffect(!reduced && configuration.isPressed ? 0.957 : 1)
      .animation(reduced ? nil : .spring(duration: 0.32, bounce: 0.27), value: configuration.isPressed)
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
  func glassPanel() -> some View { lens(26) }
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
  @Environment(\.accessibilityReduceMotion) private var reduced
  var body: some View {
    ZStack {
      LinearGradient(
        colors: [
          Color(red: 1, green: 0.79, blue: 0.64), Color(red: 0.87, green: 0.88, blue: 1),
          Color(white: 0.98),
        ], startPoint: .topLeading, endPoint: .bottomTrailing
      ).ignoresSafeArea()
      RadialGradient(colors: [ember.opacity(0.18), .clear], center: .topLeading,
        startRadius: 12, endRadius: 335).ignoresSafeArea().allowsHitTesting(false)
      ScrollView {
        LazyVStack(alignment: .leading, spacing: 16, content: content)
          .scrollTransition(.interactive, axis: .vertical) { [reduced] view, phase in
            view.scaleEffect(reduced || phase.isIdentity ? 1 : 0.986)
          }.padding(.horizontal, 16)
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
      RootView(account: account).buttonStyle(FitPress()).id(account.owner).defaultAppStorage(
        account.signed
          ? (UserDefaults(suiteName: "fitzen." + account.owner) ?? .standard) : .standard)
    }
  }
}
struct RootView: View {
  @ObservedObject var account: Account
  @StateObject var data: Journal
  init(account: Account) {
    self.account = account
    _data = StateObject(wrappedValue: Journal(owner: account.owner))
  }
  @Environment(\.scenePhase) var phase
  @State var selected: Assessment?
  @State var tab = 0
  @State var exercise: Movement?
  @AppStorage("name") var name = "Athlete"
  @AppStorage("sleepGoal") var goal = 8.0
  var body: some View {
    Group {
      TabView(selection: $tab) {
        Home(latest: $selected, tab: $tab, selected: $exercise).tabItem {
          Label("Home", systemImage: "house.fill")
        }
        .tag(0)
        Library(selected: $exercise).tabItem {
          Label("Train", systemImage: "figure.strengthtraining.traditional")
        }.tag(1)
        Page {
          Text("Reports").font(.largeTitle.bold())
          Week()
          Button("Start assessment") { tab = 1 }.buttonStyle(FitPrimary())
          if !account.remote.isEmpty {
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
          if !account.manual.isEmpty {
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
          let workouts = data.records.filter { $0.source != "Health" }
          if workouts.isEmpty && data.reports.isEmpty {
            ContentUnavailableView(
              "No sets yet", systemImage: "chart.xyaxis.line",
              description: Text("Your first set will appear here."))
          } else {
            let manual = workouts.filter { $0.source == "Manual" }
            Text(
              "\(manual.count) manual sets  ·  \(Set(manual.map(\.title)).count) movements  ·  \(manual.filter{$0.unit=="reps"}.reduce(0){$0+Int($1.amount)}) reps"
            ).panel()
            Button("Log a workout") { tab = 1 }.buttonStyle(FitPrimary())
          }
          ForEach(workouts) { EntryView(record: $0) }
        }.tabItem { Label("Reports", systemImage: "chart.bar.fill") }.tag(2)
        Health().tabItem { Label("Health", systemImage: "heart.fill") }.tag(3)
        Page {
          Text("Profile").font(.largeTitle.bold())
          AccountPanel()
          VStack(alignment: .leading) {
            Text("Display name").bold()
            TextField("Athlete", text: $name).textFieldStyle(FitField())
            Stepper("Sleep goal   " + goal.formatted() + " h", value: $goal, in: 1...24, step: 0.5)
          }.panel()
          Label("Offline on this iPhone", systemImage: "lock.shield").bold()
          Text(
            "Fitzen stores your journal locally. Camera frames are processed on device and discarded. Deleting this app removes local copies. Synced data stays in your account."
          )
        }.tabItem { Label("Profile", systemImage: "person.fill") }.tag(4)
      }
      .sheet(item: $exercise) { move in Exercise(move: move).presentationDragIndicator(.visible) }
      .sheet(item: $selected) { item in
        ReportView(
          item: item, close: { selected = nil },
          retry: {
            selected = nil
            exercise = data.moves.first { $0.id == item.exercise }
          }
        ).presentationDragIndicator(.visible)
      }
      .environmentObject(account)
      .onChange(of: account.owner, initial: true) { _, owner in
        selected = nil
        exercise = nil

        account.sync(data)
      }
      .onChange(of: phase) { _, value in if value == .active { account.sync(data) } }
      .onChange(of: data.reports.count + data.records.count) { _, _ in account.sync(data) }
      .environmentObject(data).tint(midnight).preferredColorScheme(.light)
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
          if ProcessInfo.processInfo.arguments.contains("-checkMotion") {
            PracticeEngine.check(data.moves)
          }
        }
      #endif
    }
  }
}
struct EntryView: View {
  let record: Record
  var body: some View {
    VStack(alignment: .leading, spacing: 8) {
      Text(record.source + "  ·  " + record.date.formatted(date: .abbreviated, time: .shortened))
        .font(.caption).foregroundStyle(.secondary)
      HStack {
        Text(record.title).bold()
        Spacer()
        Text(record.reading).bold()
      }
      if let protein = record.protein { Text("\(protein.formatted()) g protein") }
      if let carbs = record.carbs, let fat = record.fat {
        Text("\(carbs.formatted()) g carbs · \(fat.formatted()) g fat")
      }
      if !record.note.isEmpty { Text(record.note).font(.subheadline) }
    }.panel()
  }
}
