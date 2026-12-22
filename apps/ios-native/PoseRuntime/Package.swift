// swift-tools-version: 6.2
// Vision-only subset of Google's MediaPipe Tasks 1.5.0 package.
import PackageDescription

let package = Package(
  name: "PoseRuntime", platforms: [.iOS(.v15)],
  products: [
    .library(
      name: "PoseRuntime",
      targets: [
        "MediaPipeTasksCommonBinary", "MediaPipeTasksRuntime", "MediaPipeTasksGpuRuntime",
        "MediaPipeTasksGraphRuntime", "MediaPipeTasksVision", "Privacy",
      ])
  ],
  targets: [
    .target(name: "Privacy", resources: [.copy("PrivacyInfo.xcprivacy")]),
    .binaryTarget(
      name: "MediaPipeTasksCommonBinary",
      url: "https://dl.google.com/cpdc/20261217-205727/MediaPipeTasksCommon-1.5.0.xcframework.zip",
      checksum: "e278678352d660429ffac8b5dd9d3bccb0cbef85cf14b279975a369f8bd264e5"
    ),
    .binaryTarget(
      name: "MediaPipeTasksRuntime",
      url: "https://dl.google.com/cpdc/20261217-205727/MediaPipeTasksRuntime-1.5.0.xcframework.zip",
      checksum: "760ee9162e2952036d58a47f4b0eef55d43024f5641658994ad3af8f3ce10ddf"
    ),
    .binaryTarget(
      name: "MediaPipeTasksGpuRuntime",
      url:
        "https://dl.google.com/cpdc/20261217-205727/MediaPipeTasksGpuRuntime-1.5.0.xcframework.zip",
      checksum: "4e6adb73d4906aca5d6a6ddb711699d594b4502f5bcffb260138294f9d68386e"
    ),
    .binaryTarget(
      name: "MediaPipeTasksGraphRuntime",
      url:
        "https://dl.google.com/cpdc/20261217-205727/MediaPipeTasksGraphRuntime-1.5.0.xcframework.zip",
      checksum: "3c33dd9ae200e61ec8d0a93e91ecf46fabc9fe5361e0b32b9f177d3fae15fb06"
    ),
    .binaryTarget(
      name: "MediaPipeTasksVision",
      url: "https://dl.google.com/cpdc/20261217-205727/MediaPipeTasksVision-1.5.0.xcframework.zip",
      checksum: "30b5324bacd2a6eeaf5c60ff48450810f6986e31f3ba1f007ee946cd1d8ed396"
    ),
  ])
