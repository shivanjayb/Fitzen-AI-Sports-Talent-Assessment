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
                val scope=androidx.compose.runtime.rememberCoroutineScope();Fitzen(journal,androidx.compose.runtime.remember{Account(data,scope)},resumeVersion=0)
            }
        }
        ui.waitForIdle()
        render("home")
        ui.onNodeWithText("Health").performClick()
        ui.waitForIdle()
        render("health")
        ui.onNodeWithContentDescription("Log water").performClick()
        ui.onNodeWithContentDescription("Water serving in millilitres").performTouchInput {swipeRight()}
        ui.onNodeWithText("Save reading").assertIsEnabled()
        ui.onNodeWithText("250 ml").performClick()
        ui.onNodeWithText("Save reading").assertIsEnabled()
    }
    @Test fun glassNavigationAndTimeline() {
        val data=object:android.content.ContextWrapper(ui.activity) {
            override fun getSharedPreferences(name:String,mode:Int)=baseContext.getSharedPreferences("preview-day",mode)
            override fun getNoBackupFilesDir()=File(cacheDir,"preview-day")
        }
        data.getSharedPreferences("preview-day",0).edit().clear().commit()
        val j=Journal(data)
        fun hour(h:Int)=java.util.Calendar.getInstance().apply {
            set(java.util.Calendar.HOUR_OF_DAY,h)
            set(java.util.Calendar.MINUTE,15)
        }.timeInMillis
        for(i in 7 downTo 1) j.log(Entry("HRV",(52+i%4).toDouble(),"ms",day(-i),false))
        j.log(Entry("Sleep",7.5,"hours",hour(6),false))
        j.log(Entry("HRV",56.0,"ms",hour(7),false))
        j.log(Entry("Resting pulse",59.0,"bpm",hour(8),false))
        j.log(Entry("Oats and fruit",375.0,"kcal",hour(9),false,13.0))
        j.log(Entry("Water",350.0,"ml",hour(13),false))
        j.log(Entry("Bodyweight Squat",8.0,"reps",hour(18),true))
        ui.setContent {
            androidx.compose.runtime.CompositionLocalProvider(androidx.compose.ui.platform.LocalContext provides data) {
                val scope=androidx.compose.runtime.rememberCoroutineScope();Fitzen(j,androidx.compose.runtime.remember{Account(data,scope)},resumeVersion=0)
            }
        }
        if(InstrumentationRegistry.getArguments().getString("motionPreview")=="1") recordPreview()
        ui.onNodeWithContentDescription("Show Squat setup").performClick()
        ui.onNodeWithText("Feet about shoulder width, toes slightly out.").assertIsDisplayed()
        render("setup")
        ui.onNodeWithContentDescription("Close setup").performClick()
        ui.onNodeWithContentDescription("Navigation").performTouchInput {
            swipe(androidx.compose.ui.geometry.Offset(width*.1f,centerY),androidx.compose.ui.geometry.Offset(width*.7f,centerY))
        }
        ui.onNodeWithText("Recovery estimate").assertIsDisplayed()
        ui.onNodeWithContentDescription("Earlier entry").performClick()
        ui.onNodeWithContentDescription("Earlier entry").performClick()
        ui.onNodeWithText("375 kcal  ·  13.0 g protein").assertIsDisplayed()
        render("day")
        ui.onNodeWithContentDescription("Today's timeline").performTouchInput {swipeLeft()}
        ui.onNodeWithText("1 / 6").assertIsDisplayed()
        ui.onNodeWithText("How it works  +").performClick()
        ui.onNodeWithText("The last 30 days",substring=true).assertIsDisplayed()
        ui.onNodeWithText("Points").assertIsDisplayed()
        render("breakdown")
        ui.onNodeWithContentDescription("Navigation").performTouchInput { swipeLeft() }
        ui.onNodeWithText("Weekly activity").assertIsDisplayed()
    }
    // Optional frame capture uses only the isolated example journal above.
    private fun recordPreview() {
        ui.waitForIdle()
        ui.mainClock.autoAdvance=false
        var frame=0
        fun frames(count:Int) {
            repeat(count) {
                ui.mainClock.advanceTimeBy(48)
                render("motion-"+(frame++).toString().padStart(3,'0'))
            }
        }
        try {
            frames(2)
            ui.onNodeWithContentDescription("Show Squat setup").performClick()
            frames(14)
            ui.onNodeWithContentDescription("Close setup").performClick()
            frames(14)
            ui.onNodeWithText("Health").performClick()
            frames(25)
            ui.onNodeWithContentDescription("Earlier entry").performClick()
            frames(12)
            ui.onNodeWithContentDescription("Earlier entry").performClick()
            frames(12)
            ui.onNodeWithText("How it works  +").performClick()
            frames(13)
            ui.onNodeWithText("Home").performClick()
            frames(16)
        } finally {
            ui.mainClock.autoAdvance=true
            ui.waitForIdle()
        }
    }
    @Test fun vitalShortcuts() {
        val journal=Journal(ui.activity)
        var destination=-1
        ui.setContent { VitalGrid(journal) {destination=it} }
        listOf("Resting pulse","HRV","Weight","Sleep").forEachIndexed { index,title ->
            ui.onNodeWithText("$title  +").performClick()
            ui.runOnIdle { check(destination==index && metrics[destination].title==title) }
        }
    }
    @Test fun deck() {
        val moves=Journal(ui.activity).moves
        ui.setContent { ActivityDeck(moves) {} }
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
