import AVFoundation
import Combine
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

enum Stage { case preparing, gesture, setup, active, finishing, failed }
struct Live {
  var stage = Stage.preparing
  var permissionDenied = false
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
  private var closed = false
  private var frames = 0
  @Published var live = Live()
  @Published var view = ""
  @Published var result: Assessment?
  private func publish() {
    let snapshot = state
    DispatchQueue.main.async { self.live = snapshot }
  }
  // Only the capture worker mutates state or touches the detector.
  private func fail(_ reason: String, denied: Bool = false) {
    guard !closed else { return }
    state = Live(stage: .failed, permissionDenied: denied, cue: reason)
    shutdown()
    publish()
  }
  func interrupted() {
    worker.async {
      self.fail(
        "Capture interrupted. This attempt was discarded. Restart when the camera is available.")
    }
  }
  func prepare(_ exercise: Movement, front: Bool) async {
    guard
      AVCaptureDevice.default(
        .builtInWideAngleCamera, for: .video, position: front ? .front : .back) != nil
    else {
      worker.async {
        self.fail("This camera is unavailable. Try another lens or log a set manually.")
      }
      return
    }
    guard await AVCaptureDevice.requestAccess(for: .video) else {
      worker.async {
        self.fail("Allow Camera access in Settings, then reopen the assessment.", denied: true)
      }
      return
    }
    guard !Task.isCancelled else { return }
    worker.async {
      guard !self.closed else { return }
      guard
        let device = AVCaptureDevice.default(
          .builtInWideAngleCamera, for: .video, position: front ? .front : .back),
        let input = try? AVCaptureDeviceInput(device: device), self.session.canAddInput(input),
        let detector = try? Detector(), let engine = PracticeEngine(),
        let angle = engine.call("start", [exercise.id]), ["front", "side"].contains(angle)
      else {
        self.fail("Could not prepare practice.")
        return
      }
      self.detector = detector
      self.front = front
      self.move = exercise
      self.engine = engine
      if self.session.canSetSessionPreset(.vga640x480) {
        self.session.sessionPreset = .vga640x480
      }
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
      guard self.session.isRunning, !self.session.isInterrupted else {
        self.fail("Couldn’t start the camera. Close other camera apps and retry.")
        return
      }
      self.state.stage = .gesture
      self.state.cue = self.challenge.prompt
      self.publish()
    }
  }
  private func shutdown() {
    closed = true
    engine = nil
    detector = nil
    if session.isRunning || session.isInterrupted { session.stopRunning() }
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
    guard let engine, let move, state.stage == .active else { return }
    guard session.isRunning, !session.isInterrupted, frames > 0 else {
      fail("No continuous capture. Start a new set.")
      return
    }
    let ended = Date()
    state.stage = .finishing
    state.cue = "Reviewing your movement…"
    publish()
    session.stopRunning()
    guard let summary = engine.object("finish", []),
      summary.obj("report").str("exerciseId") == move.id,
      summary.obj("report").num("frames") > 0
    else {
      fail("Unable to analyse this set. Please retry.")
      return
    }
    shutdown()
    let item = Assessment.capture(summary, live: confirmed != nil, gap: gap, ended: ended)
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
      let instantaneous = 1000 / Double(ms - last)
      state.fps = state.fps == 0 ? instantaneous : state.fps * 0.85 + instantaneous * 0.15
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
        state.cue = "Live check complete. Step into view."
        state.progress = 0
      } else {
        state.cue = challenge.prompt
        state.progress = Double(2 - challenge.targets.count) / 2
      }
      publish()
      return
    }
    guard let live = engine.object("frame", [ms, Double(state.aspect), points]) else {
      fail("Assessment unavailable.")
      return
    }
    frames += 1
    if let tracked, ms - tracked > 650 { gap = true }
    // A stance change can temporarily hide the exercise-specific joints during setup.
    // Keep continuity while a body is visible, then require full tracking in the set.
    if start == nil ? !points.isEmpty : live.flag("tracking") { tracked = ms }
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
      CameraView(move: move, front: $front, close: { dismiss() }, retry: { attempt = UUID() }) {
        item in
        saved = data.saveReport(item)
        report = item
      }.id(attempt.uuidString + String(front))
    }
  }
}
struct CameraView: View {
  let move: Movement
  @Binding var front: Bool
  let close, retry: () -> Void
  let finished: (Assessment) -> Void
  @Environment(\.scenePhase) var phase
  @Environment(\.accessibilityReduceMotion) private var reduced
  @Environment(\.openURL) private var openURL
  @StateObject private var tracker = Tracker()
  @State private var abandoned = false

  private func cancelAttempt() {
    abandoned = true
    tracker.stop()
    close()
  }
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
          Button("Close", action: cancelAttempt).frame(minHeight: 44).disabled(
            state.stage == .finishing)
        }.padding(12).lens(34, tint: midnight.opacity(0.85)).foregroundStyle(.white)
        Spacer()
        VStack(alignment: .leading, spacing: 10) {
          switch state.stage {
          case .preparing: ProgressView().tint(.white)
          case .gesture:
            Text("Live check  ·  \(min(2,1+Int(state.progress*2))) of 2").bold()
          case .setup: Text("\(tracker.view.capitalized) view  ·  Full body in frame").bold()
          case .active:
            HStack {
              Text("\(state.count) \(move.unit)").font(.largeTitle.bold()).contentTransition(
                .numericText()
              ).animation(reduced ? nil : .snappy, value: state.count)
              Spacer()
              Text("\(state.seconds)s · \(Int(state.fps)) fps").monospacedDigit()
            }
            if move.mode == "reps" { Text("\(state.valid) valid").bold() }
          case .finishing: ProgressView().tint(.white)
          case .failed: Label("Capture stopped", systemImage: "camera.fill").bold()
          }
          Text(state.cue).font(.headline)
          if state.stage == .failed {
            if state.permissionDenied,
              let settings = URL(string: UIApplication.openSettingsURLString)
            {
              Button("Open Settings") { openURL(settings) }.buttonStyle(FitButton())
            } else {
              HStack {
                Button("Retry", action: retry).buttonStyle(FitButton())
                Button("Switch lens") { front.toggle() }.buttonStyle(FitButton())
              }
            }
          } else if state.stage != .preparing && state.stage != .finishing {
            ProgressView(value: min(1, state.progress)).tint(ember)
          }
          if state.stage == .gesture {
            Button("Skip and practise without comparison", action: tracker.skip).font(
              .subheadline.bold()
            ).padding(.vertical, 8)
          }
          if state.stage == .active {
            Button("Finish set", action: tracker.finish).buttonStyle(FitPrimary())
          }
        }.padding(18).frame(maxWidth: .infinity, alignment: .leading)
          .foregroundStyle(.white).background(midnight.opacity(0.93), in: .rect(cornerRadius: 28))
      }.padding()
    }.task { await tracker.prepare(move, front: front) }
      .onDisappear {
        abandoned = true
        tracker.stop()
      }
      .onReceive(
        NotificationCenter.default.publisher(
          for: AVCaptureSession.wasInterruptedNotification, object: tracker.session
        )
        .receive(on: DispatchQueue.main)
      ) { _ in tracker.interrupted() }
      .onReceive(
        NotificationCenter.default.publisher(
          for: AVCaptureSession.runtimeErrorNotification, object: tracker.session
        )
        .receive(on: DispatchQueue.main)
      ) { _ in tracker.interrupted() }
      .onChange(of: tracker.result?.id) { _, _ in
        if !abandoned, phase != .background, let result = tracker.result { finished(result) }
      }
      .onChange(of: phase) { _, p in
        if p == .background { cancelAttempt() }
      }
  }
}
