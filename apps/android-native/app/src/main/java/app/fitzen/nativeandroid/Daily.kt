package app.fitzen.nativeandroid

import androidx.compose.animation.*
import androidx.compose.animation.core.*
import androidx.compose.foundation.*
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.*
import androidx.compose.ui.graphics.*
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.unit.*
import kotlin.math.*

val battery=listOf("countermovement-jump","bodyweight-squat","push-up","plank")
private val names=listOf("Vertical jump","Bodyweight squat","Push-up","Plank")

@Composable
fun DailyCheck(history:List<Assessment>,open:(String)->Unit) {
    val today=day(0).formatDay("yyyyMMdd")
    val completed=history.filter {it.date.formatDay("yyyyMMdd")==today && it.assessed &&
        it.integrity.optString("verdict")!="fail"}.map {it.exercise}.toSet()
    val done=battery.count {it in completed}
    val next=battery.indexOfFirst {it !in completed}
    var expanded by remember {mutableStateOf(false)}
    val arc by animateFloatAsState(done/4f,tween(520),label="Daily tests")
    Column(Modifier.fillMaxWidth().glass().animateContentSize().padding(18.dp),
        verticalArrangement=Arrangement.spacedBy(12.dp)) {
        Row(Modifier.liquidClick {expanded=!expanded},verticalAlignment=Alignment.CenterVertically) {
            Box(Modifier.size(54.dp),contentAlignment=Alignment.Center) {
                Canvas(Modifier.size(46.dp)) {
                    drawCircle(ink.copy(.08f),style=Stroke(5.dp.toPx()))
                    drawArc(orange,-90f,arc*360,false,style=Stroke(5.dp.toPx(),cap=StrokeCap.Round))
                }
                Label("$done/4",14,bold=true)
            }
            Spacer(Modifier.width(14.dp))
            Column(Modifier.weight(1f)) {
                Label("Full-body check",18,bold=true)
                Label(if(next<0) "All four tests done today" else "Up next  ·  "+names[next],13,muted)
            }
            Icon(if(expanded) Icons.Default.KeyboardArrowUp else Icons.Default.KeyboardArrowDown,"Show tests")
        }
        AnimatedVisibility(expanded) {
            Column {
                battery.forEachIndexed { i,id ->
                    Row(Modifier.fillMaxWidth().liquidClick {open(id)}.padding(vertical=12.dp),
                        verticalAlignment=Alignment.CenterVertically) {
                        Label(names[i],15,bold=true,modifier=Modifier.weight(1f))
                        if(id in completed) Icon(Icons.Default.Check,"Completed",tint=Color(0xff208557))
                        else Label("Start ↗",14,muted)
                    }
                }
                Label("Counts completed camera attempts, including practice. Check each report before comparing scores.",13,muted)
            }
        }
        if(next>=0) Action("Continue with "+names[next]) {open(battery[next])}
    }
}

@Composable
fun WaterLog(j:Journal,open:()->Unit) {
    val today=day(0).formatDay("yyyyMMdd")
    val ml=j.entries.filter { it.label=="Water" && it.unit=="ml" && it.date.formatDay("yyyyMMdd")==today }.sumOf {it.value}
    val phase=remember {Animatable(0f)}
    LaunchedEffect(ml) { phase.snapTo(0f);phase.animateTo(1f,tween(1100)) }
    val level by animateFloatAsState((ml/2000).toFloat().coerceIn(.0f,1f),spring(.65f,180f),label="Water")
    Box(Modifier.fillMaxWidth().glass().liquidClick(onClick=open)) {
        Canvas(Modifier.matchParentSize()) {
            repeat(2) { i->
                val wave=Path()
                wave.moveTo(0f,size.height)
                for(x in 0..72) {
                    val y=size.height*(.90f-.35f*level)+sin(x*.14f+phase.value*6.28f+i*2f)*9.dp.toPx()
                    wave.lineTo(x*size.width/72,y)
                }
                wave.lineTo(size.width,size.height)
                wave.close()
                drawPath(wave,if(i==0) Color(0x5562c6ff) else Color(0x8045aef7))
            }
        }
        Row(Modifier.padding(18.dp).padding(bottom=24.dp),verticalAlignment=Alignment.CenterVertically) {
            Column(Modifier.weight(1f)) {
                Label("Water today",15,bold=true)
                AnimatedContent(ml,label="Volume") { Label("%.2f L".format(it/1000),25,bold=true) }
            }
            LiquidIconButton(open,Modifier.background(white,CircleShape)) {Icon(Icons.Default.Add,"Log water")}
        }
    }
}

@Composable
fun Coaching(history:List<Assessment>) {
    val grouped=history.filter { it.comparable }.groupBy { it.exercise to it.unit }
    val series=grouped.values.firstOrNull { it.size>1 } ?: return
    val values=series.take(8).reversed()
    val rise=remember {Animatable(0f)}
    LaunchedEffect(values) { rise.animateTo(1f,tween(640)) }
    Panel {
        Label("Form trend",19,bold=true)
        Label(values.last().name+"  ·  Last ${values.size} comparable sets",14,muted)
        Canvas(Modifier.fillMaxWidth().height(95.dp)) {
            val step=size.width/values.size
            values.forEachIndexed { i,a->
                val h=a.report.optInt("formScore")/100f*size.height*rise.value
                drawRoundRect(if(i==values.lastIndex)orange else Color(0xffaecdf4),
                    Offset(step*i+step*.15f,size.height-h),Size(step*.7f,h),CornerRadius(8.dp.toPx()))
            }
        }
        val change=values.last().report.optInt("formScore")-values[values.lastIndex-1].report.optInt("formScore")
        Label("Latest ${values.last().report.optInt("formScore")}/100  ·  "+when {
            change>0 -> "+$change since last time"
            change<0 -> "$change since last time"
            else -> "Unchanged"
        },15,bold=true)
    }
}
