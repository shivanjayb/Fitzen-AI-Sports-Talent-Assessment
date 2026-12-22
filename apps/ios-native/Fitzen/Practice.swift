import AVFoundation
import JavaScriptCore
import SwiftUI
import Vision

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
            if report["formScore"] as? Int == sample["score"] as? Int,
              report["assessmentStatus"] as? String == sample["status"] as? String,
              (reps?["count"] as? Int ?? 0) == sample["reps"] as? Int,
              (reps?["valid"] as? Int ?? 0) == sample["valid"] as? Int,
              (events?.count ?? 0) == sample["events"] as? Int,
              (hold?["bestSec"] as? Double ?? 0) == sample["seconds"] as? Double
            {
              matches += 1
            }
          }
        }
        try? "Initialized \(count) exercises, matched \(matches) samples".write(
          to: URL.cachesDirectory.appending(path: "checks.txt"), atomically: true, encoding: .utf8)
      }
    }
  #endif
}

final class Tracker: NSObject, ObservableObject, AVCaptureVideoDataOutputSampleBufferDelegate {
  let session = AVCaptureSession()
  private let worker = DispatchQueue(label: "fitzen.camera", qos: .userInitiated)
  private let request = VNDetectHumanBodyPoseRequest()
  private var engine: PracticeEngine?
  private var startTime: Double?
  private var recording = false
  private var frames = 0
  @Published var cue = "Preparing the camera…"
  @Published var count = 0
  @Published var valid = 0
  @Published var tracking = false
  @Published var active = false
  @Published var result: Record?
  @Published var points: [CGPoint?] = []
  @Published var aspect: CGFloat = 0.75
  @Published var view = "side"
  @Published var failed = false
  private var move: Movement?
  private let pairs: [(Int, VNHumanBodyPoseObservation.JointName)] = [
    (0, .nose), (2, .leftEye), (5, .rightEye), (7, .leftEar), (8, .rightEar),
    (11, .leftShoulder), (12, .rightShoulder), (13, .leftElbow), (14, .rightElbow),
    (15, .leftWrist), (16, .rightWrist), (23, .leftHip), (24, .rightHip),
    (25, .leftKnee), (26, .rightKnee), (27, .leftAnkle), (28, .rightAnkle),
  ]
  func fail(_ text: String) {
    DispatchQueue.main.async {
      self.failed = true
      self.cue = text
      self.tracking = false
      self.active = false
    }
    stop()
  }
  func prepare(_ exercise: Movement) async {
    guard AVCaptureDevice.default(.builtInWideAngleCamera, for: .video, position: .front) != nil
    else {
      fail("Camera practice needs a physical iPhone. Manual logging is available on this device.")
      return
    }
    guard await AVCaptureDevice.requestAccess(for: .video) else {
      fail("Allow Camera access in Settings to use practice mode.")
      return
    }
    guard !Task.isCancelled else { return }
    worker.async {
      guard
        let device = AVCaptureDevice.default(
          .builtInWideAngleCamera, for: .video, position: .front),
        let input = try? AVCaptureDeviceInput(device: device), self.session.canAddInput(input),
        let engine = PracticeEngine(), let angle = engine.call("start", [exercise.id])
      else {
        self.fail("Could not prepare practice.")
        return
      }
      self.move = exercise
      self.engine = engine
      self.session.sessionPreset = .vga640x480
      self.session.addInput(input)
      let output = AVCaptureVideoDataOutput()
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
  func begin() {
    worker.async {
      guard let move = self.move, !self.recording else { return }
      _ = self.engine?.call("start", [move.id])
      self.recording = true
      DispatchQueue.main.async { self.active = true }
    }
  }
  func stop() {
    worker.async {
      self.engine = nil
      self.session.stopRunning()
    }
  }
  func finish() { worker.async { self.complete() } }
  private func complete() {
    guard recording, let engine, let move else { return }
    recording = false
    self.engine = nil
    session.stopRunning()
    guard let summary = engine.object("finish", []), summary["assessed"] as? Bool == true,
      let value = summary["value"] as? Double, let unit = summary["unit"] as? String,
      let report = summary["report"] as? [String: Any]
    else {
      fail("Insufficient tracking. Try again with your full body in view.")
      return
    }
    let integrity = (summary["integrity"] as? [String: Any])?["verdict"] as? String
    let disputed = (summary["review"] as? [String: Any])?["agrees"] as? Bool == false
    let note =
      (disputed || integrity != "ok" ? "Review needed. " : "")
      + "Estimated form \(report["formScore"] as? Int ?? 0)/100 · Unverified 2D practice"
    DispatchQueue.main.async {
      self.result = Record(
        title: move.name, amount: value, unit: unit, source: "Camera practice", note: note)
    }
  }
  func captureOutput(
    _ output: AVCaptureOutput, didOutput sampleBuffer: CMSampleBuffer,
    from connection: AVCaptureConnection
  ) {
    guard let engine, let image = CMSampleBufferGetImageBuffer(sampleBuffer) else { return }
    let t = CMSampleBufferGetPresentationTimeStamp(sampleBuffer).seconds
    guard t.isFinite else { return }
    let ratio = Double(CVPixelBufferGetWidth(image)) / Double(CVPixelBufferGetHeight(image))
    do {
      try VNImageRequestHandler(cvPixelBuffer: image, orientation: .up).perform([request])
    } catch {
      fail("Pose tracking unavailable.")
      return
    }
    let pose = try? request.results?.first?.recognizedPoints(.all)
    var p = Array(repeating: 0.0, count: 132)
    var overlay = [CGPoint?](repeating: nil, count: 33)
    for (i, joint) in pairs {
      guard let joint = pose?[joint], joint.confidence > 0 else { continue }
      p[i * 4] = joint.location.x
      p[i * 4 + 1] = 1 - joint.location.y
      p[i * 4 + 3] = Double(joint.confidence)
      if joint.confidence > 0.5 {
        overlay[i] = CGPoint(x: 1 - joint.location.x, y: 1 - joint.location.y)
      }
    }
    guard let live = engine.object("frame", [Int(t * 1000), ratio, pose == nil ? [] : p]) else {
      fail("Could not score these frames.")
      return
    }
    frames += 1
    if recording {
      if startTime == nil {
        startTime = t
        frames = 1
      }
      if t - (startTime ?? t) >= 120 || frames >= 3600 {
        complete()
        return
      }
    } else if frames >= 240, let move {
      _ = engine.call("start", [move.id])
      frames = 0
    }
    let running = recording
    DispatchQueue.main.async {
      self.aspect = ratio
      self.points = overlay
      self.tracking = live["tracking"] as? Bool ?? false
      self.cue = live["cue"] as? String ?? "Step into view"
      self.count = running ? live["count"] as? Int ?? 0 : 0
      self.valid = running ? live["valid"] as? Int ?? 0 : 0
    }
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
  @StateObject private var tracker = Tracker()
  @EnvironmentObject var data: Journal
  @Environment(\.dismiss) var dismiss
  @Environment(\.scenePhase) var phase
  var body: some View {
    ZStack {
      midnight.ignoresSafeArea()
      Video(session: tracker.session).overlay {
        Canvas { context, size in
          for (a, b) in [
            (11, 12), (11, 13), (13, 15), (12, 14), (14, 16), (11, 23), (12, 24), (23, 24),
            (23, 25), (25, 27), (24, 26), (26, 28),
          ] {
            guard tracker.points.count > b, let x = tracker.points[a], let y = tracker.points[b]
            else { continue }
            var path = Path()
            path.move(to: CGPoint(x: x.x * size.width, y: x.y * size.height))
            path.addLine(to: CGPoint(x: y.x * size.width, y: y.y * size.height))
            context.stroke(path, with: .color(.mint), lineWidth: 3)
          }
        }
      }.aspectRatio(tracker.aspect, contentMode: .fit)
      VStack {
        HStack {
          Text(move.name).font(.headline)
          Spacer()
          Button("Close") { dismiss() }
        }
        Spacer()
        VStack(alignment: .leading, spacing: 12) {
          if let result = tracker.result {
            Text(result.reading).font(.largeTitle.bold())
            Text(result.note)
            Button("Save practice") { if data.save(result) { done() } }.primaryAction()
          } else {
            if tracker.active {
              Text("\(tracker.count) \(move.unit)").font(.largeTitle.bold()).contentTransition(
                .numericText())
              if move.mode == "reps" { Text("\(tracker.valid) valid") }
            }
            Text("Practice only · \(tracker.view.capitalized) view").bold()
            Text(tracker.cue)
            if !tracker.failed {
              Button(tracker.active ? "Finish set" : "Start set") {
                if tracker.active { tracker.finish() } else { tracker.begin() }
              }
              .primaryAction().disabled(!tracker.active && !tracker.tracking).opacity(
                tracker.active || tracker.tracking ? 1 : 0.45)
            }
          }
        }.panel().foregroundStyle(midnight)
      }.padding().foregroundStyle(.white)
    }.task { await tracker.prepare(move) }.onDisappear { tracker.stop() }
      .onChange(of: phase) { _, p in
        if p == .background {
          tracker.stop()
          dismiss()
        }
      }
  }
}
