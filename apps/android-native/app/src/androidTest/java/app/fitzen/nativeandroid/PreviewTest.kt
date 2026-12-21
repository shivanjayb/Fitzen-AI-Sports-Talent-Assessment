package app.fitzen.nativeandroid

import androidx.activity.ComponentActivity
import androidx.compose.ui.test.*
import androidx.compose.ui.test.junit4.createAndroidComposeRule
import androidx.compose.ui.graphics.asAndroidBitmap
import androidx.test.platform.app.InstrumentationRegistry
import androidx.test.uiautomator.UiDevice
import android.graphics.Bitmap
import org.junit.Test
import org.junit.Rule
import org.json.JSONArray
import java.io.File
import java.util.zip.GZIPInputStream
import java.util.UUID

class PreviewTest {
    private val runner=InstrumentationRegistry.getInstrumentation()
    @get:Rule(order=0) val screen = object : org.junit.rules.ExternalResource() {
        override fun before() { UiDevice.getInstance(runner).wakeUp() }
    }
    @get:Rule(order=1) val ui=createAndroidComposeRule<ComponentActivity>()
    private fun render(name:String) {
        val original=ui.onRoot().captureToImage().asAndroidBitmap()
        val image=Bitmap.createScaledBitmap(original,430,430*original.height/original.width,true)
        File(ui.activity.cacheDir,"$name.png").outputStream().use {image.compress(Bitmap.CompressFormat.PNG,100,it)}
    }
    @Test fun overview() {
        val data=object:android.content.ContextWrapper(ui.activity) {
            override fun getSharedPreferences(name:String,mode:Int)=baseContext.getSharedPreferences("preview-empty",mode)
            override fun getNoBackupFilesDir()=File(cacheDir,"preview-blank")
        }
        val journal=Journal(data)
        ui.setContent {
            androidx.compose.runtime.CompositionLocalProvider(androidx.compose.ui.platform.LocalContext provides data) {
                Fitzen(journal)
            }
        }
        ui.waitForIdle()
        render("home")
        ui.onNodeWithText("Health").performClick()
        ui.waitForIdle()
        render("health")
        ui.onNodeWithContentDescription("Log water").performClick()
        ui.onNodeWithText("250 ml").performClick()
        ui.onNodeWithText("Save reading").assertIsEnabled()
    }
    @Test fun deck() {
        ui.setContent { ActivityDeck {} }
        ui.onNodeWithText("Start exercise").assertIsDisplayed()
        render("deck")
        ui.onNodeWithText("Squat").performTouchInput {swipeLeft()}
        ui.waitForIdle()
        ui.onNodeWithText("Control").assertIsDisplayed()
    }
    @Test fun report() {
        val sample=JSONArray(GZIPInputStream(runner.context.assets.open("replay.json.bin")).bufferedReader().use {it.readText()}).getJSONObject(0)
        val a=Motion(ui.activity,sample.getString("id")).use {m->
            m.start()
            val frames=sample.getJSONArray("frames")
            for(i in 0 until frames.length()) {
                val f=frames.getJSONArray(i)
                m.frame(f.getLong(0),16f/9,FloatArray(f.length()-1){f.getDouble(it+1).toFloat()})
            }
            Assessment(m.finish().put("id",UUID.randomUUID().toString()).put("captured",System.currentTimeMillis()))
        }
        ui.setContent { ResultPage(a,null,false,{},{}) }
        ui.onNodeWithText("Motion replay").assertIsDisplayed()
        render("summary")
        ui.onNodeWithContentDescription("Movement timeline").performTouchInput {swipeRight()}
        ui.onNodeWithContentDescription("Movement timeline").performTouchInput {swipeLeft()}
        ui.mainClock.autoAdvance=false
        ui.onNodeWithText("Play").performClick()
        ui.mainClock.advanceTimeBy(320)
        ui.onNodeWithText("Pause").assertExists()
        ui.onNodeWithText("Pause").performClick()
        ui.mainClock.advanceTimeBy(64)
        ui.mainClock.autoAdvance=true
        ui.onNodeWithText("Play").assertExists()
        ui.onNode(hasScrollAction()).performScrollToNode(hasText("Evidence quality"))
        ui.onNodeWithText("Evidence quality").assertIsDisplayed()
    }
}
