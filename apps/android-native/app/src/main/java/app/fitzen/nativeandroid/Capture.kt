package app.fitzen.nativeandroid

import androidx.compose.animation.*
import androidx.compose.animation.core.*
import androidx.compose.foundation.*
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.*
import androidx.compose.foundation.pager.*
import androidx.compose.foundation.shape.*
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.ui.*
import androidx.compose.ui.draw.clip
import androidx.compose.ui.geometry.*
import androidx.compose.ui.graphics.*
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.text.font.*
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.*
import kotlinx.coroutines.launch
import java.util.Calendar

import android.Manifest
import android.content.pm.PackageManager
import android.util.Size as VideoSize
import android.util.Log
import android.os.Handler
import android.os.Looper
import androidx.activity.compose.BackHandler
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.camera.core.*
import androidx.camera.lifecycle.ProcessCameraProvider
import androidx.camera.view.PreviewView
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.viewinterop.AndroidView
import androidx.core.content.ContextCompat
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.LifecycleEventObserver
import androidx.lifecycle.compose.LocalLifecycleOwner
import java.util.concurrent.Executors

private val bones=listOf(11 to 12,11 to 13,13 to 15,12 to 14,14 to 16,11 to 23,12 to 24,
    23 to 24,23 to 25,25 to 27,27 to 31,24 to 26,26 to 28,28 to 32)

@Composable
fun Capture(move:Move,close:()->Unit,finished:(Assessment)->Unit) {
    val context=LocalContext.current
    var granted by remember { mutableStateOf(ContextCompat.checkSelfPermission(context,
        Manifest.permission.CAMERA)==PackageManager.PERMISSION_GRANTED) }
    val grant=rememberLauncherForActivityResult(ActivityResultContracts.RequestPermission()) { granted=it }
    var front by remember {mutableStateOf(true)}
    BackHandler(onBack=close)
    Box(Modifier.fillMaxSize().background(ink).safeDrawingPadding(),contentAlignment=Alignment.Center) {
        if(!granted) {
            Column(Modifier.padding(24.dp),verticalArrangement=Arrangement.spacedBy(18.dp)) {
                Image(painterResource(runnerPhoto(LocalRunner.current,dayIndex(day(0)))),null,Modifier.fillMaxWidth().height(215.dp).clip(rounded),
                    contentScale=ContentScale.Crop,alignment=Alignment.CenterEnd)
                Label("Camera coaching",30,white,true)
                Label("Fitzen tracks your movement on this phone. Your report includes a simplified joint replay. No video is stored or uploaded.",16,white)
                LiquidButton({grant.launch(Manifest.permission.CAMERA)},colors=ButtonDefaults.buttonColors(containerColor=orange)) {
                    Label("Allow camera",16,ink,true)
                }
                LiquidTextButton(close,dark=true) {Label("Back to exercise",15,white)}
            }
        } else key(front) { Viewfinder(move,front,{front=!front},close,finished) }
    }
}

@Composable
private fun Viewfinder(move:Move,front:Boolean,flip:()->Unit,close:()->Unit,finished:(Assessment)->Unit) {
    val context=LocalContext.current
    val owner=LocalLifecycleOwner.current
    var live by remember { mutableStateOf(Live()) }
    val view=remember { PreviewView(context).apply {
        implementationMode=PreviewView.ImplementationMode.COMPATIBLE
        scaleType=PreviewView.ScaleType.FIT_CENTER
        keepScreenOn=true
    } }
    val worker=remember { Executors.newSingleThreadExecutor() }
    val main=remember { Handler(Looper.getMainLooper()) }
    var visible by remember { mutableStateOf(true) }
    val session=remember { CaptureSession(context,move,
        { next->main.post { if(visible) live=next } },
        { result-> main.post { if(visible) finished(result) } }) }
    fun handle(e:Exception) {
        Log.e("Fitzen","Capture failed",e)
        session.error()
    }
    DisposableEffect(view,owner) {
        val lifecycle=LifecycleEventObserver { _,event ->
            if(event==Lifecycle.Event.ON_STOP) close()
        }
        owner.lifecycle.addObserver(lifecycle)
        val future=ProcessCameraProvider.getInstance(context)
        val preview=Preview.Builder().setTargetAspectRatio(AspectRatio.RATIO_4_3).build()
        val analysis=ImageAnalysis.Builder().setTargetResolution(VideoSize(640,480))
            .setOutputImageRotationEnabled(true)
            .setOutputImageFormat(ImageAnalysis.OUTPUT_IMAGE_FORMAT_RGBA_8888)
            .setBackpressureStrategy(ImageAnalysis.STRATEGY_KEEP_ONLY_LATEST).build()
        future.addListener({
            if(visible) try {
                val provider=future.get()
                val lens=if(front) CameraSelector.DEFAULT_FRONT_CAMERA else CameraSelector.DEFAULT_BACK_CAMERA
                preview.setSurfaceProvider(view.surfaceProvider)
                analysis.setAnalyzer(worker) { image ->
                    try {session.process(image)} catch(e:Exception) {handle(e)} finally {image.close()}
                }
                provider.bindToLifecycle(owner,lens,preview,analysis)
            } catch(e:Exception) {handle(e)}
        },ContextCompat.getMainExecutor(context))
        onDispose {
            visible=false
            owner.lifecycle.removeObserver(lifecycle)
            analysis.clearAnalyzer()
            if(future.isDone) runCatching { future.get().unbind(preview,analysis) }
            worker.execute {session.close()}
            worker.shutdown()
        }
    }
    val active=live.stage==Stage.ACTIVE
    Box(Modifier.fillMaxSize()) {
        AndroidView({view},Modifier.fillMaxSize())
        Skeleton(live,front)
        if(live.stage==Stage.LOADING || live.stage==Stage.FINISHING) {
            Box(Modifier.matchParentSize().background(ink.copy(.69f)),contentAlignment=Alignment.Center) { Orbit() }
        }
        Box(Modifier.fillMaxSize().background(Brush.verticalGradient(0f to ink.copy(.8f),
            .26f to Color.Transparent,.67f to Color.Transparent,1f to ink.copy(.95f))))
        Column(Modifier.fillMaxSize().padding(16.dp),verticalArrangement=Arrangement.SpaceBetween) {
            Row(verticalAlignment=Alignment.CenterVertically) {
                LiquidIconButton(close,dark=true) { Icon(Icons.Default.Close,"Discard attempt",tint=white) }
                Column(Modifier.weight(1f).padding(horizontal=12.dp)) {
                    Label(move.name,19,white,true,2)
                    Label(if(active) "%d:%02d  ·  %d fps".format(live.seconds/60,live.seconds%60,live.fps)
                        else "On device  ·  ${if(front) "Front" else "Rear"} camera",12,white)
                }
                if(!active && live.stage!=Stage.FINISHING) LiquidTextButton(flip,dark=true) { Label("Flip",14,white,true) }
            }
            Column(Modifier.fillMaxWidth().glass(true).padding(18.dp),verticalArrangement=Arrangement.spacedBy(10.dp)) {
                if(active) {
                    Row(verticalAlignment=Alignment.CenterVertically) {
                        AnimatedContent(live.count,transitionSpec={ (slideInVertically { it/2 } + fadeIn())
                            .togetherWith(slideOutVertically { -it/2 } + fadeOut()) },label="Count") {
                            Label(it.toString(),40,white,true)
                        }
                        Label(" "+move.unit,19,white)
                        Spacer(Modifier.weight(1f))
                        if(move.unit=="reps") {
                            val ratio=if(live.count==0)0f else live.valid.toFloat()/live.count
                            val sweep by animateFloatAsState(ratio.coerceIn(0f,1f),tween(320),label="Valid reps")
                            Label("${live.valid} valid",15,white,true)
                            Spacer(Modifier.width(12.dp))
                            Canvas(Modifier.size(36.dp)) {
                                val style=Stroke(4.dp.toPx(),cap=StrokeCap.Round)
                                drawCircle(white.copy(.2f),style=style)
                                drawArc(Color(0xff96e9c5),-90f,sweep*360f,false,style=style)
                            }
                        }
                    }
                } else Label(when(live.stage) {
                    Stage.CHALLENGE->"Live check  ·  Follow the prompts"
                    Stage.SETUP->if(live.camera=="side") "Setup  ·  Turn side-on" else "Setup  ·  Face the camera"
                    Stage.FINISHING->"Preparing report"
                    else->"Camera coaching"
                },14,Color(0xffffbb90),true)
                Crossfade(live.cue,label="Coach cue") { Label(it,19,white,true,3) }
                if(active) LiquidButton({worker.execute {try {session.finish()} catch(e:Exception){handle(e)}}},
                    Modifier.fillMaxWidth(),colors=ButtonDefaults.buttonColors(containerColor=white)) {
                    Label("Finish set",16,ink,true)
                }
                if(live.stage==Stage.CHALLENGE) LiquidTextButton({worker.execute {session.skip()}},dark=true) {
                    Label("Skip check for practice",14,white)
                }
                if(live.stage==Stage.SETUP) Label("Hold position for 3 seconds. Sets end after 2 minutes or 3,600 frames.",12,white)
            }
        }
    }
}

@Composable
private fun Skeleton(state:Live,front:Boolean) {
    Canvas(Modifier.fillMaxSize()) {
        val data=state.data
        if(data.size<132) return@Canvas
        val w=minOf(size.width,size.height*state.aspect)
        val h=w/state.aspect
        fun pt(i:Int)=Offset((size.width-w)/2+w*(if(front)1-data[i*4] else data[i*4]),
            (size.height-h)/2+h*data[i*4+1])
        fun seen(i:Int)=data[4*i+3]>=.5f
        bones.forEach { (a,b)->if(seen(a)&&seen(b)) {
            drawLine(ink.copy(.45f),pt(a),pt(b),5.dp.toPx(),StrokeCap.Round)
            drawLine(white.copy(.86f),pt(a),pt(b),2.dp.toPx(),StrokeCap.Round)
        }}
        for(i in 11..32) if(seen(i)) {
            val color=when(state.zones?.optString(i.toString())) {
                "bad"->Color(0xffff5c50); "ok"->Color(0xffffc472); "good"->Color(0xff71f2bf); else->orange
            }
            drawCircle(color.copy(.25f),8.dp.toPx(),pt(i))
            drawCircle(white,4.dp.toPx(),pt(i))
            drawCircle(color,3.dp.toPx(),pt(i))
        }
    }
}
