package app.fitzen.nativeandroid

import androidx.compose.animation.core.*
import androidx.compose.foundation.*
import androidx.compose.foundation.gestures.*
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.PlayArrow
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.*
import androidx.compose.ui.geometry.*
import androidx.compose.ui.graphics.*
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.semantics.*
import androidx.compose.ui.unit.*
import kotlin.math.*

private const val alphabet="ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_"
private val links=listOf(0 to 1,0 to 2,1 to 3,2 to 4,3 to 5,0 to 6,1 to 7,6 to 7,
    6 to 8,7 to 9,8 to 10,9 to 11,10 to 12,11 to 13)
private data class Moment(val ms:Float,val angle:Float,val shape:String)

@Composable
fun FormReplay(a:Assessment) {
    val frames=remember(a.id) {
        val raw=a.json.getJSONArray("replay")
        List(raw.length()) { i ->
            val row=raw.getJSONArray(i)
            Moment(row.getInt(0).toFloat(),row.getDouble(1).toFloat(),row.getString(2))
        }
    }
    val reps=remember(a.id){ a.report.optJSONObject("reps")?.getJSONArray("list")?.objects().orEmpty() }
    val duration=max(1f,frames.last().ms)
    val focus=reps.firstOrNull {!it.optBoolean("valid")}?:reps.firstOrNull()
    val demo=a.json.optString("source")=="demo"
    var time by remember(a.id) { mutableFloatStateOf(if(demo) 0f else if(focus!=null)
        (focus.optLong("startMs")+focus.optLong("eccentricMs")).toFloat().coerceIn(0f,duration) else duration/2) }
    var playing by androidx.compose.runtime.saveable.rememberSaveable(a.id) {mutableStateOf(demo)}
    LaunchedEffect(playing) {
        if(!playing) return@LaunchedEffect
        val from=if(time>=duration-1) 0f else time
        animate(from,duration,animationSpec=tween((duration-from).toInt().coerceAtLeast(1),easing=LinearEasing)) { value,_->time=value }
        playing=false
    }
    val idx=frames.binarySearch { it.ms.compareTo(time) }.let {
        if(it>=0) it else (-it-2).coerceIn(frames.indices)
    }
    val frame=frames[idx]
    val gap=time-frame.ms>400 && idx<frames.lastIndex
    val rep=reps.indexOfFirst { time>=it.optLong("startMs") && time<=it.optLong("endMs") }
    val faults=if(rep>=0) reps[rep].getJSONArray("faults").strings() else emptyList()
    val color=if(faults.isEmpty()) Color(0xffa2f2d3) else Color(0xffffb37a)
    val min=remember(frames){frames.minOf {it.angle}}
    val range=remember(frames){max(10f,frames.maxOf {it.angle}-min)}
    Column(Modifier.fillMaxWidth().glass(true).padding(19.dp),verticalArrangement=Arrangement.spacedBy(8.dp)) {
        Row(verticalAlignment=Alignment.CenterVertically) {
            Label("Motion replay",19,white,true,modifier=Modifier.weight(1f))
            LiquidTextButton({playing=!playing}) {
                if(!playing) Icon(Icons.Default.PlayArrow,null,tint=ink,modifier=Modifier.size(17.dp))
                Label(if(playing)"Pause" else "Play",13,ink,true)
            }
        }
        Row(verticalAlignment=Alignment.CenterVertically) {
            Box(Modifier.weight(1f).height(147.dp),contentAlignment=Alignment.Center) {
                Canvas(Modifier.fillMaxSize()) {
                    val d=size.minDimension
                    drawCircle(Brush.radialGradient(listOf(color.copy(.17f),Color.Transparent),center,d*.52f),d*.52f)
                    for(n in 1..4) drawCircle(white.copy(.09f),d*.12f*n,style=Stroke(1f))
                    fun drawPose(shape:String,alpha:Float) {
                        if(shape.length!=28) return
                        val pts=List(14) { i ->
                            val x=alphabet.indexOf(shape[2*i]);val y=alphabet.indexOf(shape[2*i+1])
                            if(x<0 || y<0) null else center+Offset(x-31.5f,y-31.5f)*(d/74)
                        }
                        // A neutral head marker follows the torso. No facial coordinates are retained.
                        val shoulder=pts[0]?:pts[1]
                        val hip=pts[6]?:pts[7]
                        if(shoulder!=null && hip!=null) {
                            val axis=shoulder-hip
                            val head=shoulder+axis*(d*.08f/axis.getDistance().coerceAtLeast(1f))
                            drawCircle(ink,d*.056f,head)
                            drawCircle(white.copy(alpha),d*.047f,head)
                        }
                        links.forEach { (l,r) ->
                            val p=pts[l];val q=pts[r]
                            if(p!=null&&q!=null) drawLine(if(l%2==0)white.copy(alpha) else color.copy(alpha*.85f),
                                p,q,3.5.dp.toPx(),StrokeCap.Round)
                        }
                        if(alpha==1f) pts.filterNotNull().forEach { p ->
                            drawCircle(ink,4.dp.toPx(),p);drawCircle(color,2.7.dp.toPx(),p)
                        }
                    }
                    if(!gap) {
                        if(idx>3 && time-frames[idx-3].ms<460) drawPose(frames[idx-3].shape,.13f)
                        drawPose(frame.shape,1f)
                    }
                }
                if(gap || frame.shape.isEmpty()) Label("Tracking gap",13,white)
            }
            Column(Modifier.weight(1f)) {
                Label(if(rep>=0)"Rep ${rep+1}" else "Movement",14,color,true)
                Label(if(gap)"—" else "${frame.angle.roundToInt()}°",34,white,true)
                Label(a.json.optString("label","Joint angle"),14,white)
                Label("%.2f s".format(time/1000),13,color)
            }
        }
        fun seek(value:Float) { playing=false; time=value.coerceIn(0f,duration) }
        Canvas(Modifier.fillMaxWidth().height(68.dp)
            .semantics {
                contentDescription="Movement timeline"
                progressBarRangeInfo=ProgressBarRangeInfo(time,0f..duration)
                setProgress {seek(it); true}
            }
            .pointerInput(duration){detectTapGestures {seek(duration*it.x/size.width)}}
            .pointerInput(duration){detectHorizontalDragGestures {change,_->seek(duration*change.position.x/size.width)}}) {
            fun point(f:Moment)=Offset(size.width*f.ms/duration,size.height*(.85f-.70f*(f.angle-min)/range))
            for(i in 1 until frames.size) {
                val prev=frames[i-1];val cur=frames[i]
                if(cur.ms-prev.ms<=400) drawLine(if(cur.ms<=time)color else white.copy(.4f),
                    point(prev),point(cur),2.dp.toPx(),StrokeCap.Round)
            }
            val x=size.width*time/duration
            drawLine(white,Offset(x,0f),Offset(x,size.height),1.dp.toPx())
            if(!gap) {
                val p=Offset(x,point(frame).y)
                drawCircle(color.copy(.3f),11.dp.toPx(),p)
                drawCircle(white,5.dp.toPx(),p)
            }
        }
        Label(faults.firstOrNull()?.let {"Rep ${rep+1}  ·  $it"}?:"Drag the line to review your movement.",13,white)
    }
}
