package app.fitzen.nativeandroid

import androidx.compose.animation.*
import androidx.compose.animation.core.*
import androidx.compose.foundation.*
import androidx.compose.foundation.gestures.*
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.shape.*
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.ui.*
import androidx.compose.ui.draw.*
import androidx.compose.ui.geometry.*
import androidx.compose.ui.graphics.*
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.semantics.*
import androidx.compose.ui.unit.*
import java.util.Calendar
import kotlin.math.*

@Composable
fun RecoveryPanel(j:Journal,open:(Int)->Unit) {
    val today=day(0).formatDay("yyyyMMdd")
    val details=remember(j.entries.size,j.sleepGoal,today) { recoveryDetails(j.entries,j.sleepGoal) }
    val reading=details.score
    val days=metrics.take(2).map {details.days.getValue(it.title)}
    val count=days.max().coerceAtMost(if(reading==null)6 else 7)
    val value=reading?:count
    val fraction=if(reading!=null) reading/100f else count/7f
    val reveal=remember {Animatable(0f)}
    LaunchedEffect(fraction) { reveal.animateTo(fraction,tween(770)) }
    var expanded by rememberSaveable {mutableStateOf(false)}
    val signals=remember(j.entries.size,today) {
        listOf(1,0,3).associateWith { index ->
            val m=metrics[index]
            j.entries.firstOrNull {it.label==m.title && it.unit==m.unit && it.date.formatDay("yyyyMMdd")==today}
        }
    }
    Column(Modifier.fillMaxWidth().clip(rounded).background(Color(0xff565097))
        .drawBehind {
            val centre=Offset(size.width*.70f,75.dp.toPx())
            drawRect(Brush.radialGradient(listOf(Color(0xffffbf73),Color(0xffed7345),Color(0x00ed7345)),
                centre,size.width*.82f))
            drawRect(Brush.radialGradient(listOf(Color(0xff7996ec),Color(0x007996ec)),
                Offset(size.width*.90f,size.height),size.width*.74f))
            drawRect(Brush.horizontalGradient(listOf(Color(0x881e2348),Color(0x001e2348))))
        }.border(1.dp,white.copy(.6f),rounded).padding(12.dp)) {
        Row(Modifier.fillMaxWidth().liquidClick {expanded=!expanded}.padding(start=7.dp,bottom=13.dp,top=7.dp),
            verticalAlignment=Alignment.CenterVertically) {
            Column(Modifier.weight(1f)) {
                Label(if(reading==null)"Recovery baseline" else "Recovery estimate",16,white,true)
                Spacer(Modifier.height(12.dp))
                Row(verticalAlignment=Alignment.Bottom) {
                    Dots(value,if(reading==null)"$count baseline days" else "Recovery $value",50.dp)
                    Label(if(reading==null)"  / 7 days" else "  / 100",15,white,true)
                }
                Spacer(Modifier.height(10.dp))
                Label(if(expanded)"Hide details  −" else "How it works  +",13,white,true)
            }
            Canvas(Modifier.padding(end=9.dp).size(107.dp)) {
                val radius=size.minDimension/2
                repeat(3) { k ->
                    val r=radius*(.92f-.18f*k)
                    val style=Stroke(radius*.105f,cap=StrokeCap.Round)
                    val origin=center-Offset(r,r)
                    val square=Size(2*r,2*r)
                    fun arc(c:Color,sweep:Float) =
                        drawArc(c,135f,sweep,false,origin,square,style=style)
                    arc(white.copy(.47f),270f)
                    val a=(3f*reveal.value-k).coerceIn(0f,1f)
                    if(a>0f) arc(white,270f*a)
                }
                repeat(7) { k ->
                    drawCircle(if(k<count)white else white.copy(.38f),radius*.029f,
                        Offset(center.x+(k-3)*radius*.12f,center.y+radius*.78f))
                }
            }
        }
        if(reading!=null) {
            FactorPanel(details,expanded)
            Spacer(Modifier.height(11.dp))
        } else {
            val metric=if(days[0]>days[1])0 else 1
            val next=when {
                signals[metric]==null -> "Log ${if(metric==1)"HRV" else "resting pulse"} today"
                else -> "Next reading tomorrow"
            }
            Label(next,16,white,true,modifier=Modifier.padding(horizontal=7.dp))
            Label("Use the same reading on 7 days to see your estimate.",13,white,
                modifier=Modifier.padding(7.dp,3.dp,7.dp,14.dp))
        }
        AnimatedVisibility(expanded) {
            Column(Modifier.padding(7.dp,0.dp,7.dp,14.dp)) {
                Label("The last 30 days  ·  HRV ${days[1]}/30  ·  Pulse ${days[0]}/30. Each metric needs seven days of readings, including today.",14,white)
                Spacer(Modifier.height(7.dp))
                Label("Fitzen compares today’s readings with your recent average. Sleep counts toward the estimate when logged against your ${j.sleepGoal} h goal.",14,white)
            }
        }
        Row(Modifier.fillMaxWidth().clip(RoundedCornerShape(18.dp)).background(Color(0x77232845))
            .border(1.dp,white.copy(.24f),RoundedCornerShape(18.dp)),verticalAlignment=Alignment.CenterVertically) {
            signals.entries.forEachIndexed { i,(index,e) ->
                if(i>0) Box(Modifier.width(1.dp).height(32.dp).background(white.copy(.32f)))
                Column(Modifier.weight(1f).liquidClick {open(index)}.padding(11.dp,10.dp)) {
                    Label(listOf("HRV","Resting pulse","Sleep")[i],12,white)
                    Label(e?.amount?:"Add  +",15,white,true)
                }
            }
        }
    }
}

@Composable
private fun FactorPanel(details:RecoveryDetails,expanded:Boolean) {
    val rise=remember {Animatable(0f)}
    LaunchedEffect(details) { rise.snapTo(0f);rise.animateTo(1f,tween(690)) }
    Column(Modifier.fillMaxWidth().clip(RoundedCornerShape(18.dp)).background(Color(0x55222334))
        .border(1.dp,white.copy(.32f),RoundedCornerShape(18.dp)).padding(14.dp),
        verticalArrangement=Arrangement.spacedBy(10.dp)) {
        Row(verticalAlignment=Alignment.CenterVertically) {
            Label("Behind the score",15,white,true,modifier=Modifier.weight(1f))
            Label(if(expanded)"Points" else "Change",12,white)
        }
        details.factors.forEach { factor ->
            val e=factor.entry
            val delta=e.value-factor.reference
            val points=details.points(factor)
            val hue=if(points>=0)Color(0xff95ffd3) else Color(0xffffb6a3)
            Row(Modifier.fillMaxWidth(),verticalAlignment=Alignment.CenterVertically) {
                Column(Modifier.weight(1.3f)) {
                    Label(e.label,13,white,true)
                    Label(e.amount+" vs %.1f".format(factor.reference)+(if(e.label=="Sleep")" goal" else " avg"),11,white)
                }
                Canvas(Modifier.weight(.9f).height(24.dp).padding(horizontal=6.dp)) {
                    val length=(factor.normalized/2.5).toFloat()*(center.x-3.dp.toPx())*rise.value
                    drawLine(white.copy(.24f),Offset(0f,center.y),Offset(size.width,center.y),2.dp.toPx())
                    if(abs(length)>0f) drawLine(hue,center,center+Offset(length,0f),6.dp.toPx(),StrokeCap.Round)
                    drawLine(white,Offset(center.x,center.y-6.dp.toPx()),Offset(center.x,center.y+6.dp.toPx()),1.dp.toPx())
                }
                Box(Modifier.weight(.67f),contentAlignment=Alignment.CenterEnd) {
                    Label(if(expanded)"%+.1f".format(points) else "%+.1f ".format(delta)+e.unit,12,white,true)
                }
            }
        }
        AnimatedVisibility(expanded) {
            Label("Start at 50. Each bar shows how far the reading is from your usual range or sleep goal. The signed points add up to the change before rounding.",13,white)
        }
    }
}

private fun Entry.timeOfDay():Float {
    val cal=Calendar.getInstance().apply { timeInMillis=date }
    return (cal.get(Calendar.HOUR_OF_DAY)*60+cal.get(Calendar.MINUTE))/1440f
}

@Composable
fun DayTrace(j:Journal,history:List<Assessment>) {
    val today=day(0).formatDay("yyyyMMdd")
    val events=remember(today,j.entries.size,history) {
        (j.entries+history.filter {it.assessed}.map {it.entry()})
            .filter {it.date.formatDay("yyyyMMdd")==today}.sortedBy {it.date}
    }
    if(events.isEmpty()) return
    val times=remember(events) {events.map {it.timeOfDay()}}
    var current by rememberSaveable(today,events.size) {mutableIntStateOf(events.lastIndex)}
    val index=current.coerceIn(events.indices)
    val cursor by animateFloatAsState(times[index],spring(.87f,460f),label="Time marker")
    fun nearest(x:Float) {current=times.indices.minBy { abs(times[it]-x) }}
    Column(Modifier.fillMaxWidth().glass().padding(16.dp,12.dp)) {
        Row(verticalAlignment=Alignment.CenterVertically) {
            Label("Your day",18,bold=true,modifier=Modifier.weight(1f))
            LiquidIconButton({current=index-1},enabled=index>0) {Icon(Icons.AutoMirrored.Filled.KeyboardArrowLeft,"Earlier entry")}
            Label("${index+1} / ${events.size}",13,muted,true)
            LiquidIconButton({current=index+1},enabled=index<events.lastIndex) {Icon(Icons.AutoMirrored.Filled.KeyboardArrowRight,"Later entry")}
        }
        AnimatedContent(events[index],label="Selected reading") { e ->
            Column {
                Label(e.date.formatDay("HH:mm")+"   "+e.label,15,bold=true)
                Label(e.amount+(e.protein?.let {"  ·  $it g protein"}?:""),14,muted)
            }
        }
        Canvas(Modifier.fillMaxWidth().height(63.dp).padding(horizontal=6.dp)
            .semantics {contentDescription="Today's timeline"}
            .pointerInput(times) {detectTapGestures {nearest(it.x/size.width)}}
            .pointerInput(times) {
                detectHorizontalDragGestures { change,_ -> change.consume();nearest(change.position.x/size.width) }
            }) {
            repeat(97) { t ->
                val x=t*size.width/96
                val h=(if(t%4==0) 9 else 4).dp.toPx()
                drawLine(ink.copy(.19f),Offset(x,center.y-h),Offset(x,center.y+h),1.dp.toPx())
            }
            val x=cursor*size.width
            drawLine(ink,Offset(x,6.dp.toPx()),Offset(x,size.height-6.dp.toPx()),1.5.dp.toPx())
            times.forEachIndexed { i,t ->
                val event=events[i]
                val color=when {
                    event.workout -> Color(0xff3a4388)
                    event.unit=="ml" -> Color(0xff2e88c7)
                    event.unit=="kcal" -> orange
                    else -> Color(0xff8c65c5)
                }
                drawCircle(color,4.dp.toPx(),Offset(t*size.width,center.y))
            }
            drawCircle(white,8.dp.toPx(),Offset(x,center.y))
            drawCircle(ink,5.dp.toPx(),Offset(x,center.y))
        }
        Row(Modifier.fillMaxWidth(),horizontalArrangement=Arrangement.SpaceBetween) {
            listOf("00","06","12","18","24").forEach {Label(it,11,muted)}
        }
    }
}

@Composable
fun VitalGrid(j:Journal,open:(Int)->Unit) {
    Column(Modifier.fillMaxWidth().glass().padding(4.dp)) {
        repeat(2) { row ->
            if(row==1) HorizontalDivider(color=ink.copy(.08f))
            Row(Modifier.height(IntrinsicSize.Min)) {
                repeat(2) { col ->
                    if(col==1) VerticalDivider(color=ink.copy(.08f))
                    val i=row*2+col
                    val m=metrics[i]
                    val readings=remember(j.entries.size,i) {
                        j.entries.filter {it.label==m.title && it.unit==m.unit}.take(10).reversed()
                    }
                    val last=readings.lastOrNull()
                    val tint=listOf(Color(0xffd35249),Color(0xff377bbd),Color(0xff258970),Color(0xff7461bd))[i]
                    Column(Modifier.weight(1f).clip(RoundedCornerShape(18.dp)).liquidClick {open(i)}
                        .padding(13.dp,10.dp)) {
                        Row(verticalAlignment=Alignment.CenterVertically) {
                            Label(m.title+"  +",13,muted,true,modifier=Modifier.weight(1f))
                            Canvas(Modifier.size(44.dp,18.dp)) {
                                val max=readings.maxOfOrNull {it.value}?.coerceAtLeast(1.0)?:1.0
                                repeat(10) { k ->
                                    val e=readings.getOrNull(k+readings.size-10)
                                    val h=(size.height*(e?.value?:0.0)/max).toFloat().coerceAtLeast(3.dp.toPx())
                                    drawRoundRect(tint.copy(if(e==null).18f else if(k==9)1f else .48f),
                                        Offset(k*size.width/10,size.height-h),Size(size.width*.065f,h),CornerRadius(3f))
                                }
                            }
                        }
                        Label(last?.amount?:"— "+m.unit,19,bold=true)
                        Label(last?.date?.formatDay("d MMM, HH:mm")?:"Add reading",11,muted)
                    }
                }
            }
        }
    }
}
