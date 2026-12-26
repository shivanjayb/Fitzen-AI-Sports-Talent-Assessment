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

import androidx.activity.compose.BackHandler
import org.json.JSONArray
import org.json.JSONObject
import kotlin.math.roundToInt

fun JSONArray.objects()=List(length()) { getJSONObject(it) }

@Composable
fun ReportCard(result:Assessment, open:()->Unit) {
    Column(Modifier.fillMaxWidth().glass().liquidClick(onClick=open).padding(18.dp),
        verticalArrangement=Arrangement.spacedBy(8.dp)) {
        Label((if(result.json.optString("source")=="demo") "Sample  ·  " else "Camera  ·  ")+result.date.formatDay("d MMM, HH:mm"),12,muted)
        Row(verticalAlignment=Alignment.CenterVertically) {
            Label(result.name,18,bold=true,modifier=Modifier.weight(1f))
            Label(result.reading,17,bold=true)
        }
        Row(verticalAlignment=Alignment.CenterVertically) {
            Label(result.verdict,12,ink,true,modifier=Modifier.background(
                if(result.comparable) Color(0xffc9f4dd) else cream,CircleShape).padding(10.dp,6.dp))
            Spacer(Modifier.weight(1f))
            Label("Report ↗",14,bold=true)
        }
    }
}

private fun JSONObject.number(key:String):String =
    optDouble(key).takeIf { it.isFinite() }?.let { "%.1f".format(it) } ?: "—"

@Composable
fun ResultPage(a:Assessment,previous:Assessment?,saveFailed:Boolean,back:()->Unit,again:()->Unit,account:Account?=null) {
    BackHandler(onBack=back)
    val demo=a.json.optString("source")=="demo"
    val r=a.report
    val reps=r.optJSONObject("reps")
    val hold=r.optJSONObject("hold")
    val observations=r.getJSONArray("checks").objects().filter { it.optInt("samples")>0 }
    val missed=r.getJSONArray("mismatched").objects()
    val needsWork=observations.filter { it.optDouble("pctBad")>=25 }
    val title=when {
        !a.assessed && missed.isNotEmpty() -> "Movement mismatch"
        !a.assessed -> "No scored attempt"
        a.verdict=="Review needed" -> "Check this attempt"
        a.evidence.optString("level")!="strong" -> "Limited evidence"
        needsWork.isNotEmpty() || (reps!=null && reps.getInt("count")>a.value) -> "Refine your form"
        observations.isEmpty() -> "Attempt recorded"
        observations.all { it.optDouble("pctGood")>=80 } -> "Strong form"
        else -> "Review your form"
    }
    var entered by remember {mutableStateOf(false)}
    LaunchedEffect(a.id) {entered=true}
    val progress by animateFloatAsState(if(entered && a.assessed) r.optInt("formScore")/100f else 0f,
        tween(850),label="Score")
    Box(Modifier.fillMaxSize().background(Brush.linearGradient(listOf(cream,Color(0xfff4f5fa),ice)))
        .safeDrawingPadding(),contentAlignment=Alignment.TopCenter) {
        LazyColumn(Modifier.widthIn(max=720.dp).fillMaxSize(),contentPadding=PaddingValues(16.dp),
            verticalArrangement=Arrangement.spacedBy(14.dp)) {
            item {
                Row(verticalAlignment=Alignment.CenterVertically) {
                    LiquidTextButton(back) { Label("‹  Reports",16,bold=true) }
                    Spacer(Modifier.weight(1f))
                    Action(if(demo) "Next replay" else "Retest",again)
                }
                Label(a.name,30,bold=true)
                Label(a.date.formatDay("EEE, d MMM yyyy  ·  HH:mm")+if(demo)"   ·   Sample" else "   ·   Camera",13,muted)
            }
            if(saveFailed) item { Panel(cream) { Label("Couldn’t save this report. It’s only available on this screen.",15,bold=true) } }
            item {
                Box(Modifier.fillMaxWidth().clip(rounded).background(ink)) {
                    Image(painterResource(R.drawable.night),null,Modifier.matchParentSize(),contentScale=ContentScale.Crop,alpha=.55f)
                    Column(Modifier.padding(22.dp),verticalArrangement=Arrangement.spacedBy(14.dp)) {
                        Label(a.verdict,13,white,true,modifier=Modifier.glass(true,CircleShape).padding(12.dp,6.dp))
                        Row(verticalAlignment=Alignment.CenterVertically) {
                            Column(Modifier.weight(1f)) {
                                Label(title,19,white,true)
                                if(a.assessed) Label(a.reading,31,white,true)
                                Label(when {
                                    !a.assessed -> "Try again with your full body in view."
                                    reps!=null -> "At target  ·  ${reps.getInt("count")} completed"
                                    hold!=null -> "Best hold"
                                    a.unit=="cm" -> "Estimated best jump"
                                    else -> "Detected attempts"
                                },13,white)
                            }
                            Box(Modifier.size(86.dp),contentAlignment=Alignment.Center) {
                                Canvas(Modifier.size(76.dp)) {
                                    drawCircle(white.copy(.18f),style=Stroke(6.dp.toPx()))
                                    drawArc(orange,-90f,360*progress,false,style=Stroke(6.dp.toPx(),cap=StrokeCap.Round))
                                }
                                Column(horizontalAlignment=Alignment.CenterHorizontally) {
                                    Label(if(a.assessed) "${r.optInt("formScore")}" else "—",24,white,true)
                                    Label("Form",12,white)
                                }
                            }
                        }
                        Label("${r.number("durationSec")} s    ·    ${r.optInt("trackedPct")}% tracked    ·    ${r.number("fps")} fps",13,white)
                        if(previous!=null && a.comparable) Label("Previous comparable set  ·  ${previous.reading}  ·  Form ${previous.report.optInt("formScore")}",13,white)
                    }
                }
            }
            if(demo) item { FormReplay(a) }
            if(a.json.optString("source")=="camera")item { Watch(null,a) }
            if(reps!=null && a.review!=null) item {
                val review=a.review
                Panel(if(a.disputed) cream else white) {
                    Label(if(a.disputed) "Counts differ" else "Rep counts agree",17,bold=true)
                    Label("Live  ·  ${reps.optInt("count")} completed, ${a.value.toInt()} at target")
                    Label("Second pass  ·  ${review.optInt("count")} completed, ${review.optInt("valid")} at target")
                    if(a.disputed) Label("The filtered movement gave a different count. Retest with steady lighting and the whole movement in view. This set is excluded from comparisons.",14,muted)
                }
            }
            if(account!=null)item { CoachPanel(account,a) }
            if(!demo) item { LiquidButton(onClick={},enabled=false){Label("Ask AI · Coming soon")} }
            if(!demo && a.assessed && (a.json.optJSONArray("replay")?.length()?:0)>1) item { FormReplay(a) }
            if(missed.isNotEmpty()) item { Panel(cream) {
                Label("${missed.size} movements excluded",17,bold=true)
                missed.map {it.optString("reason")}.distinct().take(3).forEach {Label(it)}
            } }
            if(!demo) item { Panel {
                Label("Capture integrity",20,bold=true)
                Label(if(a.live) "Gesture check completed" else "No recent gesture check. Saved for practice only.",15,bold=true)
                if(a.json.optBoolean("gap")) Label("The camera feed was interrupted. Retest before comparing.")
                val flags=a.integrity.getJSONArray("flags").objects()
                if(a.integrity.optString("verdict")=="ok") Label("No movement integrity warnings detected.")
                flags.forEach { Label(it.getString("message"),14) }
                Label("These checks look for unusual motion and timing. They cannot prove identity or rule out a replay.",13,muted)
            } }
            if(a.assessed) {
                item { Panel {
                    Label("Form analysis",20,bold=true)
                    if(observations.isEmpty()) Label("No angle checks reached the required sample count.")
                    observations.forEach { check ->
                        Label(check.getString("label"),15,bold=true)
                        val good=check.optDouble("pctGood",0.0).coerceIn(0.0,100.0)
                        LinearProgressIndicator(progress={good.toFloat()/100},modifier=Modifier.fillMaxWidth(),color=orange,trackColor=ice)
                        Label("${good.roundToInt()}% on target  ·  ${check.optInt("samples")} samples",13,muted)
                        if(good<80) Label(check.optString("cue"),14)
                    }
                    r.getJSONArray("insights").objects().take(3).forEach {
                        Label(it.getString("title"),16,bold=true)
                        Label(it.getString("detail"),14,muted)
                    }
                } }
                if(reps!=null) item { Panel {
                    Label("Rep breakdown",20,bold=true)
                    Label("${reps.optInt("valid")} valid  ·  ${reps.optInt("partial")} partial  ·  ${reps.optInt("rejected")} rejected")
                    Label("Average tempo  ·  ${reps.number("avgDurationSec")} s per rep",14,muted)
                    reps.getJSONArray("list").objects().forEachIndexed { i,rep ->
                        val faults=rep.getJSONArray("faults").strings()
                        val status=when {
                            !rep.optBoolean("fullRange")->"Partial range"
                            !rep.optBoolean("valid")->"Review"
                            else->"Full range"
                        }
                        Label("${i+1}   $status   ·   ${rep.number("extreme")}°   ·   ${"%.1f".format(rep.optDouble("durationMs")/1000)} s",14,bold=true)
                        if(faults.isNotEmpty()) Label(faults.joinToString(" • "),13,muted)
                    }
                } }
                if(hold!=null) item { Panel {
                    Label("Hold time",18,bold=true)
                    Label("${hold.number("bestSec")} s best  ·  ${hold.number("totalSec")} s total")
                } }
                r.optJSONArray("events")?.objects()?.let { events ->
                    items(events) { event -> Panel {
                        Label("Attempt ${event.optInt("index")}",17,bold=true)
                        if(event.has("jumpHeightCm")) Label("Estimated jump  ·  ${event.number("jumpHeightCm")} cm")
                        if(event.has("flightMs")) Label("Flight  ·  ${event.optInt("flightMs")} ms")
                        if(event.has("releaseAngle")) Label("Release angle  ·  ${event.number("releaseAngle")}°")
                        event.getJSONArray("faults").strings().forEach { Label(it,14,muted) }
                    } }
                }
            }
            item { Panel {
                Label("Evidence quality",20,bold=true)
                if(!a.reliableView) Label("Camera angle was unclear or off target for too much of this attempt. Repeat from the indicated view.")
                a.evidence.getJSONArray("factors").objects().forEach { f ->
                    Label(f.getString("label")+"  ·  "+f.getString("value"),14,bold=true)
                    if(f.has("advice")) Label(f.getString("advice"),13,muted)
                }
            } }
        }
    }
}
