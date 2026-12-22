import SwiftUI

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
  Metric("Sleep", "hours", 24), Metric("Water", "ml", 5000), Metric("Nutrition", "kcal", 99999),
]

struct EntryForm: View {
  let title, unit, source: String
  var cap = 99999.0
  @State var input = ""
  @State var meal = ""
  @State var protein = ""
  @EnvironmentObject var data: Journal
  @Environment(\.dismiss) var dismiss
  var body: some View {
    let n = Double(input.replacingOccurrences(of: ",", with: ".")) ?? 0
    let grams = Double(protein.replacingOccurrences(of: ",", with: "."))
    let valid =
      (protein.isEmpty || (0...1000).contains(grams ?? -1)) && n > 0 && n <= cap
      && (source == "Health" || n.rounded() == n)
      && (unit != "kcal" || !meal.trimmingCharacters(in: .whitespaces).isEmpty)
    VStack(alignment: .leading, spacing: 14) {
      Text(source == "Health" ? title : "Log a manual set").font(.title2.bold())
      if unit == "kcal" { TextField("Meal name", text: $meal).textFieldStyle(.roundedBorder) }
      if unit == "kcal" {
        TextField("Protein in grams (optional)", text: $protein).keyboardType(.decimalPad)
          .textFieldStyle(.roundedBorder)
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
            Button("\(amount) ml") { input = String(amount) }.buttonStyle(.bordered)
          }
        }
      }
      TextField("Enter \(unit)", text: $input).keyboardType(.decimalPad).textFieldStyle(
        .roundedBorder)
      Button {
        if valid
          && data.save(
            Record(
              title: unit == "kcal" ? meal : title, amount: n, unit: unit, source: source,
              protein: grams))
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
        }.bold()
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
        $0.unit == m.unit && $0.date >= start && $0.date <= Date()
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
