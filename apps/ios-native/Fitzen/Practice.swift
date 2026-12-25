import AVFoundation
import JavaScriptCore
import MediaPipeTasksCommon
import MediaPipeTasksVision
import SwiftUI

// Confine the context and camera pipeline to a single serial worker.
final class PracticeEngine {
  private let js: JSContext
  private let motion: JSValue
  init?() {
    guard let context = JSContext(),
      let url = Bundle.main.url(forResource: "motion", withExtension: "js"),
      let source = try? String(contentsOf: url, encoding: .utf8)
    else { return nil }
    context.evaluateScript(source)
    guard context.exception == nil, let module = context.objectForKeyedSubscript("Motion"),
      module.isObject
    else { return nil }
    js = context
    motion = module
  }
  func call(_ method: String, _ args: [Any]) -> String? {
    let result = motion.invokeMethod(method, withArguments: args)
    guard js.exception == nil else {
      js.exception = nil
      return nil
    }
    return result?.toString()
  }
  func object(_ method: String, _ args: [Any]) -> [String: Any]? {
    guard let raw = call(method, args) else { return nil }
    return try? JSONSerialization.jsonObject(with: Data(raw.utf8)) as? [String: Any]
  }
  #if DEBUG
    static func check(_ moves: [Movement]) {
      DispatchQueue.global().async {
        guard let engine = PracticeEngine() else { return }
        let count = moves.filter {
          ["front", "side"].contains(engine.call("start", [$0.id]) ?? "")
        }.count
        var matches = 0
        if let bytes = try? Data(contentsOf: URL.cachesDirectory.appending(path: "samples.json")),
          let samples = try? JSONSerialization.jsonObject(with: bytes) as? [[String: Any]]
        {
          for sample in samples {
            guard let frames = sample["frames"] as? [[NSNumber]], let id = sample["id"] as? String,
              let aspect = sample["aspect"] as? NSNumber
            else { continue }
            _ = engine.call("start", [id])
            for frame in frames {
              _ = engine.call("frame", [frame[0], aspect, Array(frame.dropFirst())])
            }
            guard let result = engine.object("finish", []),
              let report = result["report"] as? [String: Any]
            else { continue }
            let reps = report["reps"] as? [String: Any]
            let hold = report["hold"] as? [String: Any]
            let events = report["events"] as? [Any]
            let assessment = Assessment.capture(result, live: true, gap: false)
            if assessment.integrity.str("verdict") == sample.str("integrity"),
              id != "dumbbell-curl" || (assessment.disputed && !assessment.comparable),
              sample.str("name") != "bodyweight-squat"
                || !(result["replay"] as? [[Any]] ?? []).isEmpty,
              report["formScore"] as? Int == sample["score"] as? Int,
              report["assessmentStatus"] as? String == sample["status"] as? String,
              (reps?["count"] as? Int ?? 0) == sample["reps"] as? Int,
              (reps?["valid"] as? Int ?? 0) == sample["valid"] as? Int,
              (events?.count ?? 0) == sample["events"] as? Int,
              (hold?["bestSec"] as? Double ?? 0) == sample["seconds"] as? Double
            {
              matches += 1
              if sample.str("name") == "bodyweight-squat" {
                let demo = Assessment.capture(result, live: false, gap: false)
                try? JSONSerialization.data(withJSONObject: demo.raw).write(
                  to: URL.cachesDirectory.appending(path: "demo.json"))
              }
            }
          }
        }
        try?
          "Initialized \(count) exercises, matched \(matches) samples, \(Detector.verify()), protection \(verifyProtection())"
          .write(
            to: URL.cachesDirectory.appending(path: "checks.txt"), atomically: true, encoding: .utf8
          )
      }
    }
  #endif
}

enum Stage { case gesture, setup, active, finishing, failed }
struct Live {
  var stage = Stage.gesture
  var points: [CGPoint?] = []
  var cue = "Preparing camera…"
  var count = 0, valid = 0, seconds = 0
  var zones: [String: String] = [:]
  var fps = 0.0
  var progress = 0.0
  var aspect: CGFloat = 0.75
}
final class Tracker: NSObject, ObservableObject, AVCaptureVideoDataOutputSampleBufferDelegate,
  @unchecked Sendable
{
  let session = AVCaptureSession()
  private let worker = DispatchQueue(label: "fitzen.camera", qos: .userInitiated)
  private var detector: Detector?
  private var engine: PracticeEngine?
  private var move: Movement?
  private var front = true
  private var state = Live()
  private var challenge = Challenge()
  private var last: Int?, confirmed: Int?, tracked: Int?, ready: Int?, start: Int?
  private var gap = false
  private var frames = 0
  @Published var live = Live()
  @Published var view = ""
  @Published var result: Assessment?
  private func publish() {
    let snapshot = state
    DispatchQueue.main.async { self.live = snapshot }
  }
  private func fail(_ reason: String) {
    worker.async {
      self.state.stage = .failed
      self.state.cue = reason
      self.shutdown()
      self.publish()
    }
  }
  func prepare(_ exercise: Movement, front: Bool) async {
    guard
      AVCaptureDevice.default(
        .builtInWideAngleCamera, for: .video, position: front ? .front : .back) != nil
    else {
      fail("Camera practice needs a physical iPhone. Manual logging is available on this device.")
      return
    }
    guard await AVCaptureDevice.requestAccess(for: .video) else {
      fail("Allow Camera access in Settings to use assessments.")
      return
    }
    guard !Task.isCancelled else { return }
    worker.async {
      guard
        let device = AVCaptureDevice.default(
          .builtInWideAngleCamera, for: .video, position: front ? .front : .back),
        let input = try? AVCaptureDeviceInput(device: device), self.session.canAddInput(input),
        let detector = try? Detector(), let engine = PracticeEngine(),
        let angle = engine.call("start", [exercise.id])
      else {
        self.fail("Could not prepare practice.")
        return
      }
      self.detector = detector
      self.front = front
      self.move = exercise
      self.engine = engine
      self.session.sessionPreset = .vga640x480
      self.session.addInput(input)
      let output = AVCaptureVideoDataOutput()
      output.videoSettings = [kCVPixelBufferPixelFormatTypeKey as String: kCVPixelFormatType_32BGRA]
      output.alwaysDiscardsLateVideoFrames = true
      output.setSampleBufferDelegate(self, queue: self.worker)
      guard self.session.canAddOutput(output) else {
        self.fail("Camera unavailable")
        return
      }
      self.session.addOutput(output)
      guard let connection = output.connection(with: .video),
        connection.isVideoRotationAngleSupported(90)
      else {
        self.fail("Portrait capture unavailable")
        return
      }
      connection.videoRotationAngle = 90
      if connection.isVideoMirroringSupported {
        connection.automaticallyAdjustsVideoMirroring = false
        connection.isVideoMirrored = false
      }
      DispatchQueue.main.async { self.view = angle }
      self.session.startRunning()
    }
  }
  private func shutdown() {
    engine = nil
    detector = nil
    session.stopRunning()
  }
  func stop() { worker.async { self.shutdown() } }
  func skip() {
    worker.async {
      guard self.state.stage == .gesture else { return }
      self.state.stage = .setup
      self.state.cue = "Step into view"
      self.publish()
    }
  }
  func finish() { worker.async { self.complete() } }
  private func complete() {
    guard let engine, state.stage == .active else { return }
    state.stage = .finishing
    state.cue = "Reviewing your movement…"
    publish()
    shutdown()
    guard let summary = engine.object("finish", []) else {
      fail("Unable to analyse this set. Please retry.")
      return
    }
    let item = Assessment.capture(summary, live: confirmed != nil, gap: gap)
    DispatchQueue.main.async { self.result = item }
  }
  func captureOutput(
    _ output: AVCaptureOutput, didOutput sampleBuffer: CMSampleBuffer,
    from connection: AVCaptureConnection
  ) {
    guard let engine, let detector, let move,
      let buffer = CMSampleBufferGetImageBuffer(sampleBuffer)
    else { return }
    let time = CMSampleBufferGetPresentationTimeStamp(sampleBuffer).seconds
    guard time.isFinite else { return }
    let ms = Int(time * 1000)
    if let last {
      if ms <= last {
        gap = true
        return
      }
      state.fps = state.fps * 0.85 + 150 / Double(ms - last)
      if ms - last > 650 {
        ready = nil
        if confirmed != nil || start != nil { gap = true }
      }
    }
    last = ms
    let points: [Float]
    do { points = try detector.detect(MPImage(sampleBuffer: sampleBuffer), at: ms) } catch {
      fail("Body tracking stopped. Please retry.")
      return
    }
    state.aspect = CGFloat(CVPixelBufferGetWidth(buffer)) / CGFloat(CVPixelBufferGetHeight(buffer))
    state.points = stride(from: 0, to: min(132, points.count), by: 4).map { i in
      guard points[i + 3] > 0.5 else { return nil }
      return CGPoint(x: CGFloat(front ? 1 - points[i] : points[i]), y: CGFloat(points[i + 1]))
    }
    if state.stage == .gesture {
      if challenge.push(points, ms) {
        confirmed = ms
        tracked = ms
        state.stage = .setup
      }
      state.cue = challenge.prompt
      state.progress = Double(2 - challenge.targets.count) / 2
      publish()
      return
    }
    guard let live = engine.object("frame", [ms, Double(state.aspect), points]) else {
      fail("Assessment unavailable.")
      return
    }
    frames += 1
    if let tracked, ms - tracked > 650 { gap = true }
    if !points.isEmpty { tracked = ms }
    state.cue = live.str("cue")
    if let start {
      state.zones = live["zones"] as? [String: String] ?? [:]
      state.count = Int(live.num("count"))
      state.valid = Int(live.num("valid"))
      state.seconds = (ms - start) / 1000
      state.progress = Double(ms - start) / 120000
      if frames >= 3600 || ms - start >= 120000 {
        complete()
        return
      }
    } else {
      if live.flag("tracking") && live.flag("angle") {
        if ready == nil { ready = ms }
        let elapsed = ms - (ready ?? ms)
        state.progress = Double(elapsed) / 3000
        state.cue = "Get ready · \(max(1,3-elapsed/1000))"
        if elapsed >= 3000 {
          if let confirmed, ms - confirmed > 30000 { self.confirmed = nil }
          start = ms
          tracked = ms
          state.stage = .active
          state.cue = "Begin"
          state.progress = 0
        }
      } else {
        ready = nil
        state.progress = 0
      }
      if start != nil || frames >= 240 {
        guard engine.call("start", [move.id]) != nil else {
          fail("Could not start set.")
          return
        }
        frames = 0
      }
    }
    publish()
  }
}
final class VideoSurface: UIView {
  override class var layerClass: AnyClass { AVCaptureVideoPreviewLayer.self }
}
struct Video: UIViewRepresentable {
  let session: AVCaptureSession
  func makeUIView(context: Context) -> VideoSurface {
    let surface = VideoSurface()
    let preview = surface.layer as! AVCaptureVideoPreviewLayer
    preview.videoGravity = .resizeAspect
    preview.session = session
    return surface
  }
  func updateUIView(_ uiView: VideoSurface, context: Context) {}
}
struct Practice: View {
  let move: Movement
  let done: () -> Void
  @State private var front = true
  @State private var attempt = UUID()
  @State private var report: Assessment?
  @EnvironmentObject var data: Journal
  @Environment(\.dismiss) var dismiss
  @State private var saved = false
  var body: some View {
    if let report {
      ReportView(
        item: report, saved: saved, close: done,
        retry: {
          self.report = nil
          attempt = UUID()
        })
    } else {
      CameraView(move: move, front: $front, close: { dismiss() }) { item in
        saved = data.saveReport(item)
        report = item
      }.id(attempt.uuidString + String(front))
    }
  }
}
struct CameraView: View {
  let move: Movement
  @Binding var front: Bool
  let close: () -> Void
  let finished: (Assessment) -> Void
  @Environment(\.scenePhase) var phase
  @StateObject private var tracker = Tracker()
  var body: some View {
    let state = tracker.live
    ZStack {
      midnight.ignoresSafeArea()
      Video(session: tracker.session).overlay {
        Canvas { ctx, size in
          let pts = state.points.map {
            $0.map { CGPoint(x: $0.x * size.width, y: $0.y * size.height) }
          }
          drawPose(&ctx, pts, live: true, zones: state.zones)
        }
      }.aspectRatio(state.aspect, contentMode: .fit)
      VStack {
        HStack {
          Text(move.name).font(.headline)
          Spacer()
          if state.stage == .gesture || state.stage == .setup {
            Button {
              front.toggle()
            } label: {
              Label("Flip camera", systemImage: "camera.rotate").labelStyle(.iconOnly).frame(
                width: 44, height: 44)
            }
          }
          Button("Close", action: close)
        }.padding(12).lens(34, tint: midnight.opacity(0.85)).foregroundStyle(.white)
        Spacer()
        VStack(alignment: .leading, spacing: 10) {
          switch state.stage {
          case .gesture:
            Text("Live check  ·  \(min(2,1+Int(state.progress*2))) of 2").bold()
          case .setup: Text("\(tracker.view.capitalized) view  ·  Full body in frame").bold()
          case .active:
            HStack {
              Text("\(state.count) \(move.unit)").font(.largeTitle.bold()).contentTransition(
                .numericText()
              ).animation(.snappy, value: state.count)
              Spacer()
              Text("\(state.seconds)s · \(Int(state.fps)) fps").monospacedDigit()
            }
            if move.mode == "reps" { Text("\(state.valid) valid").bold() }
          case .finishing: ProgressView()
          case .failed: Text("Camera unavailable").bold()
          }
          Text(state.cue).font(.headline)
          if state.stage != .failed { ProgressView(value: min(1, state.progress)).tint(ember) }
          if state.stage == .gesture {
            Button("Skip and practise without comparison", action: tracker.skip).font(
              .subheadline.bold()
            ).padding(.vertical, 8)
          }
          if state.stage == .active { Button("Finish set", action: tracker.finish).buttonStyle(FitPrimary()) }
        }.panel()
      }.padding()
    }.task { await tracker.prepare(move, front: front) }
      .onDisappear { tracker.stop() }
      .onChange(of: tracker.result?.id) { _, _ in
        if let result = tracker.result { finished(result) }
      }
      .onChange(of: phase) { _, p in
        if p == .background {
          tracker.stop()
          close()
        }
      }
  }
}
