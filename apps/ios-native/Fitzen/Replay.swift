import SwiftUI

func drawPose(
  _ ctx: inout GraphicsContext, _ points: [CGPoint?], live: Bool, zones: [String: String] = [:]
) {
  let keys = [11, 12, 13, 14, 15, 16, 23, 24, 25, 26, 27, 28, 31, 32]
  let joints = live ? keys.map { points.indices.contains($0) ? points[$0] : nil } : points
  guard joints.count == 14 else { return }
  let pairs = [
    (0, 1), (0, 2), (2, 4), (1, 3), (3, 5), (0, 6), (1, 7), (6, 7), (6, 8), (8, 10), (10, 12),
    (7, 9), (9, 11), (11, 13),
  ]
  for (i, j) in pairs {
    guard let a = joints[i], let b = joints[j] else { continue }
    var path = Path()
    path.move(to: a)
    path.addLine(to: b)
    let color: Color = i % 2 == 0 ? .mint : .orange
    ctx.stroke(
      path, with: .color(.black.opacity(0.3)), style: StrokeStyle(lineWidth: 8, lineCap: .round))
    ctx.stroke(
      path, with: .color(color), style: StrokeStyle(lineWidth: live ? 3 : 5, lineCap: .round))
  }
  if !live, let left = joints[0], let right = joints[1], let hip = joints[6], let other = joints[7]
  {
    let shoulder = CGPoint(x: (left.x + right.x) / 2, y: (left.y + right.y) / 2)
    let dx = shoulder.x - (hip.x + other.x) / 2
    let dy = shoulder.y - (hip.y + other.y) / 2
    let scale = 16 / max(1, hypot(dx, dy))
    ctx.fill(
      Path(
        ellipseIn: CGRect(
          x: shoulder.x + dx * scale - 9, y: shoulder.y + dy * scale - 9, width: 18, height: 18)),
      with: .color(.white))
  }
  for (i, p) in points.enumerated() {
    guard let point = p else { continue }
    let r: CGFloat = live ? 3 : 4
    if live && i >= 11 {
      let color: Color =
        ["bad": Color.red, "good": .mint, "ok": .yellow][zones[String(i)] ?? ""] ?? .orange
      ctx.fill(
        Path(ellipseIn: CGRect(x: point.x - 6, y: point.y - 6, width: 12, height: 12)),
        with: .color(color))
    }
    ctx.fill(
      Path(ellipseIn: CGRect(x: point.x - r, y: point.y - r, width: r * 2, height: r * 2)),
      with: .color(.white))
  }
}
struct TracePoint: Identifiable {
  static let code = Array("ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_")
  let id: Int
  let time, angle: Double
  let pose: [CGPoint?]
  init?(_ index: Int, _ row: [Any]) {
    guard row.count == 3, let ms = row[0] as? Double, let degrees = row[1] as? Double,
      ms.isFinite, ms >= 0, degrees.isFinite, abs(degrees) < 1_000_000, let text = row[2] as? String
    else { return nil }
    id = index
    time = ms
    angle = degrees
    let chars = Array(text)
    pose =
      chars.count == 28
      ? stride(from: 0, to: 28, by: 2).map { i in
        guard let x = Self.code.firstIndex(of: chars[i]),
          let y = Self.code.firstIndex(of: chars[i + 1])
        else { return nil }
        return CGPoint(x: (Double(x) - 31.5) / 74, y: (Double(y) - 31.5) / 74)
      } : []
  }
}
struct FormReplay: View {
  let samples: [TracePoint], reps: [JSON], label: String
  @State private var cursor: Double
  @State private var playing = false
  @State private var started = false
  @Environment(\.accessibilityReduceMotion) private var reduceMotion
  @Environment(\.scenePhase) private var phase
  let demo: Bool
  init(item: Assessment) {
    demo = item.raw.str("source") == "demo"
    let list = item.report.obj("reps").rows("list")
    reps = list
    label = item.raw.str("label")
    let points = (item.raw["replay"] as? [[Any]] ?? []).enumerated().compactMap {
      TracePoint($0.offset, $0.element)
    }
    samples = points.sorted { $0.time < $1.time }
    let bad = list.first { !$0.flag("valid") } ?? [:]
    _cursor = State(
      initialValue: item.raw.str("source") == "demo"
        ? 0 : max(0, min(samples.last?.time ?? 0, bad.num("startMs") + bad.num("eccentricMs"))))
  }
  var body: some View {
    if let last = samples.last, last.time > 0 {
      let frame = samples.min { abs($0.time - cursor) < abs($1.time - cursor) } ?? last
      let current = reps.firstIndex { $0.num("startMs") <= cursor && $0.num("endMs") >= cursor }
      VStack(alignment: .leading, spacing: 10) {
        HStack {
          Label("Motion replay", systemImage: "figure.run").font(.headline)
          Spacer()
          Text(String(format: "%.2f s", cursor / 1000)).monospacedDigit()
        }
        let visible = abs(frame.time - cursor) <= 400 && frame.pose.contains { $0 != nil }
        ZStack {
          Canvas { ctx, size in
            let mid = CGPoint(x: size.width / 2, y: size.height / 2)
            for radius in [32, 64, 96] as [CGFloat] {
              ctx.stroke(
                Path(
                  ellipseIn: CGRect(
                    x: mid.x - radius, y: mid.y - radius, width: 2 * radius, height: 2 * radius)),
                with: .color(.white.opacity(0.12)), lineWidth: 1)
            }
            if visible {
              let scale = min(size.width, size.height)
              drawPose(
                &ctx,
                frame.pose.map {
                  $0.map { CGPoint(x: mid.x + $0.x * scale, y: mid.y + $0.y * scale) }
                }, live: false)
            }
          }
          if !visible { Text("Tracking gap").font(.caption) }
        }.frame(height: 198).background(
          RadialGradient(
            colors: [.indigo.opacity(0.42), .clear], center: .center, startRadius: 0, endRadius: 140
          ))
        HStack {
          Button {
            if cursor >= last.time { cursor = 0 }
            playing.toggle()
          } label: {
            Image(systemName: playing ? "pause.fill" : "play.fill").frame(width: 44, height: 44)
              .lens(24, tint: midnight.opacity(0.56), interactive: true)
          }.accessibilityLabel(playing ? "Pause" : "Play")
          Canvas { ctx, size in
            let lo = samples.map(\.angle).min() ?? 0
            let hi = samples.map(\.angle).max() ?? 0
            var path = Path()
            var previous: Double?
            for sample in samples {
              guard sample.pose.contains(where: { $0 != nil }) else {
                previous = nil
                continue
              }
              let location = CGPoint(
                x: size.width * sample.time / last.time,
                y: 3 + (size.height - 6) * (hi - sample.angle) / max(1, hi - lo))
              if let previous, sample.time - previous <= 400 {
                path.addLine(to: location)
              } else {
                path.move(to: location)
              }
              previous = sample.time
            }
            ctx.stroke(path, with: .color(.mint), lineWidth: 2)
            ctx.fill(
              Path(
                CGRect(
                  x: size.width * cursor / last.time - 1.5, y: 0, width: 3, height: size.height)),
              with: .color(.orange))
          }.frame(height: 52)
            .accessibilityLabel("Replay position")
            .accessibilityValue(String(format: "%.2f seconds", cursor / 1000))
            .contentShape(Rectangle()).overlay {
              GeometryReader { g in
                Color.clear.contentShape(Rectangle())
                  .onTapGesture { location in
                    playing = false
                    cursor = min(1, max(0, location.x / max(1, g.size.width))) * last.time
                  }
                  .simultaneousGesture(
                    DragGesture(minimumDistance: 8).onChanged { v in
                      guard abs(v.translation.width) > abs(v.translation.height) else { return }
                      playing = false
                      cursor = min(1, max(0, v.location.x / max(1, g.size.width))) * last.time
                    })
              }
            }.accessibilityAdjustableAction { direction in
              playing = false
              cursor = max(0, min(last.time, cursor + (direction == .increment ? 200 : -200)))
            }
        }
        if !reps.isEmpty {
          ScrollView(.horizontal) {
            HStack(spacing: 8) {
              ForEach(reps.indices, id: \.self) { i in
                let rep = reps[i]
                let valid = rep.flag("valid")
                Button {
                  playing = false
                  cursor = min(last.time, max(0, rep.num("startMs") + rep.num("eccentricMs")))
                } label: {
                  Label(
                    "Rep \(i + 1)",
                    systemImage: valid ? "checkmark.circle" : "exclamationmark.circle"
                  )
                  .font(.subheadline.bold())
                  .foregroundStyle(valid ? Color.mint : .orange)
                  .padding(.horizontal, 12)
                  .frame(minHeight: 44)
                  .background(.white.opacity(i == current ? 0.18 : 0.06), in: Capsule())
                }.buttonStyle(.plain)
                  .accessibilityLabel("Rep \(i + 1), " + (valid ? "valid" : "review"))
                  .accessibilityHint("Jump to this rep in the replay")
                  .accessibilityAddTraits(i == current ? .isSelected : [])
              }
            }
          }.scrollIndicators(.hidden)
        }
        Text(visible ? "\(label)  ·  \(Int(frame.angle.rounded()))°" : "Angle unavailable").font(
          .subheadline.bold())
        if let current {
          let rep = reps[current]
          let faults = rep["faults"] as? [String] ?? []
          Text(
            "Rep \(current+1)  ·  " + (rep.flag("valid") ? "Valid" : faults.first ?? "Review range")
          ).font(.subheadline)
        } else {
          Text("Drag across the curve to inspect your form.").font(.subheadline)
        }
      }.foregroundStyle(.white).padding(18).background(midnight, in: .rect(cornerRadius: 28))
        .onAppear {
          if demo && !started && !reduceMotion { playing = true }
          started = true
        }
        .onDisappear { playing = false }
        .onChange(of: phase) { _, next in if next != .active { playing = false } }
        .onChange(of: reduceMotion) { _, reduce in if reduce { playing = false } }
        .task(id: playing) {
          guard playing else { return }
          let start = ProcessInfo.processInfo.systemUptime
          let offset = cursor
          while !Task.isCancelled && cursor < last.time {
            do { try await Task.sleep(for: .milliseconds(50)) } catch { return }
            guard !Task.isCancelled, playing else { return }
            cursor = min(last.time, offset + 1000 * (ProcessInfo.processInfo.systemUptime - start))
          }
          if !Task.isCancelled { playing = false }
        }
    }
  }
}
struct ReportView: View {
  @EnvironmentObject var data: Journal
  let item: Assessment
  var saved = true
  var nextSample: () -> Void = {}
  let close, retry: () -> Void
  @State private var revealed = false
  @Environment(\.accessibilityReduceMotion) var reduce
  var body: some View {
    let r = item.report
    let reps = r.obj("reps")
    let score = item.assessed ? Int(r.num("formScore")) : 0
    VStack(spacing: 0) {
      HStack {
        Text(data.demo ? "Sample replay" : "Session report").font(.headline)
        Spacer()
        if data.demo {
          Button("Next", action: nextSample).buttonStyle(.bordered).accessibilityLabel(
            "Next sample replay")
        }
        Button("Done", action: close).buttonStyle(.borderedProminent)
      }.controlSize(.large).padding(.horizontal, 16).padding(.vertical, 10).background(
        .regularMaterial)
      Page {
        if !saved {
          Text("Couldn’t save this report. Closing it will discard the results.").foregroundStyle(
            .red)
        }
        HStack {
          VStack(alignment: .leading, spacing: 6) {
            Text(item.name).font(.title2.bold())
            Text(
              item.assessed && !reps.isEmpty
                ? "\(Int(item.raw.num("value"))) reps at target" : item.reading
            ).font(
              .system(size: 32, weight: .bold, design: .rounded)
            ).lineLimit(2).minimumScaleFactor(0.7)
            Text(item.verdict).font(.subheadline.bold())
          }.frame(maxWidth: .infinity, alignment: .leading)
          if item.assessed {
            ZStack {
              Circle().stroke(.white.opacity(0.25), lineWidth: 7)
              Circle().trim(from: 0, to: revealed ? Double(score) / 100 : 0).stroke(
                ember, style: StrokeStyle(lineWidth: 7, lineCap: .round)
              ).rotationEffect(.degrees(-90))
              VStack {
                Text("\(score)").font(.title.bold())
                Text("Form").font(.caption)
              }
            }.frame(width: 82, height: 82)
          }
        }.foregroundStyle(.white).padding(20).background {
          Artwork("night.webp").overlay(midnight.opacity(0.64))
        }.clipShape(.rect(cornerRadius: 28))
          .onAppear { withAnimation(reduce ? nil : .easeOut(duration: 0.8)) { revealed = true } }
        if item.assessed {
          FormReplay(item: item).id(item.id)
          if !data.demo, !item.raw.str("source").isEmpty, item.raw["replay"] == nil {
            Label(
              "This synced report has no replay. Motion stays on the recording device.",
              systemImage: "iphone"
            )
            .font(.subheadline).panel()
          }
        }
        if item.comparable,
          let previous = data.reports.first(where: {
            $0.date < item.date && $0.exercise == item.exercise
              && $0.raw.str("unit") == item.raw.str("unit") && $0.comparable
          })
        {
          Text(
            "Previous comparable set  ·  \(previous.reading)  ·  Form \(Int(previous.report.num("formScore")))/100"
          ).panel()
        }
        if !r.rows("mismatched").isEmpty {
          VStack(alignment: .leading) {
            Text("\(r.rows("mismatched").count) movements excluded").bold()
            ForEach(
              Array(Set(r.rows("mismatched").map { $0.str("reason") })).sorted().prefix(3),
              id: \.self
            ) { Text($0) }
          }.panel()
        }
        VStack(alignment: .leading, spacing: 9) {
          Label("Capture quality", systemImage: "shield.lefthalf.filled").font(.headline)
          Text(
            data.demo
              ? "Synthetic motion · No camera used"
              : item.raw.flag("gesture")
                ? "Hand prompts completed" : "Live check skipped or expired")
          if item.raw.flag("gap") { Text("Tracking was interrupted.") }
          if item.assessed, let review = item.raw["review"] as? JSON {
            Text(item.disputed ? "Counts differ. Repeat before comparing." : "Rep counts agree")
              .bold()
            Text(
              (data.demo ? "First pass" : "Live")
                + "  ·  \(Int(reps.num("count"))) completed, \(Int(item.raw.num("value"))) at target"
            )
            Text(
              "Review  ·  \(Int(review.num("count"))) completed, \(Int(review.num("valid"))) at target"
            )
          }
          if !data.demo && !item.reliableView {
            Text("Camera angle unclear. Repeat from the indicated view.")
          }
          Text("Motion checks can miss replays and cannot verify identity.").font(.caption)
          ForEach(item.integrity.rows("flags").indices, id: \.self) { i in
            Text(item.integrity.rows("flags")[i].str("message"))
          }
          if let tracked = r["trackedPct"] as? Double, let fps = r["fps"] as? Double,
            let duration = r["durationSec"] as? Double
          {
            Text(String(format: "%.0f%% tracked  ·  %.1f fps  ·  %.1f s", tracked, fps, duration))
          }
          DisclosureGroup("Evidence · " + item.evidence.str("level")) {
            ForEach(item.evidence.rows("factors").indices, id: \.self) { i in
              let f = item.evidence.rows("factors")[i]
              Text(f.str("label") + " · " + f.str("value") + " " + f.str("advice")).frame(
                maxWidth: .infinity, alignment: .leading)
            }
          }
        }.font(.subheadline).panel()
        if item.assessed { Details(report: r) }
        if item.raw.str("source").isEmpty { WatchReadings(attempt: item) }
        if !data.demo {
          DisclosureGroup("Ask a coach") { CoachPanel(item: item) }.panel()
          Button("Ask AI · Coming soon") {}.disabled(true).buttonStyle(FitPrimary()).opacity(0.6)
          Button("Try again", action: retry).buttonStyle(FitPrimary())
        }
      }
    }
  }
}
struct Details: View {
  let report: JSON
  var body: some View {
    let reps = report.obj("reps")
    if !reps.isEmpty {
      VStack(alignment: .leading, spacing: 10) {
        Text("\(Int(reps.num("valid"))) valid of \(Int(reps.num("count"))) reps").bold()
        Text(
          String(
            format: "%d partial  ·  %d rejected  ·  %.1f s per rep", Int(reps.num("partial")),
            Int(reps.num("rejected")), reps.num("avgDurationSec"))
        ).font(.subheadline)
        ForEach(reps.rows("list").indices, id: \.self) { i in
          let rep = reps.rows("list")[i]
          let faults = rep["faults"] as? [String] ?? []
          Label(
            "Rep \(i+1)  ·  \(Int(rep.num("extreme").rounded()))°  ·  \(Int(rep.num("durationMs"))) ms",
            systemImage: rep.flag("valid") ? "checkmark.circle" : "exclamationmark.circle")
          if !faults.isEmpty { Text(faults.joined(separator: " · ")).font(.caption) }
        }
      }.panel()
    }
    if let hold = report["hold"] as? JSON {
      Text(
        "Best hold \(hold.num("bestSec").formatted()) s  ·  Total \(hold.num("totalSec").formatted()) s"
      ).panel()
    }
    ForEach(report.rows("events").indices, id: \.self) { i in
      let event = report.rows("events")[i]
      VStack(alignment: .leading) {
        Text("Attempt \(i+1)").bold()
        if event["jumpHeightCm"] is NSNumber {
          Text(
            "\(event.num("jumpHeightCm").formatted()) cm  ·  \(Int(event.num("flightMs"))) ms flight"
          )
        }
        if event["releaseAngle"] is NSNumber { Text("\(Int(event.num("releaseAngle")))° release") }
        Text((event["faults"] as? [String] ?? []).joined(separator: " · "))
      }.panel()
    }
    ForEach(report.rows("checks").indices, id: \.self) { i in
      let check = report.rows("checks")[i]
      VStack(alignment: .leading, spacing: 6) {
        Text(check.str("label")).bold()
        if check.num("samples") > 0 {
          ProgressView(value: min(1, max(0, check.num("pctGood") / 100))).tint(ember)
          Text("\(Int(check.num("pctGood")))% in range · \(Int(check.num("samples"))) samples")
          if check.num("pctGood") < 80 { Text(check.str("cue")) }
        } else {
          Text("Not enough samples")
        }
      }.panel()
    }
    ForEach(report.rows("insights").indices, id: \.self) { i in
      let entry = report.rows("insights")[i]
      VStack(alignment: .leading) {
        Text(entry.str("title")).bold()
        Text(entry.str("detail"))
      }.panel()
    }
  }
}
