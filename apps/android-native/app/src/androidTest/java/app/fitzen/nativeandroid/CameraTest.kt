package app.fitzen.nativeandroid

import android.Manifest
import androidx.compose.ui.test.*
import androidx.compose.ui.test.junit4.createAndroidComposeRule
import androidx.test.rule.GrantPermissionRule
import androidx.test.platform.app.InstrumentationRegistry
import androidx.test.uiautomator.UiDevice
import org.junit.Rule
import org.junit.Test

class CameraTest {
    @get:Rule(order=0) val screen = object : org.junit.rules.ExternalResource() {
        override fun before() {
            UiDevice.getInstance(InstrumentationRegistry.getInstrumentation()).wakeUp()
        }
    }
    @get:Rule(order=1) val permission:GrantPermissionRule=GrantPermissionRule.grant(Manifest.permission.CAMERA)
    @get:Rule(order=2) val ui=createAndroidComposeRule<MainActivity>()
    @org.junit.Before fun openApp() {
        if(ui.onAllNodesWithText("Skip").fetchSemanticsNodes().isNotEmpty()) ui.onNodeWithText("Skip").performClick()
    }
    @Test fun liveFramesAndPractice() {
        ui.onNodeWithText("Start exercise").performClick()
        ui.onNodeWithText("Start camera assessment").performScrollTo().performClick()
        ui.waitUntil(25000) { ui.onAllNodesWithText("Skip check for practice").fetchSemanticsNodes().isNotEmpty() }
        ui.onNodeWithText("Skip check for practice").performClick()
        ui.waitUntil(15000) { ui.onAllNodesWithText("Setup",substring=true).fetchSemanticsNodes().isNotEmpty() }
        ui.onNodeWithContentDescription("Discard attempt").performClick()
        ui.onNodeWithText("Start camera assessment").assertExists()
    }
}
