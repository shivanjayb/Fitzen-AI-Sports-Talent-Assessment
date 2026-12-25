import HealthKit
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
let metrics = [
  Metric("Resting pulse", "bpm", 400), Metric("HRV", "ms", 2000), Metric("Weight", "kg", 1000),
  Metric("Sleep", "hours", 24), Metric("Water", "ml", 5000), Metric("Nutrition", "kcal", 10000),
]

struct EntryForm: View {
  let title, unit, source: String
  var cap = 99999.0
  @State var input = ""
  @State var meal = ""
  @State var protein = ""
  @State var carbs = ""
  @State var fat = ""
  @State var info = ""
  @State var estimateError = ""
  @EnvironmentObject var data: Journal
  @Environment(\.dismiss) var dismiss
  var body: some View {
    let n = Double(input.replacingOccurrences(of: ",", with: ".")) ?? 0
    let grams = Double(protein.replacingOccurrences(of: ",", with: "."))
    let carbohydrate = Double(carbs.replacingOccurrences(of: ",", with: "."))
    let fats = Double(fat.replacingOccurrences(of: ",", with: "."))
    let valid =
      (carbs.isEmpty || (0...1000).contains(carbohydrate ?? -1))
      && (fat.isEmpty || (0...1000).contains(fats ?? -1))
      && (protein.isEmpty || (0...1000).contains(grams ?? -1)) && n > 0 && n <= cap
      && (source == "Health" || n.rounded() == n)
      && (unit != "kcal" || !meal.trimmingCharacters(in: .whitespaces).isEmpty)
    VStack(alignment: .leading, spacing: 14) {
      Text(source == "Health" ? title : "Log a manual set").font(.title2.bold())
      if unit == "kcal" { TextField("Meal name", text: $meal).textFieldStyle(FitField()) }
      if unit == "kcal" {
        MealPhoto(meal: $meal)
        Button("Estimate from description") {
          guard let result = PracticeEngine()?.object("mealEstimate", [meal]),
            result.str("error").isEmpty
          else {
            estimateError = "Try 2 eggs and 1 banana, or enter label values."
            return
          }
          input = String(result.num("calories"))
          protein = String(result.num("protein"))
          carbs = String(result.num("carbs"))
          fat = String(result.num("fat"))
          info = result.str("portions") + " · " + result.str("note")
          estimateError = ""
        }.buttonStyle(FitButton()).disabled(meal.isEmpty)
        if !info.isEmpty { Text(info).font(.subheadline) }
        if !estimateError.isEmpty { Text(estimateError).font(.caption) }
        HStack {
          TextField("Carbs g", text: $carbs)
          TextField("Fat g", text: $fat)
        }.textFieldStyle(FitField()).keyboardType(.decimalPad)
          .onChange(of: meal) { _, _ in
            if !info.isEmpty {
              info = ""
              input = ""
              carbs = ""
              fat = ""
              protein = ""
            }
          }
        TextField("Protein in grams (optional)", text: $protein).keyboardType(.decimalPad)
          .textFieldStyle(FitField())
      }
      if unit == "ml" {
        WaterGlass(ml: n.isFinite && n >= 0 && n <= cap ? n : 0)
        Slider(
          value: Binding(
            get: { min(1000, max(0, n.isFinite ? n : 0)) }, set: { input = String(Int($0)) }),
          in: 0...1000, step: 50
        ).tint(.blue)
        HStack {
          ForEach([150, 250, 500], id: \.self) { amount in
            Button("\(amount) ml") { input = String(amount) }.buttonStyle(FitButton())
          }
        }
      }
      TextField("Enter \(unit)", text: $input).keyboardType(.decimalPad).textFieldStyle(FitField())
      Button {
        if valid
          && data.save(
            Record(
              title: unit == "kcal" ? meal : title, amount: n, unit: unit, source: source,
              note: info, protein: grams, carbs: carbohydrate, fat: fats))
        {
          dismiss()
        }
      } label: {
        Text(source == "Health" ? "Save reading" : "Save set").primaryAction()
      }.disabled(!valid).opacity(valid ? 1 : 0.45)
    }.panel()
  }
}

struct Health: View {
  @EnvironmentObject var account: Account
  @EnvironmentObject var data: Journal
  @AppStorage("sleepGoal") var goal = 8.0
  @State var metric: Metric?
  @State var expanded = false
  @State var appeared = false
  var body: some View {
    let entries = data.records.filter { $0.source == "Health" }
    let today = entries.filter { Calendar.current.isDateInToday($0.date) }
    let water = today.filter { $0.unit == "ml" }.reduce(0.0) { $0 + $1.amount }
    let baseline = Baseline(entries: entries, goal: goal)
    Page {
      Text("Health").font(.largeTitle.bold())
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
              .stroke(.white, style: StrokeStyle(lineWidth: 5, lineCap: .round)).padding(
                CGFloat(i * 9))
            }
          }.frame(width: 94, height: 94).rotationEffect(.degrees(133))
        }
        if baseline.score == nil {
          Text("Log HRV or resting pulse on seven days, including today.").font(.subheadline)
        }
        Button(expanded ? "Hide details −" : "How it works +") {
          withAnimation(.spring()) { expanded.toggle() }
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
            Color.indigo, Color(red: 0.82, green: 0.38, blue: 0.24),
            Color(red: 0.36, green: 0.39, blue: 0.7),
          ], startPoint: .bottomLeading, endPoint: .topTrailing), in: .rect(cornerRadius: 27)
      )
      .onAppear { withAnimation(.easeOut(duration: 0.85)) { appeared = true } }
      WatchReadings()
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
        }.panel().background(alignment: .bottom) {
          Capsule().fill(.blue.opacity(0.45)).frame(height: 9).scaleEffect(
            x: min(1, water / 2000), anchor: .leading)
        }
      }
      SignalGrid(selection: $metric)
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
      CheckIn()
      if !account.wellness.isEmpty {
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
      ForEach(entries) { EntryView(record: $0) }
    }.sheet(item: $metric) { m in
      ScrollView { EntryForm(title: m.title, unit: m.unit, source: "Health", cap: m.cap).padding() }
        .presentationDetents([.medium, .large])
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
      heart = try await samples(hr, start, end)
      oxygen = try await samples(o2, start, end).first
      if oxygen == nil && heart.isEmpty {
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
    if attempt == nil && !data.records.contains(where: { $0.id == sample.uuid }) {
      Button("Save " + name.lowercased() + (data.owner.isEmpty ? " locally" : " and sync")) {
        _ = data.save(
          Record(
            id: sample.uuid, date: sample.startDate, title: name, amount: amount, unit: unit,
            source: "Health"))
      }.buttonStyle(FitButton())
    }
  }
  var body: some View {
    if HKHealthStore.isHealthDataAvailable() {
      VStack(alignment: .leading, spacing: 9) {
        Label(
          attempt == nil ? "Apple Health · Last 24 hours" : "Watch readings during this set",
          systemImage: "applewatch"
        ).font(.headline)
        Text(
          "Only readings your watch shares with Apple Health are available. Sync may be delayed."
        ).font(.subheadline)
        Button(loading ? "Reading…" : "Read watch data") { Task { await read() } }.buttonStyle(FitButton()).disabled(loading)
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
      Button("Photograph meal", systemImage: "camera") { open = true }.buttonStyle(FitButton())
        .fullScreenCover(isPresented: $open) {
          FoodCamera { image in
            open = false
            guard let image else { return }
            status = "Checking this photo on your iPhone…"
            choices = []
            let size = image.size
            let scale = min(1, 640 / max(size.width, size.height))
            let rendered = UIGraphicsImageRenderer(
              size: CGSize(width: size.width * scale, height: size.height * scale)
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
              let engine = PracticeEngine()
              let suggestions = (request.results ?? []).prefix(16).compactMap {
                observation -> String? in
                let name = observation.identifier.replacingOccurrences(of: "_", with: " ")
                guard observation.confidence >= 0.25,
                  let result = engine?.object("mealEstimate", [name]), result["calories"] != nil
                else { return nil }
                return name
              }
              DispatchQueue.main.async {
                choices = Array(suggestions.prefix(4))
                status =
                  choices.isEmpty
                  ? "No clear food match. Enter the name and portion."
                  : "Choose the food, check the portion and then estimate."
              }
            }
          }.ignoresSafeArea()
        }
      Text(status).font(.caption)
      ForEach(choices, id: \.self) { option in Button(option) { meal = option }.buttonStyle(FitButton()) }
    }
  }
}
