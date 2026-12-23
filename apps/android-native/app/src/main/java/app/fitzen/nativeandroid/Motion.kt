package app.fitzen.nativeandroid

import android.content.Context
import android.graphics.Bitmap
import com.dokar.quickjs.QuickJs
import com.google.mediapipe.framework.image.BitmapImageBuilder
import com.google.mediapipe.tasks.core.BaseOptions
import com.google.mediapipe.tasks.vision.core.RunningMode
import com.google.mediapipe.tasks.vision.poselandmarker.PoseLandmarker
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.runBlocking
import org.json.JSONObject
import java.io.Closeable

// Confined to the analysis executor. Only bundled code and finite numeric samples are evaluated.
class Motion(context:Context, private val id:String): Closeable {
    private val js = QuickJs.create(Dispatchers.Default)
    private fun eval(code:String) = runBlocking { js.evaluate<String>(code) }
    init {
        require(id.matches(Regex("[a-z0-9-]+")))
        eval(context.assets.open("motion.js").bufferedReader().use { it.readText() } + "\n; globalThis.Motion=Motion; 'ok'")
    }
    fun start() = eval("Motion.start('$id')")
    fun frame(time:Long,aspect:Float,data:FloatArray):JSONObject {
        require(aspect.isFinite() && data.all { it.isFinite() })
        val packed=data.joinToString(",")
        return JSONObject(eval("Motion.frame($time,$aspect,[$packed])"))
    }
    fun finish() = JSONObject(eval("Motion.finish()"))
    override fun close() = js.close()
}

class PoseDetector(context:Context):Closeable {
    private val model=PoseLandmarker.createFromOptions(context,
        PoseLandmarker.PoseLandmarkerOptions.builder()
            .setBaseOptions(BaseOptions.builder().setModelAssetPath("pose.task").build())
            .setRunningMode(RunningMode.VIDEO).setNumPoses(1)
            .setOutputSegmentationMasks(false).build())

    fun detect(bitmap:Bitmap,time:Long):FloatArray {
        val image=BitmapImageBuilder(bitmap).build()
        try {
            val result=model.detectForVideo(image,time)
            val points=result.landmarks().firstOrNull() ?: return FloatArray(0)
            if(points.size<33) return FloatArray(0)
            val world=result.worldLandmarks().firstOrNull()?.takeIf {it.size>=33}
            val data=FloatArray(if(world==null)132 else 264)
            for(i in 0..32) {
                val p=points[i]
                val n=i*4
                data[n]=p.x(); data[n+1]=p.y(); data[n+2]=p.z()
                data[n+3]=p.visibility().orElse(.9f)
                if(world!=null) {
                    val w=world[i]
                    data[n+132]=w.x(); data[n+133]=w.y(); data[n+134]=w.z()
                    data[n+135]=data[n+3]
                }
            }
            return data
        } finally { image.close() }
    }
    override fun close() = model.close()
}

// Meal descriptions are data, never executable code.
suspend fun estimateMeal(context:Context,description:String):JSONObject=kotlinx.coroutines.withContext(Dispatchers.Default){
    QuickJs.create(Dispatchers.IO).use{js->
        val code=context.assets.open("motion.js").bufferedReader().use{it.readText()}
        JSONObject(js.evaluate<String>(code+"\n;Motion.mealEstimate("+JSONObject.quote(description)+")"))
    }
}
