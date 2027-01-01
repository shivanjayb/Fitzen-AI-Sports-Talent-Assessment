import Charts
import SwiftUI

struct DailyCheck: View {
  @EnvironmentObject var data: Journal
  @Binding var selected: Movement?
  let ids = ["countermovement-jump", "bodyweight-squat", "push-up", "plank"]
  var body: some View {
    let completed = Set(
      data.reports.filter {
        $0.assessed && $0.integrity.str("verdict") != "fail"
          && Calendar.current.isDateInToday($0.date)
      }.map(\.exercise))
    VStack(alignment: .leading, spacing: 10) {
      Text("Full-body check  ·  \(ids.filter(completed.contains).count)/4").font(.headline)
      ForEach(ids, id: \.self) { id in
        if let move = data.moves.first(where: { $0.id == id }) {
          Button {
            selected = move
          } label: {
            HStack {
              Image(systemName: completed.contains(id) ? "checkmark.circle.fill" : "circle")
                .foregroundStyle(completed.contains(id) ? ember : midnight)
              Text(move.name)
              Spacer()
              Image(systemName: "chevron.right").font(.caption)
            }.frame(minHeight: 38)
          }
        }
      }
    }.panel()
  }
}
struct Reports: View {
  @EnvironmentObject var data: Journal
  @Binding var selected: Assessment?
  @State var choice = ""
  @State var form = true
  var body: some View {
    let eligible = data.reports.filter(\.comparable)
    let keys = Array(Set(eligible.map { $0.name + " · " + $0.raw.str("unit") })).sorted()
    let key = keys.contains(choice) ? choice : keys.first ?? ""
    let matches = eligible.filter { $0.name + " · " + $0.raw.str("unit") == key }.prefix(8)
    if data.excluded > 0 {
      Text("\(data.excluded) unreadable or altered reports excluded.").panel()
    }
    if !data.reports.isEmpty {
      if data.demo {
        Text("Open a report and drag across the curve to inspect the movement.")
      } else {
        VStack(alignment: .leading, spacing: 12) {
          Text("\(eligible.count) of \(data.reports.count) sets ready to compare").bold()
          if !keys.isEmpty {
            Picker("Movement", selection: Binding(get: { key }, set: { choice = $0 })) {
              ForEach(keys, id: \.self) { Text($0).tag($0) }
            }
          }
          if matches.count >= 2 {
            Picker("Show", selection: $form) {
              Text("Form").tag(true)
              Text("Result").tag(false)
            }.pickerStyle(.segmented)
            Chart(Array(matches.reversed())) { item in
              LineMark(
                x: .value("Set", item.date),
                y: .value("Result", form ? item.report.num("formScore") : item.raw.num("value"))
              ).symbol(.circle)
            }.foregroundStyle(ember).frame(height: 130)
            let delta = matches[0].report.num("formScore") - matches[1].report.num("formScore")
            if form {
              Text(
                String(
                  format: "%.0f/100  ·  %+.0f since last set", matches[0].report.num("formScore"),
                  delta)
              ).bold()
            }
            Text("Latest \(matches.count) eligible sets").font(.caption)
          } else {
            Text(
              "Complete two sets of the same exercise with strong tracking and live checks to see a trend."
            )
          }
        }.panel()
      }
      ForEach(data.reports) { item in
        Button {
          selected = item
        } label: {
          VStack(alignment: .leading, spacing: 6) {
            HStack {
              Text(item.name)
              Spacer()
              Text(item.reading)
            }.bold()
            Text(item.date.formatted()).font(.caption)
            Label(item.verdict, systemImage: item.comparable ? "checkmark.shield" : "waveform.path")
              .font(.subheadline)
          }.panel()
        }
      }
    }
  }
}

struct DayTrace: View {
  @EnvironmentObject var data: Journal
  @State var index = 0
  var entries: [Record] {
    let sets = data.reports.filter(\.assessed).map {
      Record(
        date: $0.date, title: $0.name, amount: $0.raw.num("value"), unit: $0.raw.str("unit"),
        source: "Camera")
    }
    return (data.records + sets).filter { Calendar.current.isDateInToday($0.date) }.sorted {
      $0.date > $1.date
    }
  }
  func fraction(_ date: Date) -> CGFloat {
    let parts = Calendar.current.dateComponents([.hour, .minute, .second], from: date)
    return
      (CGFloat(parts.hour ?? 0) * 3600 + CGFloat(parts.minute ?? 0) * 60
      + CGFloat(parts.second ?? 0)) / 86400
  }
  var body: some View {
    let items = entries
    if !items.isEmpty {
      let i = min(index, items.count - 1)
      let current = items[i]
      VStack(alignment: .leading, spacing: 10) {
        HStack {
          Text("Today’s timeline").font(.headline)
          Spacer()
          Button {
            index = i + 1
          } label: {
            Image(systemName: "chevron.left").frame(width: 44, height: 44).accessibilityLabel(
              "Earlier entry")
          }.disabled(i == items.count - 1)
          Button {
            index = i - 1
          } label: {
            Image(systemName: "chevron.right").frame(width: 44, height: 44).accessibilityLabel(
              "Later entry")
          }.disabled(i == 0)
        }
        GeometryReader { g in
          let width = max(1, g.size.width - 12)
          Canvas { ctx, size in
            for tick in 0...48 {
              let x = 6 + CGFloat(tick) * width / 48
              let h: CGFloat = tick % 12 == 0 ? 30 : 12
              ctx.fill(
                Path(CGRect(x: x, y: 23 - h / 2, width: 1, height: h)), with: .color(.secondary))
            }
            for (j, event) in items.enumerated() {
              let x = 6 + fraction(event.date) * width
              ctx.fill(
                Path(roundedRect: CGRect(x: x - 2, y: 8, width: 4, height: 30), cornerRadius: 2),
                with: .color(event.source == "Health" ? .indigo : .orange))
              if j == i {
                ctx.stroke(
                  Path(roundedRect: CGRect(x: x - 6, y: 3, width: 12, height: 40), cornerRadius: 6),
                  with: .color(midnight), lineWidth: 2)
              }
            }
          }.contentShape(Rectangle()).onTapGesture { point in
            let location = (point.x - 6) / width
            index =
              items.indices.min {
                abs(fraction(items[$0].date) - location) < abs(fraction(items[$1].date) - location)
              } ?? 0
          }.simultaneousGesture(
            DragGesture(minimumDistance: 6).onChanged { v in
              guard abs(v.translation.width) > abs(v.translation.height) else { return }
              let location = (v.location.x - 6) / width
              index =
                items.indices.min {
                  abs(fraction(items[$0].date) - location)
                    < abs(fraction(items[$1].date) - location)
                } ?? 0
            })
        }.frame(height: 46)
        HStack {
          Text(current.date, style: .time)
          Text(current.title).bold()
          Spacer()
          Text(current.reading)
        }.font(.subheadline)
      }.panel().sensoryFeedback(.selection, trigger: index)
    }
  }
}
struct CheckIn: View {
  @EnvironmentObject var data: Journal
  @State var mood = 0
  @State var note = ""
  let names = ["Rough", "Low", "Okay", "Good", "Great"]
  var body: some View {
    VStack(alignment: .leading, spacing: 12) {
      Text("How are you feeling?").font(.headline)
      HStack(spacing: 4) {
        ForEach(names.indices, id: \.self) { i in
          Button {
            withAnimation(.snappy) { mood = i + 1 }
          } label: {
            Text(names[i]).font(.caption.bold()).minimumScaleFactor(0.7).frame(
              maxWidth: .infinity, minHeight: 44
            ).lens(22, tint: mood == i + 1 ? midnight : .white.opacity(0.55), interactive: true)
              .foregroundStyle(mood == i + 1 ? Color.white : midnight)
          }
        }
      }
      if mood > 0 {
        TextField("Notes (optional)", text: $note, axis: .vertical).textFieldStyle(FitField())
          .onChange(of: note) { _, n in note = String(n.prefix(350)) }
        Button("Save check-in") {
          if data.save(
            Record(
              title: "Mood · " + names[mood - 1], amount: Double(mood), unit: "/5",
              source: "Health", note: note))
          {
            mood = 0
            note = ""
          }
        }.buttonStyle(FitPrimary())
      }
    }.panel()
  }
}
struct WaterGlass: View {
  let ml: Double
  @Environment(\.accessibilityReduceMotion) var reduced
  var body: some View {
    TimelineView(.animation(minimumInterval: 1 / 24, paused: reduced)) { tick in
      Canvas { ctx, size in
        let time = tick.date.timeIntervalSinceReferenceDate
        for layer in 1...2 {
          var wave = Path()
          wave.move(to: CGPoint(x: 0, y: size.height))
          for x in stride(from: 0, through: Int(size.width) + 1, by: 2) {
            let phase = Double(x) / 22 + time * Double(layer)
            let y = size.height * (1 - min(1, ml / 1000)) + sin(phase) * 5
            wave.addLine(to: CGPoint(x: Double(x), y: y))
          }
          wave.addLine(to: CGPoint(x: size.width, y: size.height))
          wave.closeSubpath()
          if ml > 0 { ctx.fill(wave, with: .color(.cyan.opacity(0.42))) }
        }
      }
    }.frame(height: 96).background(.blue.opacity(0.1)).clipShape(.rect(cornerRadius: 20))
      .overlay { Text("\(Int(ml)) ml").font(.title.bold()).contentTransition(.numericText()) }
  }
}

struct SignalGrid: View {
  @EnvironmentObject var data: Journal
  @Binding var selection: Metric?
  @State var reveal = false
  @Environment(\.accessibilityReduceMotion) var reduce
  var body: some View {
    LazyVGrid(columns: [GridItem(.flexible()), GridItem(.flexible())]) {
      ForEach(metrics.prefix(4)) { m in
        let points = Array(
          data.records.lazy.filter {
            $0.source == "Health" && $0.title == m.title && $0.unit == m.unit
          }.prefix(10))
        Button {
          selection = m
        } label: {
          VStack(alignment: .leading, spacing: 7) {
            HStack {
              Text(m.title).font(.subheadline.bold())
              Spacer(minLength: 2)
              Image(systemName: "plus.circle.fill").foregroundStyle(ember).accessibilityHidden(true)
            }
            Text(points.first?.reading ?? "— " + m.unit).font(.title3.bold())
            if let latest = points.first {
              let peak = max(1, points.map(\.amount).max() ?? 1)
              HStack(alignment: .bottom, spacing: 4) {
                ForEach(points.reversed()) { record in
                  Capsule().fill(record.id == latest.id ? ember : midnight.opacity(0.24)).frame(
                    height: max(2, 34 * record.amount / peak)
                  ).scaleEffect(y: reveal ? 1 : 0, anchor: .bottom)
                }
              }.frame(maxWidth: .infinity).frame(height: 34)
              Text(latest.date, format: .dateTime.month(.abbreviated).day().hour().minute()).font(
                .caption)
            } else {
              Text("Add reading").font(.caption)
            }
          }.panel()
        }
      }
    }.onAppear { withAnimation(reduce ? nil : .easeOut(duration: 0.48)) { reveal = true } }
  }
}
struct FeaturedMoves: View {
  @EnvironmentObject var data: Journal
  @Binding var selected: Movement?
  @State var page = 0
  let slides = [
    ("run.webp", "Bodyweight", "bodyweight-squat"), ("strength.webp", "Strength", "goblet-squat"),
    ("jump.webp", "Power", "countermovement-jump"),
  ]
  var body: some View {
    TabView(selection: $page) {
      ForEach(slides.indices, id: \.self) { i in
        let slide = slides[i]
        if let move = data.moves.first(where: { $0.id == slide.2 }) {
          ZStack(alignment: .bottomLeading) {
            Artwork(slide.0)
            LinearGradient(
              colors: [.clear, midnight.opacity(0.95)], startPoint: .top, endPoint: .bottom)
            VStack(alignment: .leading, spacing: 10) {
              Text(slide.1).font(.caption.bold()).padding(10).background(
                .black.opacity(0.5), in: Capsule())
              Text(move.name).font(.title.bold())
              HStack {
                Button {
                  selected = move
                } label: {
                  Label("View exercise", systemImage: "play.fill").bold().padding(12)
                    .foregroundStyle(midnight).lens(
                      24, tint: .white.opacity(0.85), interactive: true)
                }
                Spacer()
                Button("\(i+1) / 3  ›") { withAnimation(.snappy) { page = (i + 1) % 3 } }
                  .buttonStyle(FitButton()).padding(
                    12)
              }
            }.foregroundStyle(.white).padding(18)
          }.tag(i)
        }
      }
    }.tabViewStyle(.page(indexDisplayMode: .never)).frame(height: 274).clipShape(
      .rect(cornerRadius: 28))
  }
}
