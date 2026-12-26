package app.fitzen.nativeandroid

import android.content.Context
import androidx.compose.animation.*
import androidx.compose.animation.core.*
import androidx.compose.foundation.*
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.*
import androidx.compose.ui.draw.clip
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.*
import androidx.compose.ui.unit.dp
import androidx.compose.ui.graphics.drawscope.clipRect
import org.json.JSONArray
import java.util.Calendar
import java.util.zip.GZIPInputStream

class Tour(val active:Boolean,val enter:()->Unit,val exit:()->Unit)
val LocalTour=staticCompositionLocalOf<Tour?> { null }

// Spread today's examples across elapsed local time, even if opened early in the morning.
private fun sampleTime(offset:Int,hour:Double):Long {
    val start=Calendar.getInstance().apply {
        add(Calendar.DAY_OF_YEAR,offset)
        set(Calendar.HOUR_OF_DAY,0);set(Calendar.MINUTE,0);set(Calendar.SECOND,0);set(Calendar.MILLISECOND,0)
    }.timeInMillis
    return start+(minOf(System.currentTimeMillis()-start,86400000L)*hour/24).toLong()
}

fun demoJournal(context:Context):Journal {
    val j=Journal(context,demo=true)
    j.rename("Avery")
    val hr=listOf(61,60,62,58,60,59,57)
    val hrv=listOf(53,56,48,59,55,57,61)
    val sleep=listOf(7.2,7.5,6.8,8.1,7.6,7.3,7.9)
    for(i in 0..6) {
        fun at(hour:Double)=sampleTime(i-6,hour)
        j.log(Entry("Sleep",sleep[i],"hours",at(6.0),false))
        j.log(Entry("Resting pulse",hr[i].toDouble(),"bpm",at(6.3),false))
        j.log(Entry("HRV",hrv[i].toDouble(),"ms",at(6.5),false))
        j.log(Entry("Weight",70.8-i*.08,"kg",at(6.8),false))
        j.log(Entry("Oats and banana",257.0,"kcal",at(8.0),false,6.6,carbs=54.0,fat=3.4))
        j.log(Entry("Water",500.0,"ml",at(9.0),false))
        if(i in listOf(0,2,4,6)) {
            repeat(3) { set ->
                j.log(Entry("Goblet Squat",10.0,"reps",at(10.0+set*.08),true,weightKg=12.0+i))
            }
        }
        j.log(Entry("Rice and dal",405.0,"kcal",at(13.0),false,14.3,carbs=71.0,fat=6.4))
        j.log(Entry("Water",750.0,"ml",at(14.0),false))
        j.log(Entry("Paneer and two roti",506.0,"kcal",at(19.0),false,25.0,carbs=40.0,fat=27.4))
        j.log(Entry("Water",500.0,"ml",at(20.0),false))
    }
    return j
}

fun demoAssessments(context:Context):List<Assessment> {
    val raw=GZIPInputStream(context.assets.open("demo.bin")).bufferedReader().use { it.readText() }
    return JSONArray(raw).objects().mapIndexed { index,row ->
        val date=sampleTime(-2*index,11.0)
        Assessment(row.put("captured",date))
    }
}

@Composable
fun DemoWatch() {
    Panel {
        Label("Watch vitals",18,bold=true)
        val time=sampleTime(0,20.0).formatDay("HH:mm")
        WatchTiles(listOf(HomeReading("74 bpm",time),HomeReading("98%",time),
            HomeReading("8,420","Today"),HomeReading("57 bpm",sampleTime(0,6.3).formatDay("HH:mm"))))
        Label("Sample readings · No watch connected",12,muted)
    }
}

@Composable
fun ReplayFeature(a:Assessment,open:()->Unit) {
    val samples=remember(a.id) {
        val array=a.json.getJSONArray("replay")
        List(array.length()) {array.getJSONArray(it).getDouble(1).toFloat()}
    }
    val reveal=remember { Animatable(0f) }
    LaunchedEffect(a.id) { reveal.animateTo(1f,tween(950,easing=FastOutSlowInEasing)) }
    Column(Modifier.fillMaxWidth().clip(rounded).background(
        Brush.linearGradient(listOf(Color(0xff152335),Color(0xff202130),Color(0xff493024))))
        .clickable(onClick=open).padding(18.dp),verticalArrangement=Arrangement.spacedBy(6.dp)) {
        Row(verticalAlignment=Alignment.CenterVertically) {
            Column(Modifier.weight(1f)) {
                Label("Motion replay",13,Color(0xffffbe92),true)
                Label(a.name,23,white,true)
            }
            Icon(Icons.Default.PlayArrow,"Open sample replay",Modifier.size(48.dp)
                .background(orange,CircleShape).padding(10.dp),tint=ink)
        }
        Canvas(Modifier.fillMaxWidth().height(46.dp)) {
            val low=samples.min()
            val span=(samples.max()-low).coerceAtLeast(1f)
            val plot=Path()
            samples.forEachIndexed { i,v ->
                val x=size.width*i/samples.lastIndex
                val y=size.height*(.88f-.76f*(v-low)/span)
                if(i==0) plot.moveTo(x,y) else plot.lineTo(x,y)
            }
            drawPath(plot,white.copy(.19f),style=androidx.compose.ui.graphics.drawscope.Stroke(2.dp.toPx()))
            val limit=reveal.value*size.width
            clipRect(right=limit) { drawPath(plot,orange,style=androidx.compose.ui.graphics.drawscope.Stroke(2.5.dp.toPx())) }
        }
        Label("Play the set and scrub through each rep",13,white)
    }
}
