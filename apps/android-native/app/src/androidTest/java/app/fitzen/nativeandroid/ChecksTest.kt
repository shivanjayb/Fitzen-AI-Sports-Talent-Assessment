package app.fitzen.nativeandroid

import android.content.ContextWrapper
import androidx.test.platform.app.InstrumentationRegistry
import org.junit.Assert.*
import org.junit.Test
import java.io.File
import java.util.UUID
import org.json.JSONObject

class ChecksTest {
    private val ctx=InstrumentationRegistry.getInstrumentation().targetContext
    @Test fun recoveryNeedsSeparateDays() {
        val readings=(0..6).map {Entry("HRV",60.0,"ms",day(-it),false)}
        assertNull(recovery(readings.take(6)+readings.first(),8.0))
        assertEquals(50,recovery(readings,8.0))
        assertEquals(60,recovery(listOf(Entry("HRV",61.0,"ms",day(0),false),Entry("Sleep",8.0,"hours",day(0),false))+readings,8.0))
    }
    @Test fun randomizedPromptRequiresStableHands() {
        val challenge=Gesture(listOf(1,2))
        var time=0L
        fun hold(mask:Int,count:Int=10) {
            val data=FloatArray(132) { .9f }
            data[1]=.2f
            data[45]=.42f;data[49]=.42f
            data[61]=if(mask and 1==1) .1f else .6f
            data[65]=if(mask and 2==2) .1f else .6f
            repeat(count) { challenge.push(data,time);time+=60 }
        }
        hold(0);hold(2);hold(0);hold(1,2);hold(0)
        assertFalse(challenge.complete)
        hold(1);hold(0);hold(2)
        assertTrue(challenge.complete)
    }
    @Test fun tamperedReportExcluded() {
        val testDir=File(ctx.cacheDir,UUID.randomUUID().toString())
        val isolated=object:ContextWrapper(ctx) { override fun getNoBackupFilesDir()=testDir }
        try {
            val store=AssessmentStore(isolated)
            val raw=Motion(ctx,"plank").use { m ->
                m.start()
                repeat(20) {m.frame(50L*it,.75f,FloatArray(0))}
                m.finish()
            }
            val a=Assessment(raw.put("captured",100L).put("id",UUID.randomUUID().toString()))
            assertFalse(a.comparable)
            store.save(a)
            assertEquals(a.id,store.load().first.single().id)
            val file=File(testDir,"assessments/"+a.id+".fit")
            file.appendText(" ")
            assertEquals(1,store.load().second)
            assertTrue(store.load().first.isEmpty())
        } finally {testDir.deleteRecursively()}
    }
}
