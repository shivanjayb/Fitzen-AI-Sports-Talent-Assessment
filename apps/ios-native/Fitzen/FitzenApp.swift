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

extension View {
  @ViewBuilder func glassPanel() -> some View {
    if #available(iOS 26, *) {
      self.glassEffect(.regular, in: .rect(cornerRadius: 26))
    } else {
      self.background(.regularMaterial, in: .rect(cornerRadius: 26))
    }
  }
  func panel() -> some View {
    self.padding(17).frame(maxWidth: .infinity, alignment: .leading)
      .glassPanel()
  }
  func primaryAction() -> some View {
    self.font(.headline).foregroundStyle(.white).frame(maxWidth: .infinity).padding(.vertical, 16)
      .background(midnight, in: Capsule())
  }
}
struct Page<Content: View>: View {
  @ViewBuilder let content: () -> Content
  var body: some View {
    ZStack {
      LinearGradient(
        colors: [
          Color(red: 1, green: 0.79, blue: 0.64), Color(red: 0.87, green: 0.88, blue: 1),
          Color(white: 0.98),
        ], startPoint: .topLeading, endPoint: .bottomTrailing
      ).ignoresSafeArea()
      ScrollView {
        LazyVStack(alignment: .leading, spacing: 16, content: content).padding(.horizontal, 16)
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
      RootView(account: account).id(account.owner).defaultAppStorage(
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
          Button("Start assessment") { tab = 1 }.primaryAction()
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
            Button("Log a workout") { tab = 1 }.primaryAction()
          }
          ForEach(workouts) { EntryView(record: $0) }
        }.tabItem { Label("Reports", systemImage: "chart.bar.fill") }.tag(2)
        Health().tabItem { Label("Health", systemImage: "heart.fill") }.tag(3)
        Page {
          Text("Profile").font(.largeTitle.bold())
          AccountPanel()
          VStack(alignment: .leading) {
            Text("Display name").bold()
            TextField("Athlete", text: $name).textFieldStyle(.roundedBorder)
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
