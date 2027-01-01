import AVFoundation
import CryptoKit
import Foundation
import MediaPipeTasksCommon
import MediaPipeTasksVision
import Security
import UIKit

final class Detector {
  let model: PoseLandmarker
  init() throws {
    guard let path = Bundle.main.path(forResource: "pose", ofType: "task") else {
      throw CocoaError(.fileNoSuchFile)
    }
    model = try PoseLandmarker(
      options: PoseLandmarkerOptions(
        baseOptions: BaseOptions(modelAssetPath: path), runningMode: .video))
  }
  func detect(_ image: MPImage, at ms: Int) throws -> [Float] {
    let r = try model.detect(videoFrame: image, timestampInMilliseconds: ms)
    guard let p = r.landmarks.first, p.count == 33, let world = r.worldLandmarks.first,
      world.count == 33
    else { return [] }
    var data = [Float]()
    data.reserveCapacity(264)
    for pt in p { data.append(contentsOf: [pt.x, pt.y, pt.z, pt.visibility ?? 0]) }
    for (i, pt) in world.enumerated() {
      data.append(contentsOf: [pt.x, pt.y, pt.z, p[i].visibility ?? 0])
    }
    return data.allSatisfy(\.isFinite) ? data : []
  }
  #if DEBUG
    static func verify() -> String {
      do {
        let detector = try Detector()
        guard
          let path = Bundle.main.path(
            forResource: "m_bodyweight_squat", ofType: "jpg", inDirectory: "drawable-nodpi"),
          let photo = CIImage(contentsOf: URL(fileURLWithPath: path))
        else { return "Missing sample" }
        var output: CVPixelBuffer?
        guard
          CVPixelBufferCreate(
            nil, Int(photo.extent.width), Int(photo.extent.height), kCVPixelFormatType_32BGRA,
            [kCVPixelBufferIOSurfacePropertiesKey as String: [:]] as CFDictionary, &output)
            == kCVReturnSuccess,
          let buffer = output
        else { return "No pixel buffer" }
        CIContext().render(photo, to: buffer)
        var format: CMVideoFormatDescription?
        guard
          CMVideoFormatDescriptionCreateForImageBuffer(
            allocator: nil, imageBuffer: buffer, formatDescriptionOut: &format) == noErr, let format
        else { return "Bad format" }
        var sample: CMSampleBuffer?
        var timing = CMSampleTimingInfo(
          duration: CMTime(value: 1, timescale: 30),
          presentationTimeStamp: CMTime(value: 1, timescale: 10), decodeTimeStamp: .invalid)
        guard
          CMSampleBufferCreateReadyWithImageBuffer(
            allocator: nil, imageBuffer: buffer, formatDescription: format, sampleTiming: &timing,
            sampleBufferOut: &sample) == noErr, let sample
        else { return "Missing frame" }
        let result = try detector.detect(MPImage(sampleBuffer: sample), at: 100)
        guard let engine = PracticeEngine(), engine.call("start", ["bodyweight-squat"]) != nil,
          engine.object("frame", [100, Double(photo.extent.width / photo.extent.height), result])?[
            "tracking"] is Bool
        else { return "Invalid pose input" }
        return "\(result.count/8) points"
      } catch { return "Detector failed \(error)" }
    }
  #endif
}

typealias JSON = [String: Any]
extension Dictionary where Key == String, Value == Any {
  func obj(_ key: String) -> JSON { self[key] as? JSON ?? [:] }
  func rows(_ key: String) -> [JSON] { self[key] as? [JSON] ?? [] }
  func str(_ key: String) -> String { self[key] as? String ?? "" }
  func num(_ key: String) -> Double { self[key] as? Double ?? 0 }
  func flag(_ key: String) -> Bool { self[key] as? Bool == true }
}
struct Assessment: Identifiable {
  let raw: JSON
  var id: String { raw.str("id") }
  var date: Date { Date(timeIntervalSince1970: raw.num("captured")) }
  var report: JSON { raw.obj("report") }
  var evidence: JSON { raw.obj("evidence") }
  var integrity: JSON { raw.obj("integrity") }
  var disputed: Bool { raw.obj("review")["agrees"] as? Bool == false }
  var assessed: Bool {
    guard raw.flag("assessed"), let value = raw["value"] as? Double,
      let formScore = report["formScore"] as? Double
    else { return false }
    return value.isFinite && value >= 0 && value < Double(Int.max)
      && (0...100).contains(formScore) && !raw.str("unit").isEmpty
  }
  var exercise: String { report.str("exerciseId") }
  var name: String { report.str("name") }
  var reading: String {
    assessed
      ? raw.num("value").formatted(.number.precision(.fractionLength(0...1))) + " "
        + raw.str("unit") : "—"
  }
  var reliableView: Bool {
    let view = raw.obj("view")
    return (view["offPct"] as? Double ?? 100) <= 10 && report.num("frames") > 0
      && view.num("frames") >= 0.75 * report.num("frames")
  }
  var comparable: Bool {
    let critical = ["tracking", "gap", "noise", "view", "frameRate", "plane", "match"]
    return assessed && raw.str("source") != "demo" && !disputed && raw.flag("gesture")
      && !raw.flag("gap")
      && integrity.str("verdict") == "ok"
      && reliableView
      && evidence.flag("comparable") && evidence.str("level") == "strong"
      && !evidence.rows("factors").contains {
        critical.contains($0.str("id")) && $0.str("status") != "good"
      }
  }
  var verdict: String {
    if raw.str("source") == "demo" { return "Sample assessment" }
    if disputed { return "Review needed" }
    if !assessed { return "Retest needed" }
    if raw.flag("gap") || integrity.str("verdict") != "ok" { return "Review needed" }
    if !raw.flag("gesture") { return "Practice only" }
    return comparable ? "Ready to compare" : "Limited evidence"
  }
  static func capture(_ result: JSON, live: Bool, gap: Bool, ended: Date = Date()) -> Self {
    var raw = result
    raw["id"] = UUID().uuidString
    raw["captured"] = ended.timeIntervalSince1970
    raw["gesture"] = live
    raw["gap"] = gap
    return Self(raw: raw)
  }
}
enum Vault {

  static func key() throws -> SymmetricKey {
    let query: [String: Any] = [
      kSecClass as String: kSecClassGenericPassword,
      kSecAttrService as String: "app.fitzen.nativeios", kSecAttrAccount as String: "reports.v1",
    ]
    var item: CFTypeRef?
    var read = query
    read[kSecReturnData as String] = true
    let status = SecItemCopyMatching(read as CFDictionary, &item)
    if status == errSecSuccess, let bytes = item as? Data { return SymmetricKey(data: bytes) }
    guard status == errSecItemNotFound else { throw CocoaError(.fileReadNoPermission) }
    let secret = SymmetricKey(size: .bits256)
    var write = query
    write[kSecValueData as String] = secret.withUnsafeBytes { Data($0) }
    write[kSecAttrAccessible as String] = kSecAttrAccessibleWhenUnlockedThisDeviceOnly
    guard SecItemAdd(write as CFDictionary, nil) == errSecSuccess else {
      throw CocoaError(.fileWriteNoPermission)
    }
    return secret
  }
  static func seal(_ item: Assessment, key: SymmetricKey) throws -> Data {
    let data = try JSONSerialization.data(withJSONObject: item.raw)
    return Data(HMAC<SHA256>.authenticationCode(for: data, using: key)) + data
  }
  static func open(_ bytes: Data, id: String, key: SymmetricKey) -> Assessment? {
    let body = bytes.dropFirst(32)
    guard bytes.count > 32,
      HMAC<SHA256>.isValidAuthenticationCode(bytes.prefix(32), authenticating: body, using: key),
      let json = try? JSONSerialization.jsonObject(with: body) as? JSON, json.str("id") == id
    else { return nil }
    return Assessment(raw: json)
  }
  static func save(_ item: Assessment, folder: URL) throws {
    try FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true)
    try seal(item, key: key()).write(
      to: folder.appending(path: item.id + ".fit"), options: [.atomic, .completeFileProtection])
  }
  static func load(folder: URL) throws -> ([Assessment], Int) {
    guard FileManager.default.fileExists(atPath: folder.path) else { return ([], 0) }
    let files = try FileManager.default.contentsOfDirectory(
      at: folder, includingPropertiesForKeys: nil
    ).filter { $0.pathExtension == "fit" }
    let secret = try key()
    let items = files.compactMap { url -> Assessment? in
      guard let data = try? Data(contentsOf: url) else { return nil }
      return open(data, id: url.deletingPathExtension().lastPathComponent, key: secret)
    }
    return (items.sorted { $0.date > $1.date }, files.count - items.count)
  }
}

struct Challenge {
  var targets = [Int.random(in: 1...3), Int.random(in: 1...3)]
  var neutral = false
  var since: Int?
  var last: Int?
  var prompt: String {
    guard neutral, let target = targets.first else {
      return "Lower both hands below your shoulders"
    }
    return ["", "Raise your left hand", "Raise your right hand", "Raise both hands"][target]
      + " above your head"
  }
  mutating func push(_ p: [Float], _ ms: Int) -> Bool {
    guard let target = targets.first else { return true }
    if let last, ms - last > 400 || ms <= last {
      since = nil
      neutral = false
    }
    last = ms
    guard p.count >= 132, [0, 11, 12, 15, 16].allSatisfy({ p[$0 * 4 + 3] > 0.55 }) else {
      since = nil
      neutral = false
      return false
    }
    let left = p[61]
    let right = p[65]
    let downL = left > p[45] + 0.025
    let downR = right > p[49] + 0.025
    let matches =
      neutral
      ? ((target == 2 ? downL : left < p[1]) && (target == 1 ? downR : right < p[1]))
      : downL && downR
    guard matches else {
      since = nil
      return false
    }
    if let since, ms - since >= 450 {
      if neutral { targets.removeFirst() }
      neutral.toggle()
      self.since = nil
    } else if since == nil {
      since = ms
    }
    return targets.isEmpty
  }
}

#if DEBUG
  func verifyProtection() -> Bool {
    var check = Challenge(targets: [1, 3])
    var pose = Array(repeating: Float(1), count: 264)
    pose[1] = 0.2
    pose[45] = 0.4
    pose[49] = 0.4
    var time = 0
    for (l, r) in [(0, 0), (0, 1), (1, 0), (0, 0), (1, 1)] {
      pose[61] = l == 1 ? 0.1 : 0.8
      pose[65] = r == 1 ? 0.1 : 0.8
      for _ in 0..<6 {
        time += 100
        if check.push(pose, time) && time < 3000 { return false }
      }
    }
    guard check.targets.isEmpty else { return false }
    var interrupted = Challenge(targets: [1], neutral: true)
    guard !interrupted.push([], 100), !interrupted.neutral else { return false }
    let test: JSON = [
      "assessed": true, "unit": "reps", "value": 1.0, "integrity": ["verdict": "ok"],
      "view": ["offPct": 0.0, "frames": 30.0],
      "report": ["frames": 30.0, "formScore": 80.0],
      "evidence": ["comparable": true, "level": "strong"],
    ]
    let item = Assessment.capture(test, live: true, gap: false)
    var demo = item.raw
    demo["source"] = "demo"
    var incomplete = item.raw
    incomplete.removeValue(forKey: "value")
    guard !Assessment(raw: demo).comparable, !Assessment(raw: incomplete).assessed, item.comparable,
      !Assessment.capture(test, live: false, gap: false).comparable,
      !Assessment.capture(test, live: true, gap: true).comparable
    else { return false }
    do {
      let secret = try Vault.key()
      var bytes = try Vault.seal(item, key: secret)
      guard Vault.open(bytes, id: item.id, key: try Vault.key())?.comparable == true,
        Vault.open(bytes, id: "other", key: secret) == nil
      else { return false }
      bytes[33] ^= 1
      return Vault.open(bytes, id: item.id, key: secret) == nil
    } catch { return false }
  }
#endif
