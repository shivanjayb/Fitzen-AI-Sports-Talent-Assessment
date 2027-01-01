import XCTest

@MainActor
final class Flows: XCTestCase {
  private let app = XCUIApplication()

  private func start(_ flags: [String]) {
    continueAfterFailure = false
    addTeardownBlock { [self] in
      await MainActor.run {
        let shot = XCTAttachment(screenshot: app.screenshot())
        shot.lifetime = .deleteOnSuccess
        self.add(shot)
      }
    }
    app.launchArguments = flags + ["-testLoginResponse"]
    app.launch()
  }

  private func tap(_ target: XCUIElement, file: StaticString = #filePath, line: UInt = #line) {
    for _ in 0..<4 {
      if (target.exists || target.waitForExistence(timeout: 1)) && target.isHittable {
        if target.frame.midY < app.frame.maxY - 10 { break }
      }
      app.swipeUp()
    }
    XCTAssertTrue(target.isHittable, "Can't reach \(target)", file: file, line: line)
    target.tap()
  }

  func testWelcomeAndLogin() {
    start(["-previewWelcome"])
    tap(app.buttons["Next introduction"])
    tap(app.buttons["Sign in"])
    XCTAssertTrue(app.buttons["Continue with Google"].waitForExistence(timeout: 5))
    XCTAssertFalse(app.staticTexts["Demo · Sample data"].exists)
    tap(app.buttons["Use email"])
    XCTAssertTrue(app.secureTextFields.firstMatch.waitForExistence(timeout: 4))
    tap(app.buttons["Close"])
    tap(app.buttons["Explore Demo"])
    XCTAssertTrue(app.staticTexts["Hello, Avery"].waitForExistence(timeout: 6))
    tap(app.buttons["Sign in"])
    XCTAssertTrue(app.buttons["Continue with Google"].waitForExistence(timeout: 4))
    tap(app.buttons["Close"])
    tap(app.buttons["Exit demo"])
    XCTAssertTrue(app.buttons["Get started"].waitForExistence(timeout: 5))
  }

  #if targetEnvironment(simulator)
    func testAccountReplacesDemo() {
      start(["-tour"])
      XCTAssertTrue(app.staticTexts["Hello, Avery"].waitForExistence(timeout: 8))
      tap(app.buttons["Sign in"])
      tap(app.buttons["Continue with Google"])
      XCTAssertTrue(app.staticTexts["Hello, Sam"].waitForExistence(timeout: 8))
      XCTAssertFalse(app.buttons["Exit demo"].exists)
      XCTAssertFalse(app.staticTexts["Hello, Avery"].exists)
      tap(app.tabBars.buttons["Reports"])
      XCTAssertTrue(app.staticTexts["Other devices · manual log"].waitForExistence(timeout: 4))
      XCTAssertFalse(app.staticTexts["Sample replays"].exists)
      tap(app.tabBars.buttons["Train"])
      tap(app.textFields["movementSearch"])
      app.textFields["movementSearch"].typeText("Goblet")
      tap(app.buttons["exercise-goblet-squat"])
      tap(app.buttons["Start camera assessment"])
      XCTAssertTrue(app.buttons["Retry"].waitForExistence(timeout: 6))
      tap(app.buttons["Switch lens"])
      tap(app.buttons["Close"])
      XCTAssertTrue(app.buttons["Start camera assessment"].waitForExistence(timeout: 5))
    }
  #endif

  func testReplayAndReports() {
    start(["-tour"])
    tap(app.buttons.containing(NSPredicate(format: "label CONTAINS 'Motion replay'")).firstMatch)
    XCTAssertTrue(app.staticTexts["Sample replay"].waitForExistence(timeout: 4))
    tap(app.buttons["Rep 1, valid"])
    tap(app.buttons["Play"])
    tap(app.buttons["Pause"])
    for name in ["Push-up", "Plank", "Countermovement Jump"] {
      tap(app.buttons["Next sample replay"])
      XCTAssertTrue(app.staticTexts[name].waitForExistence(timeout: 3), "Missing sample " + name)
    }
    tap(app.buttons["Done"])
    XCTAssertTrue(app.staticTexts["Sample replay"].waitForNonExistence(timeout: 4))
    tap(app.tabBars.buttons["Reports"])
    XCTAssertTrue(app.staticTexts["Sample replays"].waitForExistence(timeout: 5))
    tap(app.tabBars.buttons["Profile"])
    XCTAssertTrue(app.staticTexts["Avery’s sample week"].waitForExistence(timeout: 4))
  }

  func testLogSet() {
    start(["-tour", "-previewTab", "1"])
    tap(app.textFields["movementSearch"])
    app.textFields["movementSearch"].typeText("Goblet")
    tap(app.buttons["exercise-goblet-squat"])
    XCTAssertFalse(app.buttons["Start camera assessment"].exists)
    app.swipeUp()
    tap(app.textFields["setQuantity"])
    app.textFields["setQuantity"].typeText("8")
    if app.buttons["Add weight"].exists {
      tap(app.buttons["Add weight"])
    } else {
      tap(app.textFields["setWeight"])
    }
    app.textFields["setWeight"].typeText("15")
    XCTAssertTrue(app.staticTexts["Total load · 120 kg"].waitForExistence(timeout: 4))
    if app.buttons["Finish entering set"].exists { tap(app.buttons["Finish entering set"]) }
    tap(app.buttons["Save set"])
    tap(app.buttons["exercise-goblet-squat"])
    tap(app.buttons["Repeat 8 reps · 15 kg"])
    XCTAssertTrue(app.staticTexts["Total load · 120 kg"].waitForExistence(timeout: 4))
    XCTAssertEqual(app.textFields["setWeight"].value as? String, "15")
  }

  func testMeal() {
    start(["-tour", "-previewTab", "3"])
    tap(app.buttons["Add meal"])
    tap(app.buttons["Roti"])
    tap(app.segmentedControls.buttons["2×"])
    tap(app.buttons["Save meal"])
    tap(app.segmentedControls.buttons["Journal"])
    XCTAssertTrue(app.staticTexts["Roti"].waitForExistence(timeout: 5))
  }

  func testEditingFoodClearsPreviousEstimate() {
    start(["-tour", "-previewTab", "3"])
    tap(app.buttons["Add meal"])
    tap(app.buttons["Roti"])
    tap(app.buttons["Edit estimated values"])
    XCTAssertTrue(app.buttons["Save meal"].isEnabled)
    tap(app.segmentedControls.buttons["Food search"])
    let name = app.textFields.firstMatch
    tap(name)
    name.typeText(" and dal")
    tap(app.segmentedControls.buttons["Manual"])
    XCTAssertTrue(app.textFields["Calories (kcal)"].waitForExistence(timeout: 3))
    XCTAssertFalse(app.buttons["Save meal"].isEnabled)
  }

  func testWater() {
    start(["-tour", "-previewTab", "3"])
    tap(app.buttons["logWater"])
    tap(app.buttons["250 ml"])
    tap(app.buttons["Save reading"])
    XCTAssertTrue(app.buttons["logWater"].waitForExistence(timeout: 4))
    XCTAssertTrue(app.buttons["logWater"].label.contains("1.75 L"))
  }

  func testHealth() {
    start(["-tour", "-previewTab", "3"])
    tap(app.buttons["How it works +"])
    tap(app.segmentedControls.buttons["Journal"])
    XCTAssertTrue(app.staticTexts["Nutrition today"].waitForExistence(timeout: 4))
    tap(app.segmentedControls.buttons["History"])
    XCTAssertTrue(app.staticTexts["Reading history"].waitForExistence(timeout: 4))
  }
}
