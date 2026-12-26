package app.fitzen.nativeandroid

import android.content.Context
import android.content.ContextWrapper
import androidx.compose.ui.test.*
import androidx.compose.ui.test.junit4.createAndroidComposeRule
import org.junit.Rule
import org.junit.Test

class AppearanceTest {
    @get:Rule val ui = createAndroidComposeRule<MainActivity>()

    @org.junit.Before fun openApp() {
        if(ui.onAllNodesWithText("Skip").fetchSemanticsNodes().isNotEmpty()) ui.onNodeWithText("Skip").performClick()
    }
    @Test fun defaultsAndLevels() {
        val prefs=ui.activity.getSharedPreferences("appearance-test",0)
        val context=object:ContextWrapper(ui.activity) {
            override fun getSharedPreferences(name:String,mode:Int)=prefs
        }
        prefs.edit().clear().commit()
        val settings=Appearance(context)
        check(!settings.enabled && settings.level==Transparency.LOW)
        for(level in Transparency.entries) {
            settings.toggle(true)
            settings.choose(level)
            check(Appearance(context).run { enabled && this.level==level })
            settings.toggle(false)
            check(Appearance(context).run { !enabled && this.level==level })
        }
    }

    @Test fun changeFromProfile() {
        val original=Appearance(ui.activity)
        try {
            ui.onNodeWithContentDescription("Open profile settings").performClick()
            val toggle=ui.onNodeWithText("Liquid Glass")
            if(original.enabled) toggle.performClick()
            toggle.assertIsOff().performClick()
            for(option in Transparency.entries) {
                ui.onNodeWithText(option.title).performClick().assertIsSelected()
            }
            ui.activityRule.scenario.recreate()
            ui.onNodeWithText("Clear").assertIsSelected()
            toggle.performClick().assertIsOff()
            ui.onNodeWithText("Transparency").assertDoesNotExist()
        } finally {
            ui.runOnUiThread {
                original.choose(original.level)
                original.toggle(original.enabled)
            }
        }
    }
}
