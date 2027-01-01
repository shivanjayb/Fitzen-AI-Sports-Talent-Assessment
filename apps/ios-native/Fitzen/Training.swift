import SwiftUI

struct Artwork: View {
  private static let cache: NSCache<NSString, UIImage> = {
    let cache = NSCache<NSString, UIImage>()
    cache.totalCostLimit = 16 * 1024 * 1024
    cache.countLimit = 24
    return cache
  }()
  static func load(_ file: String) -> UIImage? {
    if let cached = cache.object(forKey: file as NSString) { return cached }
    guard
      let url = Bundle.main.url(
        forResource: file, withExtension: nil, subdirectory: "drawable-nodpi"),
      let image = UIImage(contentsOfFile: url.path)
    else { return nil }
    cache.setObject(
      image, forKey: file as NSString, cost: Int(image.size.width * image.size.height * 4))
    return image
  }
  let file: String
  let fill: Bool
  init(_ file: String, fill: Bool = false) {
    self.file = file
    self.fill = fill
  }
  var body: some View {
    GeometryReader { proxy in
      if let image = Self.load(file) {
        let exercise = file.hasPrefix("m_")
        Image(uiImage: image).resizable().aspectRatio(contentMode: exercise && !fill ? .fit : .fill)
          .frame(
            width: max(0, proxy.size.width), height: max(0, proxy.size.height),
            alignment: exercise ? .center : .trailing
          )
          .background(exercise ? Color.white : Color.clear).clipped()
      } else {
        midnight
      }
    }.allowsHitTesting(false).accessibilityHidden(true)
  }
}
private struct StripWidth: PreferenceKey {
  static var defaultValue: CGFloat = 0
  static func reduce(value: inout CGFloat, nextValue: () -> CGFloat) { value = nextValue() }
}
struct Week: View {
  @Namespace private var selection
  @EnvironmentObject private var account: Account
  @Environment(\.accessibilityReduceMotion) private var reduced
  @State private var width: CGFloat = 0
  @Environment(\.dynamicTypeSize) private var size
  @EnvironmentObject var data: Journal
  @AppStorage("weeklyGoal") var weeklyGoal = 3
  @State var day = 6
  var body: some View {
    let calendar = Calendar.current
    let days = (-6...0).map { calendar.date(byAdding: .day, value: $0, to: Date())! }
    let local = data.records.filter { ["sec", "reps", "attempts"].contains($0.unit) }.map(\.date)
    let synced = account.includesCloud(data) ? Account.cloudTrainingDates(account.manual) : []
    let assessed = account.combinedReports(data).filter(\.assessed).map(\.date)
    let dates = local + synced + assessed
    let counts = days.map { day in dates.filter { calendar.isDate($0, inSameDayAs: day) }.count }
    let active = counts.filter { $0 > 0 }.count
    VStack(alignment: .leading, spacing: 10) {
      HStack {
        Label("Weekly activity", systemImage: "flame.fill").font(.headline)
        Spacer()
        let fraction = min(1, Double(active) / Double(max(1, data.demo ? 3 : weeklyGoal)))
        ZStack {
          Circle().stroke(.white.opacity(0.25), lineWidth: 4)
          Circle().trim(from: 0, to: fraction).stroke(
            ember, style: StrokeStyle(lineWidth: 4, lineCap: .round)
          )
          .rotationEffect(.degrees(-90))
          Image(systemName: fraction == 1 ? "checkmark" : "figure.run").font(.headline)
        }.frame(width: 38, height: 38).accessibilityHidden(true)
      }
      HStack(alignment: .firstTextBaseline) {
        Text(String(active)).font(.system(size: 54, weight: .semibold, design: .rounded))
          .contentTransition(.numericText())
        let target = data.demo ? 3 : weeklyGoal
        Text(active >= target ? "Goal reached" : "of \(target) " + (target == 1 ? "day" : "days"))
          .bold()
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
              Text(
                days[i],
                format: .dateTime.weekday(size.isAccessibilitySize ? .narrow : .abbreviated)
              ).font(.caption2).lineLimit(1).minimumScaleFactor(0.6)
              Text(days[i], format: .dateTime.day()).font(.subheadline.bold()).lineLimit(1)
                .minimumScaleFactor(0.65)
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
          .accessibilityLabel(days[i].formatted(.dateTime.weekday(.wide).month().day()))
          .accessibilityValue("\(counts[i]) sets")
          .accessibilityAddTraits(day == i ? .isSelected : [])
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
    }.sensoryFeedback(.selection, trigger: day)
      .animation(reduced ? nil : .spring(duration: 0.32), value: day).padding(16).foregroundStyle(
        .white
      )
      .background {
        Artwork("run.webp").scaleEffect(1.08).offset(x: reduced ? 0 : CGFloat(day - 3) * 3)
          .overlay(
            LinearGradient(
              colors: [midnight.opacity(0.94), midnight.opacity(0.44), .black.opacity(0.1)],
              startPoint: .leading, endPoint: .trailing))
      }.clipShape(.rect(cornerRadius: 26))
  }
}
struct Home: View {
  @EnvironmentObject var data: Journal
  @AppStorage("name") var name = "Athlete"
  @State var metric: Metric?
  @EnvironmentObject private var account: Account
  @Environment(\.accessibilityReduceMotion) private var reduce
  @Environment(\.dynamicTypeSize) private var typeSize
  let signIn: () -> Void
  let search: () -> Void
  private var display: String {
    if data.demo { return "Avery" }
    let local = name.trimmingCharacters(in: .whitespacesAndNewlines)
    return local.isEmpty || local == "Athlete" ? account.displayName : local
  }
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
        Brand()
        Spacer()
        if !data.demo && !account.signed {
          Button("Sign in", action: signIn).buttonStyle(FitButton())
        }
        Button {
          search()
        } label: {
          Image(systemName: "magnifyingglass").frame(width: 44, height: 44)
            .lens(22, interactive: true).accessibilityLabel("Search exercises")
        }
        Button {
          tab = 4
        } label: {
          Text(String(display.first ?? "A").uppercased()).bold().foregroundStyle(.white).frame(
            width: 44, height: 44
          ).lens(22, tint: midnight, interactive: true).accessibilityLabel("Profile")
        }
      }
      VStack(alignment: .leading) {
        HStack {
          Text(Date(), format: .dateTime.weekday(.wide).month(.abbreviated).day())
          Spacer()
          if !data.demo {
            Label(
              account.signed ? "Signed in" : "Guest",
              systemImage: account.signed ? "person.crop.circle.badge.checkmark" : "iphone")
          }
        }.font(.subheadline.weight(.medium)).foregroundStyle(.secondary)
        Text("Hello, " + (display.split(separator: " ").first.map(String.init) ?? "Athlete")).font(
          .largeTitle.bold())
      }
      Week()
      let newest = account.combinedReports(data).first
      if !data.demo && newest == nil {
        Button {
          tab = 1
        } label: {
          HStack(spacing: 14) {
            Image(systemName: "viewfinder").font(.title2.bold()).frame(width: 48, height: 48)
              .background(ember.gradient, in: Circle())
            VStack(alignment: .leading, spacing: 4) {
              Text("Start an assessment").font(.headline)
              Text("Choose a movement in Train").font(.subheadline).foregroundStyle(
                .white.opacity(0.84))
            }
            Spacer()
            Image(systemName: "arrow.right")
          }.padding(16).background(midnight.gradient, in: .rect(cornerRadius: 26)).foregroundStyle(
            .white)
        }
      }
      if data.demo, let first = data.reports.first {
        Button {
          latest = first
        } label: {
          HStack {
            VStack(alignment: .leading, spacing: 6) {
              Text("Motion replay").font(.subheadline.bold()).foregroundStyle(ember)
              Text(first.name).font(.title2.bold())
              Text("Play the set and inspect each rep").font(.caption)
            }
            Spacer()
            Image(systemName: "play.circle.fill").font(.system(size: 48)).foregroundStyle(ember)
          }.foregroundStyle(.white).padding(20).background(midnight, in: .rect(cornerRadius: 28))
        }
      }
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
                .containerRelativeFrame(.horizontal) { size, _ in
                  max(0, size * (typeSize.isAccessibilitySize ? 0.94 : 0.79))
                }
                .scrollTransition(.interactive, axis: .horizontal) { [reduce] content, phase in
                  content.scaleEffect(reduce || phase.isIdentity ? 1 : 0.94).rotationEffect(
                    .degrees(reduce ? 0 : phase.value * 3))
                }
            }
          }
        }.scrollTargetLayout()
      }.scrollIndicators(.hidden).scrollTargetBehavior(.viewAligned).frame(
        height: typeSize.isAccessibilitySize ? 354 : 204)
      if !data.demo, let item = newest {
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
      DisclosureGroup("Full-body check") {
        DailyCheck(selected: $selected)
      }.font(.headline).panel()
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
        .presentationDetents(m.unit == "kcal" ? [.large] : [.medium, .large])
    }
  }
}
struct Pass: View {
  let move: Movement
  let color: Color
  @Binding var selected: Movement?
  @State private var info = false
  @Environment(\.dynamicTypeSize) private var typeSize
  @Environment(\.accessibilityReduceMotion) var reduced
  var body: some View {
    ZStack(alignment: .topTrailing) {
      Button {
        selected = move
      } label: {
        ZStack(alignment: .bottomLeading) {
          color
          Artwork(move.photo, fill: true)
          LinearGradient(
            colors: [midnight.opacity(info ? 0.62 : 0.14), midnight.opacity(info ? 0.93 : 0.90)],
            startPoint: .top, endPoint: .bottom)
          VStack(alignment: .leading, spacing: 10) {
            Text(info ? "Setup" : move.category.capitalized).font(.caption.bold())
              .padding(.horizontal, 13).padding(.vertical, 8)
              .lens(20, tint: midnight.opacity(0.52))
            Spacer()
            if info {
              Text(move.setup.first ?? move.summary).font(.subheadline).lineLimit(4)
            }
            HStack {
              Text(move.name).font(.title3.bold()).lineLimit(2)
              Spacer()
              Image(systemName: "arrow.up.right")
            }
          }.padding(16).foregroundStyle(.white)
        }.frame(height: typeSize.isAccessibilitySize ? 350 : 200).clipShape(.rect(cornerRadius: 28))
      }
      Button {
        withAnimation(reduced ? nil : .spring(duration: 0.45)) { info.toggle() }
      } label: {
        Image(systemName: info ? "xmark" : "info").font(.headline)
          .foregroundStyle(.white).frame(width: 44, height: 44)
          .lens(22, tint: midnight.opacity(0.50), interactive: true)
      }.padding(10).accessibilityLabel(info ? "Hide setup" : "Show setup")
    }.modifier(Turn(angle: info && !reduced ? 180 : 0))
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
  @Binding var focusSearch: Bool
  @FocusState private var searching: Bool
  @State var query = ""
  @State var group = "All"
  @Environment(\.accessibilityReduceMotion) private var reduce
  var body: some View {
    Page {
      HStack(alignment: .firstTextBaseline) {
        Text("Train").font(.largeTitle.bold())
        Spacer()
        Text("\(data.moves.count) movements").font(.subheadline).foregroundStyle(.secondary)
      }
      HStack {
        Image(systemName: "magnifyingglass").foregroundStyle(.secondary)
        TextField("Search \(data.moves.count) exercises", text: $query)
          .accessibilityIdentifier("movementSearch")
          .focused($searching)
          .onChange(of: focusSearch, initial: true) { _, requested in
            if requested {
              searching = true
              focusSearch = false
            }
          }
          .textFieldStyle(.plain).autocorrectionDisabled().submitLabel(.search)
        if !query.isEmpty {
          Button {
            query = ""
          } label: {
            Image(systemName: "xmark.circle.fill").frame(width: 44, height: 44)
          }.accessibilityLabel("Clear search")
        }
      }.padding(.horizontal, 16).frame(minHeight: 54).lens(27, tint: .white.opacity(0.6))
      ScrollView(.horizontal) {
        HStack {
          ForEach(["All"] + Set(data.moves.map(\.category)).sorted(), id: \.self) { g in
            Button(g.capitalized) {
              withAnimation(reduce ? nil : .smooth(duration: 0.23)) { group = g }
            }
            .buttonStyle(FitButton(selected: group == g))
            .accessibilityAddTraits(group == g ? .isSelected : [])
          }
        }
      }.scrollIndicators(.hidden)
      let phrase = query.trimmingCharacters(in: .whitespacesAndNewlines)
      let list = data.moves.filter {
        (group == "All" || $0.category == group)
          && (phrase.isEmpty || $0.name.localizedCaseInsensitiveContains(phrase))
      }
      if list.isEmpty {
        ContentUnavailableView("No matching exercises", systemImage: "magnifyingglass")
        Button("Reset filters") {
          query = ""
          group = "All"
        }.buttonStyle(FitButton())
      }
      ForEach(list) { move in
        Button {
          searching = false
          selected = move
        } label: {
          HStack {
            Artwork(move.photo, fill: true).frame(width: 85, height: 74).clipShape(
              .rect(cornerRadius: 15))
            VStack(alignment: .leading) {
              Text(move.name).font(.headline)
              Text(move.category.capitalized + " · " + move.unit).font(.caption)
            }
            Spacer()
            Image(systemName: "chevron.right").font(.subheadline.bold()).foregroundStyle(.secondary)
              .padding(.trailing, 6)
          }.padding(10).lens(23, tint: .white.opacity(0.44), interactive: true)
        }.accessibilityIdentifier("exercise-" + move.id)
          .scrollTransition(.interactive, axis: .vertical) { [reduce] content, phase in
            content.scaleEffect(reduce || phase.isIdentity ? 1 : 0.975)
          }
      }
    }
  }
}
struct Exercise: View {
  @EnvironmentObject var data: Journal
  let move: Movement
  @Environment(\.dismiss) var dismiss
  @State var camera = false
  var body: some View {
    Page {
      HStack {
        Text(move.name).font(.title.bold())
        Spacer()
        Button("Done") { dismiss() }.buttonStyle(FitButton())
      }.padding(.top)
      Artwork(move.photo).frame(height: 215).clipShape(.rect(cornerRadius: 25))
      if data.demo {
        Text("Exit demo for a live assessment. You can practice logging a set here.").font(
          .subheadline)
      } else {
        Button {
          camera = true
        } label: {
          Label("Start camera assessment", systemImage: "camera.fill").primaryAction()
        }
      }
      DisclosureGroup("Technique and setup") {
        VStack(alignment: .leading, spacing: 12) {
          Text(move.summary).font(.subheadline.bold())
          ForEach(move.setup, id: \.self) { Label($0, systemImage: "checkmark.circle") }
        }.padding(.top, 12)
      }.font(.headline).panel()
      ManualSet(move: move)
    }.fullScreenCover(isPresented: $camera) {
      Practice(move: move) {
        camera = false
        dismiss()
      }
    }
  }
}
