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
  var reading: String { amount.formatted(.number.precision(.fractionLength(0...2))) + " " + unit }
}

final class Journal: ObservableObject {
  let moves: [Movement]
  @Published private(set) var records: [Record] = []
  @Published var error: String?
  let file: URL
  private var writable = true
  init() {
    file = URL.applicationSupportDirectory.appending(path: "journal.json")
    do {
      let data = try Data(
        contentsOf: Bundle.main.url(forResource: "movements", withExtension: "json")!)
      moves = try JSONDecoder().decode([Movement].self, from: data)
    } catch {
      moves = []
      self.error = "Could not open the exercise library."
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
  func panel() -> some View {
    self.padding(17).frame(maxWidth: .infinity, alignment: .leading)
      .background(.ultraThinMaterial, in: .rect(cornerRadius: 25))
      .background(Color.white.opacity(0.56), in: .rect(cornerRadius: 25))
      .overlay(RoundedRectangle(cornerRadius: 25).stroke(.white.opacity(0.8)))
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
  @StateObject var data = Journal()
  @State var tab = 0
  @State var exercise: Movement?
  @AppStorage("name") var name = "Athlete"
  @AppStorage("sleepGoal") var goal = 8.0
  var body: some Scene {
    WindowGroup {
      TabView(selection: $tab) {
        Home(tab: $tab, selected: $exercise).tabItem { Label("Home", systemImage: "house.fill") }
          .tag(0)
        Library(selected: $exercise).tabItem {
          Label("Train", systemImage: "figure.strengthtraining.traditional")
        }.tag(1)
        Page {
          Text("Reports").font(.largeTitle.bold())
          Week()
          Text("Training history").font(.title2.bold())
          let workouts = data.records.filter { $0.source != "Health" }
          if workouts.isEmpty {
            ContentUnavailableView(
              "No sets yet", systemImage: "chart.xyaxis.line",
              description: Text("Your first set will appear here."))
            Button("Choose an exercise") { tab = 1 }.primaryAction()
          }
          ForEach(workouts) { EntryView(record: $0) }
        }.tabItem { Label("Reports", systemImage: "chart.bar.fill") }.tag(2)
        Health().tabItem { Label("Health", systemImage: "heart.fill") }.tag(3)
        Page {
          Text("Profile").font(.largeTitle.bold())
          VStack(alignment: .leading) {
            Text("Display name").bold()
            TextField("Athlete", text: $name).textFieldStyle(.roundedBorder)
            Stepper("Sleep goal   " + goal.formatted() + " h", value: $goal, in: 1...24, step: 0.5)
          }.panel()
          Label("Offline on this iPhone", systemImage: "lock.shield").bold()
          Text(
            "Fitzen stores your journal locally. Camera frames are processed on device and discarded. Deleting the app removes your journal."
          )
        }.tabItem { Label("Profile", systemImage: "person.fill") }.tag(4)
      }
      .sheet(item: $exercise) { move in Exercise(move: move).presentationDragIndicator(.visible) }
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
      if !record.note.isEmpty { Text(record.note).font(.subheadline) }
    }.panel()
  }
}
