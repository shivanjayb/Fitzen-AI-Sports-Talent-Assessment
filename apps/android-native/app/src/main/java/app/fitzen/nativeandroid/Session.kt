package app.fitzen.nativeandroid

import android.content.Context
import androidx.camera.core.ImageProxy
import java.io.Closeable
import java.security.SecureRandom
import java.util.UUID
import org.json.JSONObject

enum class Stage { LOADING, CHALLENGE, SETUP, ACTIVE, FINISHING, ERROR }
data class Live(
    val stage:Stage=Stage.LOADING,
    val cue:String="Preparing camera",
    val data:FloatArray=FloatArray(0),
    val aspect:Float=.75f,
    val camera:String="",
    val seconds:Int=0,
    val count:Int=0,
    val valid:Int=0,
    val fps:Int=0,
    val tracking:Boolean=false,
    val zones:JSONObject?=null
)

// The challenge is an extra signal, never proof of liveness. Require distinct
// stable poses and a return to neutral before each new randomized prompt.
class Gesture(private val prompts:List<Int> = SecureRandom().let { r->List(2){1+r.nextInt(3)} }) {
    private var index=0
    private var since=-1L
    private var last=-1L
    val complete get()=index>=prompts.size*2
    val prompt get()=when {
        complete -> "Camera check complete"
        index%2==0 -> "Face camera • Lower both hands"
        prompts[index/2]==1 -> "Raise just your left hand"
        prompts[index/2]==2 -> "Raise just your right hand"
        else -> "Raise both hands"
    }
    fun push(data:FloatArray, time:Long) {
        if(complete) return
        val target=if(index%2==0) 0 else prompts[index/2]
        if(time-last>400) since=-1
        last=time
        val seen=data.size>=132 && listOf(0,11,12,15,16).all {data[it*4+3]>.55f}
        fun match(wrist:Int,shoulder:Int,bit:Int) = if(target and bit!=0)
            data[wrist*4+1]<data[1] else data[wrist*4+1]>data[shoulder*4+1]+.025f
        if(!seen || !match(15,11,1) || !match(16,12,2)) {since=-1;return}
        if(since<0) since=time
        if(time-since>=450) {index++;since=-1}
    }
}

class CaptureSession(private val context:Context,private val move:Move,
                     private val update:(Live)->Unit, private val done:(Assessment)->Unit):Closeable {
    private var detector:PoseDetector?=null
    private var motion:Motion?=null
    private val gesture=Gesture()
    private var stage=Stage.CHALLENGE
    private var start=0L
    private var stable=-1L
    private var last=-1L
    private var captured=0L
    private var frames=0
    private var setupFrames=0
    private var gap=false
    private var fps=0f
    private var camera=""
    private var live=Live()
    private var challengeEnd=-1L
    private var lastPerson=-1L
    private fun publish(value:Live) {live=value;update(value)}
    fun skip() {
        if(stage==Stage.CHALLENGE) stage=Stage.SETUP
    }
    fun process(image:ImageProxy) {
        if(stage==Stage.FINISHING || stage==Stage.ERROR) return
        if(motion==null) {
            motion=Motion(context,move.id)
            camera=motion!!.start()
            detector=PoseDetector(context)
        }
        val time=image.imageInfo.timestamp/1_000_000
        val aspect=image.width.toFloat()/image.height
        if(last>=0) {
            val dt=time-last
            if(dt<=0) {gap=true;return}
            if(dt>650) {stable=-1;if(stage!=Stage.CHALLENGE)gap=true}
            fps=if(fps==0f) 1000f/dt else fps*.85f+150f/dt
        }
        last=time
        val bitmap=image.toBitmap()
        val data=try {detector!!.detect(bitmap,time)} finally { if(!bitmap.isRecycled) bitmap.recycle() }
        if(stage==Stage.CHALLENGE) {
            gesture.push(data,time)
            if(!gesture.complete) {
                publish(Live(stage,gesture.prompt,data,aspect,camera,fps=fps.toInt()))
                return
            }
            challengeEnd=time
            stage=Stage.SETUP
        }
        if(gesture.complete) {
            if(data.isNotEmpty()) lastPerson=time
            else if(lastPerson>=0 && time-lastPerson>650) gap=true
        }
        val engine=motion!!
        if(stage==Stage.SETUP) {
            // Keep setup out of the scoring and integrity windows.
            if(++setupFrames%240==0) engine.start()
            val state=engine.frame(time,aspect,data)
            val ready=state.getBoolean("tracking") && state.getBoolean("angle")
            if(!ready) stable=-1 else if(stable<0) stable=time
            val left=if(stable<0) 3 else 3-((time-stable)/1000).toInt()
            if(left>0) {
                val cue=if(ready) "Starting in $left" else state.getString("cue")
                publish(Live(stage,cue,data,aspect,camera,fps=fps.toInt(),tracking=ready))
                return
            }
            engine.start()
            start=time
            captured=System.currentTimeMillis()
            stage=Stage.ACTIVE
        }
        val state=engine.frame(time,aspect,data)
        frames++
        publish(Live(stage,state.getString("cue"),data,aspect,camera,((time-start)/1000).toInt(),
            state.getInt("count"),state.getInt("valid"),fps.toInt(),state.getBoolean("tracking"),state.optJSONObject("zones")))
        // Bound the raw-landmark buffer on small devices. Frames are never written to disk.
        if(frames>=3600 || time-start>=120000) finish()
    }
    fun finish() {
        if(stage!=Stage.ACTIVE) return
        stage=Stage.FINISHING
        publish(live.copy(stage=stage,cue="Checking movement and evidence"))
        val summary=motion!!.finish().put("id",UUID.randomUUID().toString()).put("captured",captured).put("elapsedMs",(last-start).coerceAtLeast(0L))
            .put("source","camera").put("gap",gap).put("gesture",gesture.complete && start-challengeEnd<=30000)
        done(Assessment(summary))
    }
    fun error() {
        stage=Stage.ERROR
        publish(Live(Stage.ERROR,"Camera unavailable. Try the other lens or reopen the camera."))
    }
    override fun close() {
        detector?.close()
        motion?.close()
    }
}
