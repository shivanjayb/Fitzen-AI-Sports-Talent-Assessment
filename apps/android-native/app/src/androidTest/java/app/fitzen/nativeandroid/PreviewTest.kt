package app.fitzen.nativeandroid

import androidx.activity.ComponentActivity
import androidx.compose.foundation.verticalScroll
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
    private fun render(name:String,node:SemanticsNodeInteraction=ui.onRoot()) {
        val original=node.captureToImage().asAndroidBitmap()
        val image=Bitmap.createScaledBitmap(original,430,430*original.height/original.width,true)
        File(ui.activity.cacheDir,"$name.png").outputStream().use {image.compress(Bitmap.CompressFormat.PNG,100,it)}
    }
    @Test fun welcomeAndGoals() {
        val journal=Journal(ui.activity,demo=true)
        var finished=false
        var demo=false
        ui.setContent { Welcome(journal,{demo=true},{finished=true}) }
        render("recruit-welcome")
        ui.onNodeWithText("Explore Demo").performClick()
        check(demo)
        repeat(2) { ui.onNodeWithContentDescription("Next introduction").performClick();ui.waitForIdle() }
        ui.onNodeWithText("Get started").performClick()
        ui.onNodeWithText("5").performClick()
        ui.onNodeWithText("Start training").performScrollTo().performClick()
        ui.runOnIdle { check(finished && journal.weeklyGoal==5) }
    }

    @Test fun exploreAndExit() {
        val ctx=object:android.content.ContextWrapper(ui.activity) {
            override fun getSharedPreferences(name:String,mode:Int)=baseContext.getSharedPreferences("tour-test",mode)
        }
        ctx.getSharedPreferences("tour-test",0).edit().clear().commit()
        val guest=Journal(ctx)
        guest.rename("Sam")
        val account=Account(ui.activity, kotlinx.coroutines.CoroutineScope(kotlinx.coroutines.Dispatchers.Main))
        ui.setContent { FitzenRoot(guest,account,0) }
        val entry=ui.onAllNodesWithText("Explore Demo")
        if(entry.fetchSemanticsNodes().isEmpty()) ui.onNodeWithText("Demo").performClick()
        else entry[0].performClick()
        ui.waitUntil(8000) { ui.onAllNodesWithContentDescription("Open sample replay").fetchSemanticsNodes().isNotEmpty() }
        ui.waitForIdle()
        render("recruit-home")
        ui.onNodeWithContentDescription("Open sample replay").performClick()
        val reports=demoAssessments(ui.activity)
        check(reports.size==4 && reports.none {it.comparable})
        reports.forEachIndexed { i,a ->
            ui.onNodeWithText(a.name).assertExists()
            ui.onNodeWithText("Play").performScrollTo()
            ui.mainClock.autoAdvance=false
            try {
                ui.onNodeWithText("Play").performClick()
                ui.mainClock.advanceTimeBy(360)
                ui.onNodeWithText("Pause").assertExists().performClick()
                ui.mainClock.advanceTimeBy(64)
            } finally { ui.mainClock.autoAdvance=true }
            ui.onNodeWithContentDescription("Movement timeline").performScrollTo().performTouchInput { swipeRight() }
            if(i==0) render("recruit-replay")
            ui.onNodeWithText("Next replay").performScrollTo().performClick()
        }
        ui.onNodeWithText("‹  Reports").performClick()
        ui.onNodeWithText("Health").performClick()
        ui.onNodeWithText("Recovery estimate").assertIsDisplayed()
        ui.onNodeWithText("Track meal").performClick()
        ui.onNodeWithText("Photograph meal").assertDoesNotExist()
        ui.onNodeWithText("Roti").performClick()
        ui.waitUntil(8000) { ui.onAllNodesWithText("120 kcal").fetchSemanticsNodes().isNotEmpty() }
        ui.onNodeWithText("Save meal").performScrollTo().performClick()
        ui.onNodeWithText("Profile").performClick()
        ui.onNodeWithText("Sample profile").assertIsDisplayed()
        ui.onNodeWithText("Continue with Google").assertDoesNotExist()
        ui.onNodeWithText("Exit demo").performClick()
        ui.onNodeWithText("Demo · Sample data").assertDoesNotExist()
        check(guest.entries.isEmpty() && Journal(ctx).entries.isEmpty() && Journal(ctx).name=="Sam")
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
    @Test fun manualSetControls() {
        val move=Move("squat","Squat","Strength","",emptyList(),"reps",null)
        var saved:Entry?=null
        ui.setContent { LogSheet(move,null,{}, {saved=it}, {}) }
        val field=ui.onNode(hasSetTextAction() and hasText("Enter reps"))
        val save=ui.onNodeWithText("Save set")
        save.assertIsNotEnabled()
        ui.onNodeWithContentDescription("Increase reps").performScrollTo().performClick()
        field.assertTextContains("1")
        ui.onNodeWithContentDescription("Decrease reps").assertIsNotEnabled()
        ui.onNodeWithContentDescription("Adjust reps").performScrollTo().performTouchInput { swipeLeft() }
        ui.onNodeWithContentDescription("Decrease reps").assertIsEnabled()
        field.performTextReplacement("99999")
        ui.onNodeWithContentDescription("Increase reps").assertIsNotEnabled()
        field.performTextReplacement("12")
        ui.onNodeWithContentDescription("Decrease reps").performScrollTo().performClick()
        field.assertTextContains("11")
        val weight=ui.onNode(hasSetTextAction() and hasText("Added weight (kg)"))
        weight.performScrollTo().performTextReplacement("-1")
        save.assertIsNotEnabled()
        weight.performTextReplacement("22,5")
        ui.onNodeWithText("247.50 kg lifted this set").assertExists()
        check(saved==null)
        save.performScrollTo().assertIsEnabled().performClick()
        ui.runOnIdle { check(saved?.value==11.0 && saved?.unit=="reps" && saved?.weightKg==22.5) }
        render("manual",ui.onNode(isDialog()))
    }

    @Test fun nutritionLookup() {
        var saved:Entry?=null
        ui.setContent {
            androidx.compose.foundation.layout.Column(
                androidx.compose.ui.Modifier.verticalScroll(androidx.compose.foundation.rememberScrollState())
            ) { MealEditor { saved=it } }
        }
        val field=ui.onNode(hasSetTextAction())
        val save=ui.onNodeWithText("Save meal")
        fun waitFor(label:String) = ui.waitUntil(6000) {
            ui.onAllNodesWithText(label).fetchSemanticsNodes().isNotEmpty()
        }
        field.performTextReplacement("rot")
        waitFor("Roti")
        ui.onNodeWithText("Roti").performClick()
        waitFor("120 kcal")
        ui.onNodeWithText("2×").performClick()
        waitFor("240 kcal")
        field.performTextReplacement("unlisted dish")
        save.assertIsNotEnabled()
        field.performTextReplacement("100 g paneer")
        waitFor("266 kcal")
        render("food")
        save.performScrollTo().performClick()
        ui.runOnIdle { check(saved?.protein==18.0 && saved?.fat==20.0 && saved?.carbs==4.0 && saved?.value==266.0) }
    }

    @Test fun mealSheetPersistsAndReuses() {
        val data=object:android.content.ContextWrapper(ui.activity) {
            override fun getSharedPreferences(name:String,mode:Int)=baseContext.getSharedPreferences("food-test",mode)
        }
        data.getSharedPreferences("food-test",0).edit().clear().commit()
        val journal=Journal(data)
        val visible=androidx.compose.runtime.mutableStateOf(true)
        ui.setContent {
            if(visible.value) MealSheet(journal,{visible.value=false}) {
                journal.log(it)
                visible.value=false
            }
        }
        ui.onNodeWithText("Roti").performClick()
        ui.waitUntil(6000) { ui.onAllNodesWithText("120 kcal").fetchSemanticsNodes().isNotEmpty() }
        ui.onNodeWithText("2×").performClick()
        ui.waitUntil(6000) { ui.onAllNodesWithText("240 kcal").fetchSemanticsNodes().isNotEmpty() }
        ui.onNodeWithText("Save meal").performScrollTo().performClick()
        ui.waitForIdle()
        val meal=Journal(data).entries.single()
        check(meal.value==240.0 && meal.protein==7.0 && meal.carbs==36.0 && meal.fat==7.4)
        check(meal.note.contains("80 g"))
        ui.runOnIdle { visible.value=true }
        ui.onNodeWithText("2× (Roti)").performClick()
        ui.onNodeWithText("240").assertExists()
        ui.onNodeWithText("Save meal").assertIsEnabled()
        check(journal.entries.size==1)
    }

    @Test fun watchSampleBoundaries() {
        val samples=listOf(9L,10L,11L,11L,20L).map { WatchSample(it,91.0,"WHOOP") }+
            WatchSample(10L,150.0,"Google Fit")
        val result=watchSamples(samples,WatchPeriod(10,20,true),WatchMetric.HEART)
        check(result.map {it.time}==listOf(11L,10L))
        check(result.all { it.source=="WHOOP" })
        check(watchSamples(listOf(WatchSample(11,110.0,"test")),WatchPeriod(10,20,true),WatchMetric.OXYGEN).isEmpty())
    }

    // Only run against a disposable Health Connect test device with a seeded workout.
    @Test fun healthConnectFixture() {
        val start=InstrumentationRegistry.getArguments().getString("fixtureStart")?.toLongOrNull()
        org.junit.Assume.assumeTrue(start!=null && android.os.Build.VERSION.SDK_INT>=34)
        val j=Journal(ui.activity)
        val attempt=Assessment(org.json.JSONObject()
            .put("report",org.json.JSONObject().put("exerciseId","squat").put("name","Squat"))
            .put("integrity",org.json.JSONObject()).put("evidence",org.json.JSONObject())
            .put("id","test").put("captured",start!!+20000L).put("elapsedMs",40000)
            .put("value",1).put("unit","reps").put("assessed",false))
        val summary=androidx.compose.runtime.mutableStateOf(false)
        ui.setContent {
            androidx.compose.runtime.CompositionLocalProvider(LocalWatchEnabled provides true) {
                if(summary.value) Watch(null,attempt) else HomeWatch(j,0)
            }
        }
        fun waitFor(label:String) {
            ui.waitUntil(15000) {ui.onAllNodesWithText(label,substring=true).fetchSemanticsNodes().isNotEmpty()}
        }
        waitFor("93 bpm")
        ui.waitForIdle();render("watch-home")
        ui.onNodeWithText("97%").assertIsDisplayed()
        ui.onNodeWithText("58 bpm").assertIsDisplayed()
        ui.onNodeWithText("42").assertIsDisplayed()
        ui.runOnIdle { summary.value=true }
        waitFor("During this set")
        waitFor("97%")
        ui.waitForIdle();render("watch-report")
        ui.onNodeWithText("Peak 130 bpm",substring=true).assertIsDisplayed()
        ui.onNodeWithText("Average 120 bpm",substring=true).assertIsDisplayed()
        ui.onNodeWithText("117 bpm").assertIsDisplayed()
        ui.onNodeWithText("58 bpm").assertDoesNotExist()
        ui.onNodeWithText("97%").assertIsDisplayed()
        ui.onNodeWithText("42").assertIsDisplayed()
    }

    @Test fun runnersAndWatchTiles() {
        val men=(0..6).map {runnerPhoto("male",it)}.toSet()
        val women=(0..6).map {runnerPhoto("female",it)}.toSet()
        check(men.size==3 && women.size==2 && men.intersect(women).isEmpty())
        check((0..6).map {runnerPhoto("",it)}.toSet()==men+women)
        val selection=androidx.compose.runtime.mutableStateOf("male")
        ui.setContent {
            androidx.compose.runtime.CompositionLocalProvider(LocalRunner provides selection.value) {
                androidx.compose.foundation.layout.Column {
                    Week(emptyList()) {}
                    WatchTiles(listOf(HomeReading("74","11:03"),HomeReading("98%","10:30"),HomeReading("6,125","Today")))
                }
            }
        }
        ui.onNodeWithText("74").assertIsDisplayed()
        ui.onNodeWithText("98%").assertIsDisplayed()
        ui.onNodeWithText("6,125").assertIsDisplayed()
        render("runner-men")
        ui.runOnIdle { selection.value="female" }
        ui.waitForIdle()
        render("runner-women")
    }

    @Test fun readingHistory() {
        val data=object:android.content.ContextWrapper(ui.activity) {
            override fun getSharedPreferences(name:String,mode:Int)=baseContext.getSharedPreferences("trend-test",mode)
        }
        data.getSharedPreferences("trend-test",0).edit().clear().commit()
        val journal=Journal(data)
        journal.log(Entry("HRV",38.0,"ms",day(-3),false))
        ui.setContent { VitalGrid(journal) {} }
        val chart=ui.onNodeWithContentDescription("HRV history")
        chart.assertDoesNotExist()
        ui.runOnIdle {
            journal.log(Entry("HRV",60.0,"ms",day(-2),false))
            journal.log(Entry("HRV",49.0,"ms",day(-1),false))
        }
        chart.performTouchInput { click(centerLeft) }
        ui.onNodeWithText("38 ms").assertIsDisplayed()
        chart.performTouchInput { swipeRight() }
        ui.onNodeWithText("Reading 3 of 3",substring=true).assertIsDisplayed()
        render("trends")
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
