package app.fitzen.nativeandroid

import android.graphics.Bitmap
import android.graphics.BitmapFactory
import androidx.test.platform.app.InstrumentationRegistry
import org.json.JSONArray
import org.junit.Assert.*
import org.junit.Test
import java.util.zip.GZIPInputStream

class AssessmentTest {
    private val runner=InstrumentationRegistry.getInstrumentation()
    private val ctx=runner.targetContext
    @Test fun originalEngineParity() {
        val tests=JSONArray(GZIPInputStream(runner.context.assets.open("replay.json.bin")).bufferedReader().use { it.readText() })
        for(i in 0 until tests.length()) {
            val test=tests.getJSONObject(i)
            val label=test.getString("name")
            Motion(ctx,test.getString("id")).use { m ->
                m.start()
                val frames=test.getJSONArray("frames")
                for(k in 0 until frames.length()) {
                    val f=frames.getJSONArray(k)
                    m.frame(f.getLong(0),test.getDouble("aspect").toFloat(),FloatArray(f.length()-1){f.getDouble(it+1).toFloat()})
                }
                val summary=m.finish()
                val r=summary.getJSONObject("report")
                if(r.has("reps")) assertTrue(summary.optJSONObject("review")!=null)
                if(label=="dumbbell-curl") {
                    assertEquals(5,r.getJSONObject("reps").getInt("count"))
                    assertEquals(6,summary.getJSONObject("review").getInt("count"))
                    val assessment=Assessment(summary.put("id","example").put("captured",100L).put("gesture",true))
                    assertTrue(assessment.disputed)
                    assertEquals("Review needed",assessment.verdict)
                    assertFalse(assessment.comparable)
                }
                assertEquals(label,test.getString("status"),r.getString("assessmentStatus"))
                assertEquals(label,test.getInt("score"),r.getInt("formScore"))
                assertEquals(label,test.getInt("reps"),r.optJSONObject("reps")?.getInt("count")?:0)
                assertEquals(label,test.getInt("valid"),r.optJSONObject("reps")?.getInt("valid")?:0)
                assertEquals(label,test.getInt("events"),r.optJSONArray("events")?.length()?:0)
                assertEquals(label,test.getDouble("seconds"),r.optJSONObject("hold")?.getDouble("bestSec")?:0.0,.01)
                assertEquals(label,test.getString("integrity"),summary.getJSONObject("integrity").getString("verdict"))
            }
        }
    }
    @Test fun detectOffline() {
        PoseDetector(ctx).use { model ->
            val blank=Bitmap.createBitmap(320,240,Bitmap.Config.ARGB_8888)
            assertEquals(0,model.detect(blank,10).size)
            val bitmap=BitmapFactory.decodeResource(ctx.resources,R.drawable.m_bodyweight_squat)
            val data=model.detect(bitmap,100)
            assertEquals(264,data.size)
        }
    }
}
