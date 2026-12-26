package app.fitzen.nativeandroid

import android.content.pm.PackageManager
import androidx.annotation.RequiresApi
import androidx.compose.animation.animateContentSize
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.*
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.unit.dp
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import java.text.NumberFormat

import androidx.lifecycle.Lifecycle
import androidx.lifecycle.compose.LocalLifecycleOwner
import androidx.lifecycle.repeatOnLifecycle
import kotlinx.coroutines.*

data class HomeReading(val value:String,val detail:String,val source:String="")

@RequiresApi(34)
@Composable
fun HomeWatch(j:Journal,resumeVersion:Int) {
    WatchPanel(j,null,true)
}

@RequiresApi(34)
@Composable
fun WatchPanel(j:Journal?,attempt:Assessment?,home:Boolean) {
    val ctx=LocalContext.current
    val lifecycle=LocalLifecycleOwner.current
    val metrics=WatchMetric.entries.filter { attempt==null || it!=WatchMetric.REST }
    val permissions=metrics.map { it.fullPermission }.toTypedArray()
    var expanded by remember { mutableStateOf(false) }
    var requested by remember { mutableStateOf(false) }
    var refresh by remember { mutableIntStateOf(0) }
    var denied by remember { mutableStateOf(false) }
    val enabled=LocalWatchEnabled.current || requested
    val ask=rememberLauncherForActivityResult(ActivityResultContracts.RequestMultiplePermissions()) {
        val granted=permissions.any { ctx.checkSelfPermission(it)==PackageManager.PERMISSION_GRANTED }
        denied=!granted
        if(home && granted) j?.homeWatch(true)
        else requested=granted
        refresh++
    }
    fun connect() {
        val missing=permissions.filter { ctx.checkSelfPermission(it)!=PackageManager.PERMISSION_GRANTED }
        if(missing.isEmpty()) {
            if(home) j?.homeWatch(true) else requested=true
            refresh++
        } else ask.launch(missing.toTypedArray())
    }
    if(home && !enabled && !expanded) {
        Row(Modifier.fillMaxWidth().glass().liquidClick { expanded=true }.heightIn(min=52.dp).padding(horizontal=16.dp),
            verticalAlignment=Alignment.CenterVertically,horizontalArrangement=Arrangement.spacedBy(10.dp)) {
            Icon(Icons.Default.Favorite,null,Modifier.size(20.dp),tint=Color(0xffbf4220))
            Label("Connect your watch",15,bold=true,modifier=Modifier.weight(1f))
            Icon(Icons.Default.Add,null,Modifier.size(20.dp),tint=ink)
        }
        return
    }
    var results by remember(attempt?.id,enabled) { mutableStateOf<Map<WatchMetric,WatchResult>>(emptyMap()) }
    var loading by remember { mutableStateOf(false) }
    LaunchedEffect(enabled,refresh,lifecycle,attempt?.id) {
        if(!enabled) return@LaunchedEffect
        lifecycle.lifecycle.repeatOnLifecycle(Lifecycle.State.RESUMED) {
            results=emptyMap()
            while(isActive) {
                loading=true
                val window=watchPeriod(attempt,System.currentTimeMillis())
                val updated=metrics.map { metric -> async(Dispatchers.Default) {
                    metric to watchRead(ctx,metric,window)
                } }.awaitAll().toMap()
                results=updated
                loading=false
                if(attempt!=null && System.currentTimeMillis()-window.end>900000L) break
                delay(60000)
            }
        }
    }
    Column(Modifier.fillMaxWidth().glass().animateContentSize().padding(15.dp),
        verticalArrangement=Arrangement.spacedBy(10.dp)) {
        Row(verticalAlignment=Alignment.CenterVertically) {
            Column(Modifier.weight(1f)) {
                Label(if(attempt==null) "Watch vitals" else "During this set",19,bold=true)
                Label(if(attempt==null) "Health Connect · Last 24 hours" else {
                    val range=watchPeriod(attempt,System.currentTimeMillis())
                    range.start.formatDay("d MMM · HH:mm:ss")+" – "+range.end.formatDay("HH:mm:ss")
                },12,muted)
            }
            if(enabled) IconButton({refresh++},enabled=!loading) {
                Icon(Icons.Default.Refresh,"Refresh watch readings")
            }
            if(home) IconButton({j?.homeWatch(false);expanded=false;requested=false}) {
                Icon(Icons.Default.Close,"Hide watch widgets")
            }
        }
        if(!enabled) {
            Label(if(attempt==null) "Show heart rate, resting pulse, oxygen and steps shared through Health Connect."
                else "Check for steps, heart rate and oxygen readings recorded during this exercise.",14)
            if(home) Label("Also updates camera summaries. Nothing is saved to your journal automatically.",13,muted)
            LiquidButton({connect()}) { Text(if(home) "Show watch widgets" else "Read watch data") }
        } else {
            if(loading) LinearProgressIndicator(Modifier.fillMaxWidth())
            val tiles=metrics.map { metric ->
                val record=results[metric]
                val last=record?.samples?.firstOrNull()
                if(last==null) record?.let {HomeReading("—",it.status)}
                else {
                    val value=when(metric) {
                        WatchMetric.STEPS -> NumberFormat.getIntegerInstance().format(last.value.toLong())
                        WatchMetric.OXYGEN -> last.value.toString().removeSuffix(".0")+"%"
                        else -> last.value.toInt().toString()+" bpm"
                    }
                    val time=if(metric==WatchMetric.STEPS) {
                        if(attempt==null) "Today" else "Set total"
                    } else last.time.formatDay(if(attempt==null) "d MMM, HH:mm" else "HH:mm:ss")
                    HomeReading(value,time,last.source)
                }
            }
            WatchTiles(tiles)
            val pulse=results[WatchMetric.HEART]?.samples.orEmpty()
            if(attempt!=null && pulse.size>=2) {
                Label("Average %.0f bpm  ·  Peak %.0f bpm".format(pulse.map {it.value}.average(),pulse.maxOf {it.value}),15,bold=true)
                Label("${pulse.size} samples from ${pulse.first().source}",12,muted)
            }
            if(attempt!=null && pulse.isEmpty()) Label("No workout pulse available. Resting pulse is excluded.",13,muted)
            if(!home && j!=null) {
                listOf(WatchMetric.HEART to "Heart rate",WatchMetric.OXYGEN to "Oxygen saturation",
                    WatchMetric.REST to "Resting pulse").forEach { (metric,name) ->
                    val sample=results[metric]?.samples?.firstOrNull()
                    if(sample!=null && j.entries.none { it.label==name && it.date==sample.time }) {
                        LiquidTextButton({
                            val unit=when(metric) { WatchMetric.HEART -> "heart rate";WatchMetric.REST -> "bpm";else -> "%" }
                            j.log(Entry(name,sample.value,unit,sample.time,false))
                        }) { Text("Save "+name.lowercase()+if(j.owner.isEmpty()) " locally" else " and sync") }
                    }
                }
            }
            if(results.values.any { it.status=="No access" }) LiquidTextButton({connect()}) { Text("Review permissions") }
            Label("Sources can sync late. Open your watch app, then refresh here.",12,muted)
        }
        if(denied) Label("Check FITZEN access under Android Settings → Health Connect → App permissions.",13,muted)
        if(!enabled || (!loading && results.values.all {it.samples.isEmpty()})) {
            Label("WHOOP · Enable Health Connect in WHOOP. Workout pulse may be unavailable.",12,muted)
            Label("boAt and Noise · Check your model’s sharing options. Google Fit sync alone doesn’t guarantee readings here.",12,muted)
        }
    }
}

@Composable
fun WatchTiles(readings:List<HomeReading?>) {
    val colors=listOf(cream,ice,Color(0xffe2f3e8),Color(0xffefe9fc))
    val titles=listOf("Heart rate","Oxygen","Steps","Resting pulse")
    Column(verticalArrangement=Arrangement.spacedBy(7.dp)) {
        readings.indices.chunked(2).forEach { pair ->
            Row(Modifier.fillMaxWidth().height(IntrinsicSize.Min),horizontalArrangement=Arrangement.spacedBy(7.dp)) {
                pair.forEach { i ->
                    val reading=readings[i]
                    Column(Modifier.weight(1f).fillMaxHeight().background(colors[i],RoundedCornerShape(17.dp))
                        .padding(12.dp),verticalArrangement=Arrangement.spacedBy(3.dp)) {
                        Label(titles[i],13,bold=true)
                        Label(reading?.value ?: "…",21,bold=true)
                        Label(reading?.detail ?: "Reading…",12,muted)
                        if(!reading?.source.isNullOrBlank()) Label(reading!!.source,12,muted,true,lines=2)
                    }
                }
            }
        }
    }
}
