import AVFoundation
import HealthKit
import JavaScriptCore
import SwiftUI
import Vision

struct Metric: Identifiable {
  let title, unit: String
  let cap: Double
  var id: String { title }
  init(_ title: String, _ unit: String, _ cap: Double) {
    self.title = title
    self.unit = unit
    self.cap = cap
  }
}

// Keep supported ranges aligned with the shared accountRows encoder.
let metrics = [
  Metric("Resting pulse", "bpm", 240), Metric("HRV", "ms", 400), Metric("Weight", "kg", 350),
  Metric("Sleep", "hours", 24), Metric("Water", "ml", 5000), Metric("Nutrition", "kcal", 10000),
]

private enum ReadingInput {
  static func number(_ text: String) -> Double? {
    let value = text.trimmingCharacters(in: .whitespacesAndNewlines)
      .replacingOccurrences(of: ",", with: ".")
    guard !value.isEmpty, value.allSatisfy({ $0.isNumber || $0 == "." }),
      let n = Double(value), n.isFinite
    else { return nil }
    return n
  }
  static func minimum(_ unit: String) -> Double {
    switch unit {
    case "bpm": return 25
    case "ms": return 1
    case "kg": return 15
    case "%": return 50
    default: return 0
    }
  }
  static func valid(_ value: Double, unit: String, cap: Double) -> Bool {
    value.isFinite && value > 0 && value >= minimum(unit) && value <= cap
  }
}

// Each lookup is isolated from camera assessment. No food descriptions leave the device.
private struct FoodResult: Decodable, Sendable {
  struct Suggestion: Decodable, Sendable {
    let label, serving, text: String
    let calories: Double
  }
  let suggestions: [Suggestion]
  let error, portions, note: String?
  let calories, protein, carbs, fat: Double?
  var complete: Bool {
    guard let calories, let protein, let carbs, let fat, error == nil else { return false }
    return ReadingInput.valid(calories, unit: "kcal", cap: 10000)
      && [protein, carbs, fat].allSatisfy { (0...1000).contains($0) }
  }
}

private final class FoodCatalog {
  private let context: JSContext
  private let foods: JSValue
  init?() {
    guard let js = JSContext(),
      let file = Bundle.main.url(forResource: "foods", withExtension: "js"),
      let code = try? String(contentsOf: file, encoding: .utf8)
    else { return nil }
    js.evaluateScript(code)
    guard js.exception == nil, let module = js.objectForKeyedSubscript("Foods"), module.isObject
    else { return nil }
    context = js
    foods = module
  }
  func find(_ text: String, scale: Double = 1) -> FoodResult? {
    guard (1...100).contains(text.count), scale > 0, scale.isFinite else { return nil }
    let answer = foods.invokeMethod("lookup", withArguments: [text, scale])
    defer { context.exception = nil }
    guard context.exception == nil, let raw = answer?.toString() else { return nil }
    return try? JSONDecoder().decode(FoodResult.self, from: Data(raw.utf8))
  }
}

private actor FoodSearch {
  static let shared = FoodSearch()
  private lazy var catalog = FoodCatalog()
  func find(_ query: String, scale: Double) -> FoodResult? {
    catalog?.find(query, scale: scale)
  }
}

private struct MealSearch: View {
  struct Query: Equatable {
    let text: String
    let scale: Double
  }
  @EnvironmentObject private var data: Journal
  @Environment(\.dismiss) private var dismiss
  @Environment(\.accessibilityReduceMotion) private var reduced
  @State private var meal = ""
  @State private var scale = 1.0
  @State private var labelMode = false
  @State private var calories = ""
  @State private var protein = ""
  @State private var carbs = ""
  @State private var fat = ""
  @State private var response: FoodResult?
  @State private var completed: Query?
  @State private var failure = false
  @FocusState private var typing: Bool

  private var text: String { meal.trimmingCharacters(in: .whitespacesAndNewlines) }
  private var query: Query { Query(text: labelMode ? "" : text, scale: scale) }
  private var match: FoodResult? { completed == query ? response : nil }
  private var record: Record? {
    guard !text.isEmpty, text.count <= 100 else { return nil }
    if labelMode {
      guard let kcal = ReadingInput.number(calories),
        ReadingInput.valid(kcal, unit: "kcal", cap: 10000),
        [protein, carbs, fat].allSatisfy({
          $0.isEmpty || (0...1000).contains(ReadingInput.number($0) ?? -1)
        })
      else { return nil }
      return Record(
        title: text, amount: kcal, unit: "kcal", source: "Health",
        protein: ReadingInput.number(protein), carbs: ReadingInput.number(carbs),
        fat: ReadingInput.number(fat))
    }
    guard let item = match, item.complete, let kcal = item.calories else { return nil }
    let info = ["Estimate", item.portions ?? "", item.note ?? ""].filter { !$0.isEmpty }.joined(
      separator: " · ")
    return Record(
      title: text, amount: kcal, unit: "kcal", source: "Health", note: info,
      protein: item.protein, carbs: item.carbs, fat: item.fat)
  }
  private func choose(_ name: String) {
    typing = false
    meal = name
    scale = 1
  }
  private func clearPreviousLabel() {
    guard !labelMode else { return }
    calories = ""
    protein = ""
    carbs = ""
    fat = ""
  }
  private func useLabel(_ saved: Record) {
    meal = saved.title
    calories = String(saved.amount)
    protein = saved.protein.map { String($0) } ?? ""
    carbs = saved.carbs.map { String($0) } ?? ""
    fat = saved.fat.map { String($0) } ?? ""
    labelMode = true
    typing = false
  }

  var body: some View {
    VStack(alignment: .leading, spacing: 14) {
      Text("Log a meal").font(.title2.bold())
      Picker("Meal input", selection: $labelMode) {
        Text("Food search").tag(false)
        Text("Manual").tag(true)
      }.pickerStyle(.segmented)
      TextField(
        "Meal name", text: $meal, prompt: Text(labelMode ? "Meal name" : "Try 2 roti and dal")
      )
      .focused($typing).textFieldStyle(FitField()).autocorrectionDisabled()
      .submitLabel(.search).onSubmit { typing = false }
      .onChange(of: meal) { _, _ in
        scale = 1
        failure = false
        // A new food search invalidates the previous label, even if the user
        // switches back to Manual before the new estimate arrives.
        clearPreviousLabel()
      }
      .onChange(of: scale) { _, _ in clearPreviousLabel() }
      if text.count > 100 {
        Text("Shorten the description to 100 characters.").font(.callout)
      } else if labelMode {
        VStack(spacing: 10) {
          TextField("Calories (kcal)", text: $calories)
          TextField("Protein (g)", text: $protein)
          HStack {
            TextField("Carbs (g)", text: $carbs)
            TextField("Fat (g)", text: $fat)
          }
        }.keyboardType(.decimalPad).textFieldStyle(FitField())
        Text("Enter calories for the whole meal. Nutrients are optional.").font(.footnote)
        if !calories.isEmpty && !text.isEmpty && record == nil {
          Text("Check calories (up to 10,000) and nutrients (0–1,000 g each).").font(.footnote)
        }
      } else {
        lookupView
        if !data.demo { MealPhoto(meal: $meal) }
      }
      if failure {
        Text("Couldn’t save this meal. Check available storage and try again.").font(.callout)
      }
      Button("Save meal") {
        guard let entry = record else { return }
        if data.save(entry) { dismiss() } else { failure = true }
      }.buttonStyle(FitPrimary()).disabled(record == nil)
    }
    .task(id: query) {
      let request = query
      guard (1...100).contains(request.text.count) else { return }
      do { try await Task.sleep(for: .milliseconds(190)) } catch { return }
      let result = await FoodSearch.shared.find(request.text, scale: request.scale)
      guard !Task.isCancelled, request == query else { return }
      withAnimation(reduced ? nil : .easeOut(duration: 0.18)) {
        response = result
        completed = request
      }
    }
  }

  @ViewBuilder private var lookupView: some View {
    if text.isEmpty {
      Text("Search offline by food, count or weight. Join foods with “and”.").font(.subheadline)
      ScrollView(.horizontal) {
        HStack {
          ForEach(["Roti", "Dal", "2 eggs", "Banana", "100 g paneer"], id: \.self) { item in
            Button(item) { choose(item) }.buttonStyle(FitButton())
          }
        }
      }.scrollIndicators(.hidden)
      let recent = data.records.lazy.filter { $0.source == "Health" && $0.unit == "kcal" }.prefix(3)
      if !recent.isEmpty {
        Text("Reuse a meal").font(.headline)
        ForEach(Array(recent)) { entry in
          Button {
            useLabel(entry)
          } label: {
            HStack {
              Text(entry.title).lineLimit(2)
              Spacer()
              Text(entry.reading).foregroundStyle(.secondary)
            }.frame(minHeight: 44).contentShape(Rectangle())
          }
        }
      }
    } else if completed != query {
      ProgressView("Checking portions…").font(.subheadline)
    } else if let result = match {
      if let entry = record {
        VStack(alignment: .leading, spacing: 7) {
          Text("Estimated · " + (result.portions ?? text)).font(.subheadline)
          Text(entry.reading).font(.title.bold()).contentTransition(.numericText())
          Text(
            "\((entry.protein ?? 0).formatted()) g protein · \((entry.carbs ?? 0).formatted()) g carbs · \((entry.fat ?? 0).formatted()) g fat"
          )
          .font(.subheadline)
          if let note = result.note, !note.isEmpty { Text(note).font(.footnote) }
        }.foregroundStyle(.white).padding(16).frame(maxWidth: .infinity, alignment: .leading)
          .background(midnight.gradient, in: .rect(cornerRadius: 22))
        Text("Portion multiplier").font(.subheadline.bold())
        Picker("Portion multiplier", selection: $scale) {
          ForEach([0.5, 1.0, 1.5, 2.0], id: \.self) { n in Text(n.formatted() + "×").tag(n) }
        }.pickerStyle(.segmented)
        Button("Edit estimated values") { useLabel(entry) }.buttonStyle(FitButton())
      } else {
        Text(result.error ?? "Check the serving size or use Manual.").font(.subheadline)
        if scale != 1 { Button("Reset portion") { scale = 1 }.buttonStyle(FitButton()) }
      }
      let alternatives = result.suggestions.filter { $0.text.lowercased() != text.lowercased() }
      if !alternatives.isEmpty {
        Text("Per standard serving").font(.caption).foregroundStyle(.secondary)
        ScrollView(.horizontal) {
          HStack {
            ForEach(alternatives, id: \.text) { item in
              Button {
                choose(item.text)
              } label: {
                VStack(alignment: .leading) {
                  Text(item.label).font(.headline)
                  Text("\(item.serving) · \(item.calories.formatted()) kcal").font(.caption)
                }.padding(12).lens(16, interactive: true)
              }
            }
          }
        }.scrollIndicators(.hidden)
      }
    } else {
      Text("Food search unavailable. Use Manual to enter label values.").font(.subheadline)
    }
  }
}

struct EntryForm: View {
  let title, unit, source: String
  var cap = 99999.0
  @State private var input = ""
  @State private var failure = false
  @EnvironmentObject var data: Journal
  @Environment(\.dismiss) var dismiss
  var body: some View {
    if unit == "kcal" {
      MealSearch().panel()
    } else {
      let n = ReadingInput.number(input) ?? 0
      let valid =
        ReadingInput.valid(n, unit: unit, cap: cap) && (source == "Health" || n.rounded() == n)
      VStack(alignment: .leading, spacing: 14) {
        Text(title).font(.title2.bold())
        if unit == "ml" {
          WaterGlass(ml: valid ? n : 0)
          Slider(
            value: Binding(get: { min(1000, max(0, n)) }, set: { input = String(Int($0)) }),
            in: 0...1000, step: 50
          ).tint(.blue).accessibilityLabel("Water in millilitres")
          ScrollView(.horizontal) {
            HStack {
              ForEach([150, 250, 500], id: \.self) { amount in
                Button("\(amount) ml") { input = String(amount) }.buttonStyle(FitButton())
              }
            }
          }.scrollIndicators(.hidden)
        }
        TextField("Enter \(unit)", text: $input).keyboardType(.decimalPad).textFieldStyle(
          FitField())
        if !valid && !input.isEmpty {
          let floor = ReadingInput.minimum(unit)
          Text(
            floor > 0
              ? "Enter \(floor.formatted())–\(cap.formatted()) \(unit)."
              : "Enter a positive amount up to \(cap.formatted()) \(unit)."
          ).font(.footnote)
        }
        if failure {
          Text("Couldn’t save this entry. Check available storage and try again.").font(.footnote)
        }
        Button(source == "Health" ? "Save reading" : "Save set") {
          if valid && data.save(Record(title: title, amount: n, unit: unit, source: source)) {
            dismiss()
          } else {
            failure = true
          }
        }.buttonStyle(FitPrimary()).disabled(!valid)
      }.panel()
    }
  }
}

struct Health: View {
  @EnvironmentObject var account: Account
  @EnvironmentObject var data: Journal
  @AppStorage("sleepGoal") var goal = 8.0
  @State var metric: Metric?
  @State var expanded = false
  @State var appeared = false
  @State private var section = 0
  @Environment(\.accessibilityReduceMotion) private var reduced
  var body: some View {
    let external = account.includesCloud(data) ? account.importedHealth : []
    let entries = (data.records.filter { $0.source == "Health" } + external).sorted {
      $0.date > $1.date
    }
    let today = entries.filter { Calendar.current.isDateInToday($0.date) }
    let water = today.filter { $0.unit == "ml" }.reduce(0.0) { $0 + $1.amount }
    let baseline = Baseline(entries: entries, goal: data.demo ? 8 : goal)
    Page {
      HStack {
        Text("Health").font(.largeTitle.bold())
        Spacer()
        Button {
          metric = metrics[5]
        } label: {
          Label("Meal", systemImage: "plus")
        }.buttonStyle(FitButton(selected: true)).accessibilityLabel("Add meal")
      }
      Picker("Health section", selection: $section) {
        Text("Today").tag(0)
        Text("Journal").tag(1)
        Text("History").tag(2)
      }.pickerStyle(.segmented).sensoryFeedback(.selection, trigger: section)
      if section == 0 {
        VStack(alignment: .leading, spacing: 14) {
          HStack {
            VStack(alignment: .leading) {
              Text(baseline.score == nil ? "Recovery baseline" : "Recovery estimate").bold()
              Text(baseline.score.map { "\($0) / 100" } ?? "\(baseline.days) / 7 days").font(
                .system(size: 32, weight: .bold, design: .rounded)
              ).contentTransition(.numericText())
            }
            Spacer()
            ZStack {
              ForEach(0..<3) { i in
                let fraction = baseline.score.map { Double($0) / 100 } ?? Double(baseline.days) / 7
                Circle().trim(from: 0, to: 0.76).stroke(
                  .white.opacity(0.35), style: StrokeStyle(lineWidth: 5, lineCap: .round)
                ).padding(CGFloat(i * 9))
                Circle().trim(
                  from: 0, to: appeared ? 0.76 * max(0, min(1, 3 * fraction - Double(i))) : 0
                )
                .stroke(
                  AngularGradient(
                    colors: [.white, Color(red: 1, green: 0.76, blue: 0.51), ember, .white],
                    center: .center), style: StrokeStyle(lineWidth: 5, lineCap: .round)
                ).padding(
                  CGFloat(i * 9))
              }
            }.frame(width: 94, height: 94).rotationEffect(.degrees(133))
          }
          if baseline.score == nil {
            Text("Log HRV or resting pulse on seven days, including today.").font(.subheadline)
          }
          Button(expanded ? "Hide details −" : "How it works +") {
            withAnimation(reduced ? nil : .smooth(duration: 0.32)) { expanded.toggle() }
          }.buttonStyle(FitButton()).bold()
          if expanded {
            Text(
              "Your estimate starts at 50. Eligible readings are compared with your recent average. Sleep is compared with your goal."
            ).font(.subheadline)
            ForEach(baseline.factors.indices, id: \.self) { i in
              let factor = baseline.factors[i]
              HStack {
                Text(factor.0)
                Text(factor.2).font(.caption)
                Spacer()
                Text(String(format: "%+.1f points", factor.1 * 20 / Double(baseline.factors.count)))
              }
            }
          }
        }.padding(20).foregroundStyle(.white).background(
          LinearGradient(
            colors: [
              midnight, Color(red: 0.16, green: 0.19, blue: 0.29),
              Color(red: 0.50, green: 0.26, blue: 0.22), ember,
            ], startPoint: .bottomLeading, endPoint: .topTrailing), in: .rect(cornerRadius: 27)
        )
        .onAppear { withAnimation(reduced ? nil : .easeOut(duration: 0.85)) { appeared = true } }
        if !data.demo {
          DisclosureGroup {
            WatchReadings().padding(.top, 8)
          } label: {
            Label("Apple Health & watch", systemImage: "applewatch").font(.headline)
          }.panel()
        }
        DayTrace()
        Button {
          metric = metrics[4]
        } label: {
          HStack {
            VStack(alignment: .leading) {
              Text("Water today")
              Text((water / 1000).formatted() + " L").font(.title.bold()).contentTransition(
                .numericText())
            }
            Spacer()
            Image(systemName: "plus.circle.fill").font(.largeTitle).foregroundStyle(.blue)
          }.panel()
        }.accessibilityIdentifier("logWater")
        SignalGrid(selection: $metric)
      } else if section == 1 {
        let meals = today.filter { $0.unit == "kcal" }
        VStack(alignment: .leading, spacing: 8) {
          Text("Nutrition today").bold()
          Text("\(meals.reduce(0){$0+$1.amount}.formatted()) kcal").font(.title.bold())
          Text(
            "\(meals.reduce(0){$0+($1.protein ?? 0)}.formatted()) g protein logged  ·  \(meals.count) meals"
          )
          Button {
            metric = metrics[5]
          } label: {
            Label("Add meal", systemImage: "fork.knife").primaryAction()
          }
        }.panel()
        ForEach(meals) { EntryView(record: $0) }
        CheckIn()
      } else {
        if account.includesCloud(data) && !account.wellness.isEmpty {
          DisclosureGroup("Account readings") {
            ForEach(account.wellness.indices, id: \.self) { index in
              let row = account.wellness[index]
              let values = row.obj("values")
              VStack(alignment: .leading) {
                Text(row.str("recorded_on") + " · " + row.str("title")).bold()
                Text(
                  values.keys.sorted().map { $0 + " " + values.num($0).formatted() }.joined(
                    separator: " · "))
              }.frame(maxWidth: .infinity, alignment: .leading)
            }
          }.panel()
        }
        Text("Reading history").font(.title2.bold())
        if entries.isEmpty {
          ContentUnavailableView(
            "No journal readings yet", systemImage: "waveform.path.ecg",
            description: Text("Add a reading from Today or log a meal in Journal."))
        }
        ForEach(entries) { EntryView(record: $0) }
      }
    }.animation(reduced ? nil : .smooth(duration: 0.24), value: section).sheet(item: $metric) { m in
      ScrollView { EntryForm(title: m.title, unit: m.unit, source: "Health", cap: m.cap).padding() }
        .presentationDetents(m.unit == "kcal" ? [.large] : [.medium, .large])
        .presentationDragIndicator(.visible)
    }
  }
}

struct Baseline {
  var days = 0
  var factors: [(String, Double, String)] = []
  var score: Int? {
    factors.isEmpty
      ? nil : Int((50 + 20 * factors.reduce(0.0) { $0 + $1.1 } / Double(factors.count)).rounded())
  }
  init(entries: [Record], goal: Double) {
    let cal = Calendar.current
    let start = cal.date(byAdding: .day, value: -29, to: cal.startOfDay(for: Date()))!
    for m in metrics.prefix(2) {
      var seen = Set<Date>()
      let samples = entries.filter {
        $0.title == m.title && $0.unit == m.unit && $0.date >= start && $0.date <= Date()
          && seen.insert(cal.startOfDay(for: $0.date)).inserted
      }
      days = max(days, min(6, samples.count))
      guard samples.count >= 7, let current = samples.first, cal.isDateInToday(current.date) else {
        continue
      }
      let prior = samples.dropFirst().map(\.amount)
      let mean = prior.reduce(0, +) / Double(prior.count)
      let sd = sqrt(prior.reduce(0) { $0 + pow($1 - mean, 2) } / Double(prior.count))
      let z = (current.amount - mean) / max(1, sd)
      factors.append(
        (
          m.title, max(-2.5, min(2.5, m.unit == "bpm" ? -z : z)),
          String(format: "%+.1f ", current.amount - mean) + m.unit
        ))
    }
    if !factors.isEmpty,
      let sleep = entries.first(where: { $0.unit == "hours" && cal.isDateInToday($0.date) })
    {
      factors.append(
        (
          "Sleep", max(-2.5, min(2.5, (sleep.amount - goal) / 1.5)),
          String(format: "%+.1f h", sleep.amount - goal)
        ))
    }
  }
}

struct WatchReadings: View {
  var attempt: Assessment? = nil
  @EnvironmentObject var data: Journal
  @State var heart: [HKQuantitySample] = []
  @State var oxygen: HKQuantitySample?
  @State var status = ""
  @State var loading = false
  let rate = HKUnit.count().unitDivided(by: .minute())
  let store = HKHealthStore()
  func samples(_ type: HKQuantityType, _ start: Date, _ end: Date) async throws
    -> [HKQuantitySample]
  {
    let p = HKQuery.predicateForSamples(
      withStart: start, end: end, options: [.strictStartDate, .strictEndDate])
    let query = HKSampleQueryDescriptor(
      predicates: [.quantitySample(type: type, predicate: p)],
      sortDescriptors: [SortDescriptor(\HKQuantitySample.startDate, order: .reverse)],
      limit: attempt == nil ? 1 : 1000)
    return try await query.result(for: store)
  }
  @MainActor func read() async {
    guard !data.demo, !loading else { return }
    loading = true
    status = ""
    heart = []
    oxygen = nil
    defer { loading = false }
    let hr = HKQuantityType(.heartRate)
    let o2 = HKQuantityType(.oxygenSaturation)
    do {
      try await store.requestAuthorization(toShare: [], read: [hr, o2])
      let end = attempt?.date ?? Date()
      let start = end.addingTimeInterval(-(attempt?.report.num("durationSec") ?? 86400))
      let bpm = try? await samples(hr, start, end)
      let saturation = try? await samples(o2, start, end)
      guard !Task.isCancelled else { return }
      heart = bpm ?? []
      oxygen = saturation?.first
      if bpm == nil || saturation == nil {
        status = "Some watch readings couldn’t be loaded. Check Apple Health access."
      } else if oxygen == nil && heart.isEmpty {
        status = "No matching readings. Check Apple Health access and watch sync."
      }
    } catch { status = "Unable to read Apple Health. Check permissions." }
  }
  @ViewBuilder func reading(
    _ sample: HKQuantitySample, _ name: String, _ amount: Double, _ unit: String
  ) -> some View {
    Text(
      "\(name) · \(amount.formatted(.number.precision(.fractionLength(0...1)))) \(unit) · "
        + sample.startDate.formatted(date: .abbreviated, time: .shortened))
    if attempt == nil && data.records.contains(where: { $0.id == sample.uuid }) {
      Label("Saved to your journal", systemImage: "checkmark.circle").font(.caption)
    } else if attempt == nil && ReadingInput.valid(amount, unit: unit, cap: unit == "%" ? 100 : 240)
    {
      Button("Save " + name.lowercased() + (data.owner.isEmpty ? " locally" : " and sync")) {
        _ = data.save(
          Record(
            id: sample.uuid, date: sample.startDate, title: name, amount: amount, unit: unit,
            source: "Health"))
      }.buttonStyle(FitButton())
    }
  }
  var body: some View {
    if !data.demo && HKHealthStore.isHealthDataAvailable() {
      VStack(alignment: .leading, spacing: 9) {
        Label(
          attempt == nil ? "Apple Health · Last 24 hours" : "Watch readings during this set",
          systemImage: "applewatch"
        ).font(.headline)
        Text(
          "Only readings your watch shares with Apple Health are available. Sync may be delayed."
        ).font(.subheadline)
        Button(loading ? "Reading…" : "Read watch data") { Task { await read() } }.buttonStyle(
          FitButton()
        ).disabled(loading)
        if !status.isEmpty { Text(status).font(.caption) }
        if let sample = heart.first {
          reading(sample, "Heart rate", sample.quantity.doubleValue(for: rate), "bpm")
        }
        if heart.count >= 3 {
          let values = heart.map { $0.quantity.doubleValue(for: rate) }
          Text(
            String(
              format: "Average %.0f bpm · Peak %.0f bpm · %d samples",
              values.reduce(0, +) / Double(values.count), values.max() ?? 0, values.count))
        }
        if let sample = oxygen {
          reading(
            sample, "Oxygen saturation", sample.quantity.doubleValue(for: .percent()) * 100, "%")
        }
      }.panel()
    }
  }
}

struct FoodCamera: UIViewControllerRepresentable {
  let finish: (UIImage?) -> Void
  class Delegate: NSObject, UINavigationControllerDelegate, UIImagePickerControllerDelegate {
    let finish: (UIImage?) -> Void
    init(_ callback: @escaping (UIImage?) -> Void) { finish = callback }
    func imagePickerControllerDidCancel(_ picker: UIImagePickerController) { finish(nil) }
    func imagePickerController(
      _ picker: UIImagePickerController,
      didFinishPickingMediaWithInfo info: [UIImagePickerController.InfoKey: Any]
    ) { finish(info[.originalImage] as? UIImage) }
  }
  func makeCoordinator() -> Delegate { Delegate(finish) }
  func makeUIViewController(context: Context) -> UIImagePickerController {
    let picker = UIImagePickerController()
    picker.sourceType = .camera
    picker.delegate = context.coordinator
    return picker
  }
  func updateUIViewController(_ controller: UIImagePickerController, context: Context) {}
}
struct MealPhoto: View {
  @Binding var meal: String
  @State var open = false
  @State var status = ""
  @State var choices: [String] = []
  var body: some View {
    if UIImagePickerController.isSourceTypeAvailable(.camera) {
      Button("Photograph meal", systemImage: "camera") {
        Task { @MainActor in
          let granted = await AVCaptureDevice.requestAccess(for: .video)
          if granted {
            open = true
          } else {
            status = "Allow camera access in Settings or type a meal name."
          }
        }
      }.buttonStyle(FitButton())
        .fullScreenCover(isPresented: $open) {
          FoodCamera { image in
            open = false
            guard let image else { return }
            status = "Checking this photo on your iPhone…"
            choices = []
            let size = image.size
            guard size.width > 0, size.height > 0 else {
              status = "Try entering the food name."
              return
            }
            let scale = min(1, 640 / max(size.width, size.height))
            let format = UIGraphicsImageRendererFormat()
            format.scale = 1
            let rendered = UIGraphicsImageRenderer(
              size: CGSize(width: size.width * scale, height: size.height * scale), format: format
            ).image { _ in
              image.draw(
                in: CGRect(x: 0, y: 0, width: size.width * scale, height: size.height * scale))
            }
            guard let frame = rendered.cgImage else {
              status = "Try entering the food name."
              return
            }
            DispatchQueue.global(qos: .userInitiated).async {
              let request = VNClassifyImageRequest()
              try? VNImageRequestHandler(cgImage: frame, options: [:]).perform([request])
              let catalog = FoodCatalog()
              let suggestions = (request.results ?? []).prefix(16).compactMap {
                observation -> String? in
                let name = observation.identifier.replacingOccurrences(of: "_", with: " ")
                guard observation.confidence >= 0.25,
                  catalog?.find(name)?.complete == true
                else { return nil }
                return name
              }
              DispatchQueue.main.async {
                choices = Array(suggestions.prefix(4))
                status =
                  choices.isEmpty
                  ? "No clear food match. Enter the name and portion."
                  : "Select a food, then confirm its portion. Photos cannot determine serving size."
              }
            }
          }.ignoresSafeArea()
        }
      if !status.isEmpty { Text(status).font(.caption) }
      ForEach(choices, id: \.self) { option in
        Button(option) { meal = option }.buttonStyle(FitButton())
      }
    }
  }
}

#if DEBUG
  enum HealthChecks {
    static func run() -> Bool {
      guard let catalog = FoodCatalog(),
        catalog.find("2 eggs and 1 banana")?.calories == 261,
        catalog.find("roti", scale: 0.5)?.calories == 60,
        catalog.find("100 g paneer")?.protein == 18,
        catalog.find("rot")?.suggestions.first?.label == "Roti",
        catalog.find("2 eggs and unknown")?.complete == false,
        catalog.find("0 g rice")?.complete == false,
        ReadingInput.number("7,5") == 7.5,
        ["nan", "inf", "1e3", "-3", "7..2"].allSatisfy({ ReadingInput.number($0) == nil }),
        !ReadingInput.valid(25, unit: "hours", cap: 24),
        !ReadingInput.valid(1, unit: "bpm", cap: 240)
      else { return false }
      let week = (0..<7).map { day in
        Record(
          date: Calendar.current.date(byAdding: .day, value: -day, to: Date())!,
          title: "Resting pulse", amount: 60, unit: "bpm", source: "Health")
      }
      return Baseline(entries: week, goal: 8).score == 50
        && Baseline(entries: Array(week.dropLast()) + [week[0]], goal: 8).score == nil
    }
  }
#endif
