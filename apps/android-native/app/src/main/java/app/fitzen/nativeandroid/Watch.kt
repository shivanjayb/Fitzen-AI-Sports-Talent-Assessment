package app.fitzen.nativeandroid

import android.app.Activity
import android.content.Context
import android.content.pm.PackageManager
import android.health.connect.*
import android.health.connect.datatypes.HeartRateRecord
import android.health.connect.datatypes.OxygenSaturationRecord
import android.os.*
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.annotation.RequiresApi
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.platform.LocalContext
import java.time.Instant
import java.time.temporal.ChronoUnit

class WatchPrivacy:Activity(){
    override fun onCreate(state:Bundle?){
        super.onCreate(state)
        setContentView(android.widget.TextView(this).apply{
            setPadding(64,140,64,64)
            textSize=18f
            text="Fitzen reads heart rate and oxygen saturation from Health Connect when you request it. Only readings you choose to save are added to your journal and synced if signed in. Manage permissions in Health Connect at any time."
        })
    }
}
@RequiresApi(34)
private fun <T:android.health.connect.datatypes.Record> recent(ctx:Context,kind:Class<T>,start:Instant,end:Instant,receive:(List<T>)->Unit){
    val service=ctx.getSystemService(HealthConnectManager::class.java)
    if(service==null){receive(emptyList());return}
    val query=ReadRecordsRequestUsingFilters.Builder(kind).setTimeRangeFilter(TimeInstantRangeFilter.Builder()
        .setStartTime(start).setEndTime(end).build()).setAscending(false).setPageSize(100).build()
    try{
        service.readRecords(query,ctx.mainExecutor,object:OutcomeReceiver<ReadRecordsResponse<T>,HealthConnectException>{
            override fun onResult(result:ReadRecordsResponse<T>){receive(result.records)}
            override fun onError(error:HealthConnectException){receive(emptyList())}
        })
    }catch(e:SecurityException){receive(emptyList())}
}

@Composable
fun Watch(j:Journal?,attempt:Assessment?=null){
    if(Build.VERSION.SDK_INT>=34)HealthReadings(j,attempt)
}
@RequiresApi(34)
@Composable
private fun HealthReadings(j:Journal?,attempt:Assessment?){
    val ctx=LocalContext.current
    val permissions=arrayOf("android.permission.health.READ_HEART_RATE","android.permission.health.READ_OXYGEN_SATURATION")
    var heart by remember{mutableStateOf<List<Pair<Long,Double>>>(emptyList())}
    var oxygen by remember{mutableStateOf<Pair<Long,Double>?>(null)}
    var queried by remember{mutableStateOf(false)}
    fun load(){
        queried=true;heart=emptyList();oxygen=null
        val end=attempt?.let{Instant.ofEpochMilli(it.date+ (it.report.optDouble("durationSec",0.0)*1000).toLong())}?:Instant.now()
        val start=attempt?.let{Instant.ofEpochMilli(it.date)}?:end.minus(24,ChronoUnit.HOURS)
        if(!start.isBefore(end))return
        if(ctx.checkSelfPermission(permissions[0])==PackageManager.PERMISSION_GRANTED){
            recent(ctx,HeartRateRecord::class.java,start,end){rows->
                heart=rows.flatMap{it.samples}.filter{it.time>=start && it.time<=end && it.beatsPerMinute in 1..299}
                    .sortedByDescending{it.time}.map{it.time.toEpochMilli() to it.beatsPerMinute.toDouble()}
            }
        }
        if(ctx.checkSelfPermission(permissions[1])==PackageManager.PERMISSION_GRANTED){
            recent(ctx,OxygenSaturationRecord::class.java,start,end){rows->
                oxygen=rows.maxByOrNull{it.time}?.let{it.time.toEpochMilli() to it.percentage.value}
            }
        }
    }
    val ask=rememberLauncherForActivityResult(ActivityResultContracts.RequestMultiplePermissions()){load()}
    Panel{
        Label(if(j!=null)"Health Connect · Last 24 hours" else "Watch readings during this set",17,bold=true)
        Label("Your watch app must write these readings to Health Connect. Sync delays and gaps are possible.")
        LiquidTextButton({if(permissions.all{ctx.checkSelfPermission(it)==PackageManager.PERMISSION_GRANTED})load() else ask.launch(permissions)}){Text("Read watch data")}
        if(queried && heart.isEmpty()&&oxygen==null)Label("No readings available. Check permissions and watch sync.")
        if(heart.size>=3&&attempt!=null)Label("Average %.0f bpm · Peak %.0f bpm · %d samples".format(heart.map{it.second}.average(),heart.maxOf{it.second},heart.size),bold=true)
        listOf("Heart rate" to heart.firstOrNull(),"Oxygen saturation" to oxygen).forEach{(name,sample)->
            sample?.let{(time,value)->
                val unit=if(name=="Heart rate")"bpm" else "%"
                Label("%.1f %s · %s".format(value,unit,time.formatDay("d MMM HH:mm")))
                if(j!=null&&j.entries.none{it.label==name&&it.date==time}){
                    LiquidTextButton({j.log(Entry(name,value,if(unit=="bpm")"heart rate" else "%",time,false))}){
                        Text("Save "+name.lowercase()+if(j.owner.isEmpty())" locally" else " and sync")
                    }
                }
            }
        }
    }
}
