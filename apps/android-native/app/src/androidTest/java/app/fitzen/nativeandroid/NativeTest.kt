package app.fitzen.nativeandroid

import androidx.compose.ui.test.*
import androidx.compose.ui.test.junit4.createAndroidComposeRule
import org.junit.Rule
import org.junit.Test

class NativeTest {
    @get:Rule(order=0) val screen = object : org.junit.rules.ExternalResource() {
        override fun before() {
            androidx.test.uiautomator.UiDevice.getInstance(
                androidx.test.platform.app.InstrumentationRegistry.getInstrumentation()).wakeUp()
        }
    }
    @get:Rule(order=1) val ui = createAndroidComposeRule<MainActivity>()
    @org.junit.Before fun openApp() {
        if(ui.onAllNodesWithText("Skip").fetchSemanticsNodes().isNotEmpty()) ui.onNodeWithText("Skip").performClick()
    }
    @Test fun navigateAndValidate() {
        ui.onNodeWithText("Weekly activity").assertExists()
        ui.onNodeWithText("Train").performClick()
        ui.onNode(hasSetTextAction()).performTextInput("goblet")
        ui.onNodeWithText("Goblet Squat",ignoreCase=true).performClick()
        ui.onNodeWithText("Save set").assertIsNotEnabled()
        ui.onNode(hasSetTextAction() and hasText("Enter reps")).performTextInput("10")
        ui.onNodeWithText("Save set").assertIsEnabled()
        ui.activityRule.scenario.recreate()
        ui.onNodeWithText("Save set").assertIsEnabled()
    }
    @Test fun pages() {
        ui.onNodeWithText("Reports").performClick()
        ui.onNodeWithText("Camera assessments").assertIsDisplayed()
        ui.onNodeWithText("Health").performClick()
        ui.onNodeWithText("Sleep  +").assertExists()
        ui.onNodeWithText("Profile").performClick()
        ui.onNodeWithText("Display name").assertIsDisplayed()
    }
    @Test fun localHistorySurvivesReopening() {
        val context = object : android.content.ContextWrapper(ui.activity) {
            override fun getSharedPreferences(name:String, mode:Int) =
                baseContext.getSharedPreferences("native-test-only",mode)
        }
        try {
            context.getSharedPreferences("native-test-only",0).edit().clear().commit()
            val first = Journal(context)
            check(first.moves.size == 90)
            val set = Entry("Goblet Squat",10.0,"reps",123L,true,weightKg=22.5)
            check(set.syncTitle=="Goblet Squat · 22.5 kg")
            val sleep = Entry("Sleep",7.5,"hours",234L,false)
            first.log(set)
            first.log(sleep)
            first.rename("Sam")
            val reopened = Journal(context)
            check(reopened.entries.toList() == listOf(sleep,set))
            check(reopened.name == "Sam")
        } finally {
            ui.activity.deleteSharedPreferences("native-test-only")
        }
    }
}
