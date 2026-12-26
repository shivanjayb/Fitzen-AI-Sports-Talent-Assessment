package app.fitzen.nativeandroid

import androidx.compose.animation.*
import androidx.compose.foundation.gestures.detectHorizontalDragGestures
import androidx.compose.foundation.selection.selectable
import androidx.compose.ui.input.pointer.pointerInput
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
import androidx.compose.ui.draw.drawBehind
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

private data class Feature(val photo:Int,val tag:String,val title:String,val id:String)
private val features=listOf(
    Feature(R.drawable.run,"Bodyweight","Squat session","bodyweight-squat"),
    Feature(R.drawable.strength,"Strength","Goblet squat","goblet-squat"),
    Feature(R.drawable.jump,"Power","Vertical jump","countermovement-jump")
)

fun LazyListScope.home(j:Journal, open:(String)->Unit, health:(Int)->Unit, go:(Int)->Unit,history:List<Assessment>,show:(Assessment)->Unit,resumeVersion:Int) {
    item {
        val hour=Calendar.getInstance().get(Calendar.HOUR_OF_DAY)
        val greeting=if(hour<12) "morning" else if(hour<17) "afternoon" else "evening"
        Label(day(0).formatDay("EEEE, MMMM d"),13,muted)
        Label("Good $greeting, "+j.name.substringBefore(" "),28,bold=true,lines=2)
    }
    item { Week(j.entries.filter { it.workout } + history.filter {it.assessed}.map {it.entry()},j.weeklyGoal) {go(2)} }
    if(j.demo) {
        item { history.firstOrNull()?.let { a -> ReplayFeature(a) {show(a)} } }
        item { DemoWatch() }
    } else if(android.os.Build.VERSION.SDK_INT>=34) item("watch-top") { HomeWatch(j,resumeVersion) }
    item { ActivityDeck(j.moves,open) }
    item { DailyCheck(history,open) }
    if(!j.demo) history.firstOrNull()?.let { latest -> item { ReportCard(latest) { show(latest) } } }
    item {
        Row(verticalAlignment=Alignment.CenterVertically) {
            Label("Your signals",21,bold=true,modifier=Modifier.weight(1f))
            LiquidTextButton({ go(3) }) { Label("All vitals ↗",14,bold=true) }
        }
    }
    signalRows(j,health)
    item {
        val pager=rememberPagerState { features.size }
        val scope=rememberCoroutineScope()
        HorizontalPager(pager, pageSpacing=12.dp) { i ->
            val f=features[i]
            Box(Modifier.fillMaxWidth().heightIn(min=274.dp).clip(rounded).background(ink)) {
                Image(painterResource(if(i==0) runnerPhoto(LocalRunner.current,dayIndex(day(0))+1) else f.photo),null,Modifier.matchParentSize(),
                    contentScale=ContentScale.Crop,alignment=Alignment.CenterEnd)
                Column(Modifier.fillMaxWidth().background(Brush.verticalGradient(listOf(Color.Transparent,ink.copy(.9f))))
                    .heightIn(min=274.dp).padding(20.dp),verticalArrangement=Arrangement.Bottom) {
                    Label(f.tag,12,white,true,modifier=Modifier.glass(true,CircleShape).padding(12.dp,6.dp))
                    Spacer(Modifier.height(9.dp))
                    Label(f.title,32,white,true)
                    if(i==0) Label("Practice your bodyweight squat",14,white)
                    Spacer(Modifier.height(12.dp))
                    Row(verticalAlignment=Alignment.CenterVertically) {
                        LiquidButton({open(f.id)},colors=ButtonDefaults.buttonColors(containerColor=white)) {
                            Icon(Icons.Default.PlayArrow,null,Modifier.size(20.dp),orange)
                            Label("View exercise",14,bold=true)
                        }
                        Spacer(Modifier.weight(1f))
                        LiquidTextButton({scope.launch {pager.animateScrollToPage((i+1)%features.size)}},
                            colors=ButtonDefaults.textButtonColors(containerColor=ink.copy(.6f))) {
                            Label("${i+1} / 3   ›",14,white,true)
                        }
                    }
                }
            }
        }
    }

}

@Composable
fun Week(entries:List<Entry>,goal:Int=3, reports:()->Unit) {
    val today=day(0).formatDay("yyyyMMdd")
    val dates=remember(today) { (-6..0).map { day(it) } }
    val counts=remember(entries,today) {
        val byDay=entries.groupingBy { it.date.formatDay("yyyyMMdd") }.eachCount()
        dates.map {byDay[it.formatDay("yyyyMMdd")]?:0}
    }
    val active=counts.count {it>0}
    var selected by rememberSaveable(today) { mutableIntStateOf(6) }
    val tick=rememberTick()
    fun chooseDay(i:Int) {
        if(i!=selected) tick()
        selected=i
    }
    val drift by animateFloatAsState((6-selected)/6f,spring(.81f,220f),label="Landscape")
    Box(Modifier.fillMaxWidth().clip(rounded).background(ink).border(1.dp,white.copy(.65f),rounded)) {
        val photo=runnerPhoto(LocalRunner.current,dayIndex(dates[selected]))
        Crossfade(photo,Modifier.matchParentSize(),animationSpec=tween(330),label="Daily runner") { art ->
            Image(painterResource(art),null,Modifier.fillMaxSize().graphicsLayer {
                scaleX=1.06f
                scaleY=scaleX
                translationX=(drift-.5f)*size.width*.05f
            },contentScale=ContentScale.Crop,alignment=Alignment.Center)
        }
        Box(Modifier.matchParentSize().background(Brush.horizontalGradient(listOf(
            Color(0xf00f1b31),Color(0x9a162337),Color.Transparent)))
            .background(Brush.verticalGradient(listOf(Color.Transparent,Color(0x770f1927)))))
        Column(Modifier.fillMaxWidth().padding(12.dp)) {
            Row(Modifier.fillMaxWidth().padding(start=6.dp),verticalAlignment=Alignment.CenterVertically) {
                Label("Weekly activity",16,white,true,modifier=Modifier.weight(1f))
                LiquidTextButton(reports,dark=true) {Label("History ↗",13,white,true)}
            }
            Row(Modifier.padding(start=6.dp,top=3.dp),verticalAlignment=Alignment.Bottom) {
                Dots(active,"$active training days",48.dp)
                Spacer(Modifier.width(10.dp))
                Label(if(active>=goal)"Goal met" else if(goal==1)"of 1 day" else "of $goal days",17,white,true)
            }
            AnimatedContent(selected,label="Day count",modifier=Modifier.padding(6.dp,8.dp,0.dp,12.dp)) { i ->
                val date=if(i==6) "Today" else dates[i].formatDay("d MMM")
                Label(date+"  ·  "+when(val n=counts[i]) {
                    0->"No sets logged";1->"1 set logged";else->"$n sets logged"
                },13,white)
            }
            val marker=animateFloatAsState(selected.toFloat(),spring(.88f,430f),label="Selected day")
            val rtl=androidx.compose.ui.platform.LocalLayoutDirection.current==LayoutDirection.Rtl
            Row(Modifier.fillMaxWidth().glass(true,RoundedCornerShape(19.dp)).padding(4.dp)
                .drawBehind {
                    val slot=size.width/7
                    val position=if(rtl) 6f-marker.value else marker.value
                    drawRoundRect(white,Offset(position*slot,0f),Size(slot,size.height),CornerRadius(15.dp.toPx()))
                }
                .pointerInput(today) {
                    detectHorizontalDragGestures { change,_ ->
                        change.consume()
                        val hit=(change.position.x/size.width*7).toInt().coerceIn(0,6)
                        chooseDay(if(rtl) 6-hit else hit)
                    }
                }) {
                dates.forEachIndexed { i,t ->
                    val text=if(kotlin.math.abs(marker.value-i)<.5f) ink else white
                    Column(Modifier.weight(1f).clip(RoundedCornerShape(15.dp))
                        .selectable(i==selected) { chooseDay(i) }.padding(vertical=5.dp),
                        horizontalAlignment=Alignment.CenterHorizontally) {
                        Label(t.formatDay("EEE"),11,text,lines=1)
                        Label(t.formatDay("d"),15,text,true)
                        Spacer(Modifier.height(2.dp))
                        Box(Modifier.size(5.dp).background(if(counts[i]>0)orange else text.copy(.19f),CircleShape))
                    }
                }
            }
        }
    }
}

data class Metric(val title:String,val unit:String,val max:Double)
val metrics=listOf(Metric("Resting pulse","bpm",400.0),Metric("HRV","ms",2000.0),
    Metric("Weight","kg",1000.0),Metric("Sleep","hours",24.0),Metric("Water","ml",5000.0))

fun LazyListScope.signalRows(j:Journal,open:(Int)->Unit) {
    items(2) { row ->
        Row(Modifier.height(IntrinsicSize.Min),horizontalArrangement=Arrangement.spacedBy(12.dp)) {
            for(i in row*2..row*2+1) {
                val m=metrics[i]
                val points=j.entries.filter {it.label==m.title&&it.unit==m.unit}.take(10).reversed()
                val color=if(i==0||i==3) white else ink
                Box(Modifier.weight(1f).fillMaxHeight().glass(color==white).liquidClick {open(i)}) {
                    if(i==3) Image(painterResource(R.drawable.night),null,Modifier.matchParentSize(),
                        contentScale=ContentScale.Crop,alpha=.52f)
                    Column(Modifier.padding(16.dp),verticalArrangement=Arrangement.spacedBy(10.dp)) {
                        Label(m.title+"  +",14,color,true)
                        Label(points.lastOrNull()?.amount?:"— "+m.unit,21,color,true)
                        if(points.isNotEmpty()) {
                            val rise=remember { Animatable(0f) }
                            LaunchedEffect(points) { rise.animateTo(1f,tween(480)) }
                            Canvas(Modifier.fillMaxWidth().height(36.dp)) {
                                val step=size.width/10
                                val max=points.maxOf { it.value }.coerceAtLeast(1.0)
                                points.forEachIndexed { k,p ->
                                    val h=(size.height*rise.value*p.value/max).toFloat().coerceAtLeast(2f)
                                    drawRoundRect(if(k==points.lastIndex)orange else color.copy(.3f),
                                        Offset(step*k,size.height-h),Size(step*.65f,h),CornerRadius(4f))
                                }
                            }
                        }
                        Label(points.lastOrNull()?.date?.formatDay("d MMM, HH:mm")?:"Add reading",12,color)
                    }
                }
            }
        }
    }
}
