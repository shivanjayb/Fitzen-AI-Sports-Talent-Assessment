import SwiftUI

struct Artwork: View {
  let file: String
  init(_ file: String) { self.file = file }
  var body: some View {
    GeometryReader { proxy in
      if let url = Bundle.main.url(
        forResource: file, withExtension: nil, subdirectory: "drawable-nodpi"),
        let image = UIImage(contentsOfFile: url.path)
      {
        let exercise = file.hasPrefix("m_")
        Image(uiImage: image).resizable().aspectRatio(contentMode: exercise ? .fit : .fill)
          .frame(width: proxy.size.width, height: proxy.size.height,
                 alignment: exercise ? .center : .trailing)
          .background(exercise ? Color.white : Color.clear).clipped()
      } else {
        midnight
      }
    }
  }
}
private struct StripWidth: PreferenceKey {
  static var defaultValue: CGFloat = 0
  static func reduce(value: inout CGFloat, nextValue: () -> CGFloat) { value = nextValue() }
}
struct Week: View {
  @Namespace private var selection
  @Environment(\.accessibilityReduceMotion) private var reduced
  @State private var width: CGFloat = 0
  @EnvironmentObject var data: Journal
  @State var day = 6
  var body: some View {
    let calendar = Calendar.current
    let days = (-6...0).map { calendar.date(byAdding: .day, value: $0, to: Date())! }
    let counts = days.map { d in
      data.records.filter { $0.source != "Health" && calendar.isDate($0.date, inSameDayAs: d) }
        .count
        + data.reports.filter { $0.assessed && calendar.isDate($0.date, inSameDayAs: d) }.count
    }
    let active = counts.filter { $0 > 0 }.count
    VStack(alignment: .leading, spacing: 10) {
      Label("Weekly activity", systemImage: "flame.fill").font(.subheadline.bold())
      HStack(alignment: .firstTextBaseline) {
        Text(String(active)).font(.system(size: 54, weight: .semibold, design: .rounded))
          .contentTransition(.numericText())
        Text(active >= 3 ? "Goal reached" : "of 3 days").bold()
      }
      Text(
        (day == 6 ? "Today" : days[day].formatted(.dateTime.month().day())) + "  ·  "
          + (counts[day] == 1 ? "1 set" : "\(counts[day]) sets")
      ).font(.subheadline)
      HStack(spacing: 1) {
        ForEach(days.indices, id: \.self) { i in
          Button {
            day = i
          } label: {
            VStack(spacing: 2) {
              Text(days[i], format: .dateTime.weekday(.abbreviated)).font(.caption2)
              Text(days[i], format: .dateTime.day()).font(.subheadline.bold())
              Circle().fill(counts[i] > 0 ? ember : .gray.opacity(0.48)).frame(width: 4, height: 4)
            }.padding(.vertical, 6).frame(maxWidth: .infinity)
              .foregroundStyle(i == day ? midnight : .white).background {
                if i == day {
                  RoundedRectangle(cornerRadius: 14, style: .continuous)
                    .fill(.white.opacity(0.94))
                    .matchedGeometryEffect(id: "activity", in: selection)
                }
              }.contentShape(Rectangle())
          }
        }
      }.padding(4).lens(18, tint: midnight.opacity(0.48)).environment(
        \.colorScheme, .dark
      )
      .background {
        GeometryReader { proxy in
          Color.clear.preference(key: StripWidth.self, value: proxy.size.width)
        }
      }.onPreferenceChange(StripWidth.self) { width = $0 }
      .simultaneousGesture(
        DragGesture(minimumDistance: 8).onChanged { v in
          guard width > 0, abs(v.translation.width) > abs(v.translation.height) else { return }
          day = min(6, max(0, Int(v.location.x / width * 7)))
        })
    }.animation(reduced ? nil : .spring(duration: 0.32), value: day).padding(14).foregroundStyle(.white)
      .background {
        Artwork("run.webp").scaleEffect(1.08).offset(x: reduced ? 0 : CGFloat(day - 3) * 3)
          .overlay(
            LinearGradient(
              colors: [midnight.opacity(0.86), .clear], startPoint: .leading, endPoint: .trailing))
      }.clipShape(.rect(cornerRadius: 26))
  }
}
struct Home: View {
  @EnvironmentObject var data: Journal
  @AppStorage("name") var name = "Athlete"
  @State var metric: Metric?
  @Binding var latest: Assessment?
  @Binding var tab: Int
  @Binding var selected: Movement?
  let ids = ["bodyweight-squat", "countermovement-jump", "push-up", "plank"]
  let colors = [
    Color(red: 1, green: 0.77, blue: 0.55), Color(red: 0.68, green: 0.84, blue: 1),
    Color(red: 0.81, green: 0.76, blue: 1), Color(red: 0.84, green: 0.93, blue: 0.65),
  ]
  var body: some View {
    Page {
      HStack {
        Image(systemName: "bolt.fill").foregroundStyle(ember)
        Text("fitzen").font(.title2.bold())
        Spacer()
        Button {
          tab = 1
        } label: {
          Image(systemName: "magnifyingglass").frame(width: 44, height: 44)
            .lens(22, interactive: true).accessibilityLabel("Search exercises")
        }
        Button {
          tab = 4
        } label: {
          Text(String(name.first ?? "A").uppercased()).bold().foregroundStyle(.white).frame(
            width: 44, height: 44
          ).lens(22, tint: midnight, interactive: true).accessibilityLabel("Profile")
        }
      }
      VStack(alignment: .leading) {
        Text(Date(), format: .dateTime.weekday(.wide).month(.wide).day()).font(.subheadline)
          .foregroundStyle(.secondary)
        Text("Hi, " + (name.split(separator: " ").first.map(String.init) ?? "Athlete")).font(
          .largeTitle.bold())
      }
      Week()
      HStack {
        Text("Quick start").font(.title2.bold())
        Spacer()
        Button("All exercises ↗") { tab = 1 }.buttonStyle(FitButton()).font(.subheadline.bold())
      }
      ScrollView(.horizontal) {
        LazyHStack(spacing: 12) {
          ForEach(ids.indices, id: \.self) { i in
            if let move = data.moves.first(where: { $0.id == ids[i] }) {
              Pass(move: move, color: colors[i], selected: $selected)
                .containerRelativeFrame(.horizontal) { size, _ in size * 0.79 }
                .scrollTransition(.interactive, axis: .horizontal) { content, phase in
                  content.scaleEffect(phase.isIdentity ? 1 : 0.90).rotationEffect(
                    .degrees(phase.value * 7))
                }
            }
          }
        }.scrollTargetLayout()
      }.scrollIndicators(.hidden).scrollTargetBehavior(.viewAligned).scrollClipDisabled().frame(
        height: 204)
      if let item = data.reports.first {
        Button {
          latest = item
        } label: {
          VStack(alignment: .leading, spacing: 7) {
            Label("Latest assessment", systemImage: "waveform.path.ecg").font(.subheadline.bold())
            HStack {
              Text(item.name)
              Spacer()
              Text(item.reading)
            }.font(.headline)
            Text(item.verdict + "  ·  View report ↗").font(.subheadline)
          }.panel()
        }
      }
      DailyCheck(selected: $selected)
      HStack {
        Text("Your signals").font(.title2.bold())
        Spacer()
        Button("All vitals ↗") { tab = 3 }.buttonStyle(FitButton())
      }
      SignalGrid(selection: $metric)
      FeaturedMoves(selected: $selected)
      Button {
        tab = 2
      } label: {
        Label("View training history", systemImage: "clock.arrow.circlepath").primaryAction()
      }
    }.sheet(item: $metric) { m in
      ScrollView { EntryForm(title: m.title, unit: m.unit, source: "Health", cap: m.cap).padding() }
        .presentationDetents([.medium, .large])
    }
  }
}
struct Pass: View {
  let move: Movement
  let color: Color
  @Binding var selected: Movement?
  @State private var info = false
  @Environment(\.accessibilityReduceMotion) var reduced
  private var symbol: String {
    switch move.id {
    case "bodyweight-squat": return "dumbbell.fill"
    case "countermovement-jump": return "figure.jump.rope"
    case "push-up": return "figure.strengthtraining.traditional"
    default: return "figure.core.training"
    }
  }
  var body: some View {
    ZStack {
      color
      if info {
        Artwork(move.photo).overlay(.black.opacity(0.50))
      } else {
        Canvas { context, size in
          for i in 1...20 {
            let r = CGFloat(i) * 18
            context.stroke(
              Path(ellipseIn: CGRect(x: size.width - r, y: 40 - r, width: 2 * r, height: 2 * r)),
              with: .color(.white.opacity(0.45)), lineWidth: 1)
          }
        }
      }
      VStack(alignment: .leading) {
        HStack {
          Text(info ? "Setup" : move.category.capitalized).font(.caption.bold()).padding(9)
            .lens(18, tint: .white.opacity(0.72))
          Spacer()
          Button {
            withAnimation(.spring(duration: 0.48)) { info.toggle() }
          } label: {
            Image(systemName: info ? "xmark.circle.fill" : "info.circle.fill").font(.title)
              .foregroundStyle(info ? .white : midnight).frame(width: 44, height: 44)
          }.accessibilityLabel("Toggle setup")
        }
        Spacer()
        if info {
          Text(move.setup.first ?? move.summary).foregroundStyle(.white).font(.headline)
        } else {
          Image(systemName: symbol).font(.system(size: 56, weight: .medium)).rotationEffect(
            .degrees(-9)
          ).frame(maxWidth: .infinity)
        }
        Spacer()
        Button {
          selected = move
        } label: {
          HStack {
            Text(move.name).font(.headline).lineLimit(2)
            Spacer()
            Image(systemName: "arrow.up.right")
          }.foregroundStyle(info ? .white : midnight)
        }
      }.padding(16)
    }.frame(height: 200).clipShape(.rect(cornerRadius: 26))
      .overlay(RoundedRectangle(cornerRadius: 26).stroke(.white.opacity(0.8)))
      .modifier(Turn(angle: info && !reduced ? 180 : 0))
      .contentShape(Rectangle())
      .onTapGesture { selected = move }
  }
}

private struct Turn: AnimatableModifier {
  var angle: Double
  var animatableData: Double {
    get { angle }
    set { angle = newValue }
  }
  func body(content: Content) -> some View {
    content.rotation3DEffect(
      .degrees(angle > 90 ? angle - 180 : angle), axis: (0, 1, 0), perspective: 0.42)
  }
}
struct Library: View {
  @Binding var selected: Movement?
  @EnvironmentObject var data: Journal
  @State var query = ""
  @State var group = "All"
  var body: some View {
    Page {
      Text("Train").font(.largeTitle.bold())
      TextField("Search \(data.moves.count) exercises", text: $query).textFieldStyle(FitField())
      ScrollView(.horizontal) {
        HStack {
          ForEach(["All"] + Set(data.moves.map(\.category)).sorted(), id: \.self) { g in
            Button(g.capitalized) { withAnimation { group = g } }
              .buttonStyle(FitButton(selected: group == g))
              .accessibilityAddTraits(group == g ? .isSelected : [])
          }
        }
      }.scrollIndicators(.hidden)
      let list = data.moves.filter {
        (group == "All" || $0.category == group)
          && (query.isEmpty || $0.name.localizedCaseInsensitiveContains(query))
      }
      if list.isEmpty { Text("No matching movements") }
      ForEach(list) { move in
        Button {
          selected = move
        } label: {
          HStack {
            Artwork(move.photo).frame(width: 76, height: 70).clipShape(.rect(cornerRadius: 15))
            VStack(alignment: .leading) {
              Text(move.name).font(.headline)
              Text(move.category.capitalized + " · " + move.unit).font(.caption)
            }
            Spacer()
            Image(systemName: "arrow.up.right")
          }.padding(10).lens(23, interactive: true)
        }
      }
    }
  }
}
struct Exercise: View {
  let move: Movement
  @Environment(\.dismiss) var dismiss
  @State var camera = false
  var body: some View {
    Page {
      Text(move.name).font(.title.bold()).padding(.top)
      Artwork(move.photo).frame(height: 215).clipShape(.rect(cornerRadius: 25))
      Button {
        camera = true
      } label: {
        Label("Start camera assessment", systemImage: "camera.fill").primaryAction()
      }
      Text(move.summary).font(.headline)
      ForEach(move.setup, id: \.self) { Label($0, systemImage: "checkmark.circle") }
      EntryForm(title: move.name, unit: move.unit, source: "Manual")
    }.fullScreenCover(isPresented: $camera) {
      Practice(move: move) {
        camera = false
        dismiss()
      }
    }
  }
}
