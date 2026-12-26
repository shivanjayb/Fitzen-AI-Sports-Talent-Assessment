package app.fitzen.nativeandroid

import android.content.Context
import android.content.pm.PackageManager
import android.health.connect.*
import android.health.connect.datatypes.HeartRateRecord
import android.health.connect.datatypes.StepsRecord
import android.health.connect.datatypes.RestingHeartRateRecord
import android.health.connect.datatypes.OxygenSaturationRecord
import android.os.OutcomeReceiver
import androidx.annotation.RequiresApi
import java.time.Instant
import java.time.ZoneId
import java.util.concurrent.Executor
import kotlin.coroutines.resume
import kotlin.coroutines.resumeWithException
import kotlin.math.roundToLong
import kotlinx.coroutines.*

enum class WatchMetric(val permission:String,val title:String) {
    HEART("READ_HEART_RATE","Heart rate"),
    OXYGEN("READ_OXYGEN_SATURATION","Oxygen"),
    STEPS("READ_STEPS","Steps"),
    REST("READ_RESTING_HEART_RATE","Resting pulse");
    val fullPermission get()="android.permission.health.$permission"
}

data class WatchSample(val time:Long,val value:Double,val source:String)
data class WatchPeriod(val start:Long,val end:Long,val workout:Boolean)
data class WatchResult(val samples:List<WatchSample> = emptyList(),val status:String="No data")
fun watchPeriod(a:Assessment?,now:Long):WatchPeriod {
    if(a==null) return WatchPeriod(now-86_400_000,now,false)
    val duration=a.json.optLong("elapsedMs",-1).takeIf { it>=0 }
        ?: a.report.optDouble("durationSec",0.0).takeIf {it.isFinite() && it>0}?.let { (it*1000).roundToLong() } ?: 0L
    return WatchPeriod(a.date,minOf(now,a.date+duration),true)
}

fun watchSource(name:String)=when(name) {
    "com.whoop.android" -> "WHOOP"
    "com.google.android.apps.fitness" -> "Google Fit"
    "com.noisefit" -> "NoiseFit"
    "com.zjw.noisefitsync" -> "NoiseFit Sync"
    "com.coveiot.android.boat" -> "boAt Crest"
    "com.boAt.wristgear" -> "boAt Wearables"
    "android" -> "Android"
    else -> name
}

// Keep one source for pulse statistics so overlapping exports cannot double count a sample.
fun watchSamples(raw:List<WatchSample>,period:WatchPeriod,metric:WatchMetric):List<WatchSample> {
    val valid=raw.filter { it.time>=period.start && it.time<period.end && it.value.isFinite() &&
        if(metric==WatchMetric.OXYGEN) it.value>0 && it.value<=100 else it.value in 1.0..299.0 }
    val origin=valid.maxByOrNull { it.time }?.source ?: return emptyList()
    return valid.filter { it.source==origin }.distinctBy { it.time }.sortedByDescending { it.time }
}

@RequiresApi(34)
private suspend fun <T> execute(block:(OutcomeReceiver<T,HealthConnectException>)->Unit):T =
    suspendCancellableCoroutine { continuation ->
        block(object:OutcomeReceiver<T,HealthConnectException> {
            override fun onResult(result:T) { continuation.resume(result) }
            override fun onError(error:HealthConnectException) { continuation.resumeWithException(error) }
        })
    }

@RequiresApi(34)
private suspend fun <T:android.health.connect.datatypes.Record> fetch(
    service:HealthConnectManager,executor:Executor,type:Class<T>,range:TimeRangeFilter,workout:Boolean
):List<T> {
    val records=mutableListOf<T>()
    var token=-1L
    do {
        val builder=ReadRecordsRequestUsingFilters.Builder(type).setTimeRangeFilter(range).setPageSize(500)
        if(token==-1L) builder.setAscending(false) else builder.setPageToken(token)
        val page=execute<ReadRecordsResponse<T>> { service.readRecords(builder.build(),executor,it) }
        records.addAll(page.records)
        token=page.nextPageToken
    } while(workout && token!=-1L)
    return records
}

@RequiresApi(34)
suspend fun watchRead(context:Context,metric:WatchMetric,period:WatchPeriod):WatchResult {
    if(context.checkSelfPermission(metric.fullPermission)!=PackageManager.PERMISSION_GRANTED) return WatchResult(status="No access")
    if(period.end<=period.start) return WatchResult(status="No interval")
    val manager=context.getSystemService(HealthConnectManager::class.java) ?: return WatchResult(status="Unavailable")
    val executor=context.mainExecutor
    return try {
        withTimeoutOrNull(12000) {
            val end=Instant.ofEpochMilli(period.end)
            val from=if(metric==WatchMetric.STEPS && !period.workout) {
                val zone=ZoneId.systemDefault()
                end.atZone(zone).toLocalDate().atStartOfDay(zone).toInstant()
            } else Instant.ofEpochMilli(period.start)
            val range=TimeInstantRangeFilter.Builder().setStartTime(from).setEndTime(end).build()
            if(metric==WatchMetric.STEPS) {
                val type=StepsRecord.STEPS_COUNT_TOTAL
                val query=AggregateRecordsRequest.Builder<Long>(range).addAggregationType(type).build()
                var response=execute<AggregateRecordsResponse<Long>> { manager.aggregate(query,executor,it) }
                if(response.get(type)==null) {
                    // A newly installed writer may not be in Android's activity priority list yet.
                    val raw=fetch(manager,executor,StepsRecord::class.java,range,true)
                    if(raw.isEmpty()) return@withTimeoutOrNull WatchResult()
                    val origin=raw.map {it.metadata.dataOrigin}.distinctBy {it.packageName}.singleOrNull()
                        ?: return@withTimeoutOrNull WatchResult(status="Check source priority")
                    val single=AggregateRecordsRequest.Builder<Long>(range).addAggregationType(type)
                        .addDataOriginsFilter(origin).build()
                    response=execute { manager.aggregate(single,executor,it) }
                    if(response.get(type)==null) {
                        val ordered=raw.sortedBy {it.startTime}
                        if(ordered.any { it.startTime<from || it.endTime>end } ||
                            ordered.zipWithNext().any { (a,b)->b.startTime<a.endTime })
                            return@withTimeoutOrNull WatchResult(status="Unclear interval")
                        return@withTimeoutOrNull WatchResult(listOf(WatchSample(period.end,
                            ordered.sumOf {it.count}.toDouble(),watchSource(origin.packageName))))
                    }
                }
                val steps=response.get(type) ?: return@withTimeoutOrNull WatchResult()
                val sources=response.getDataOrigins(type).orEmpty().map {watchSource(it.packageName)}.sorted()
                return@withTimeoutOrNull WatchResult(listOf(WatchSample(period.end,steps.toDouble(),sources.joinToString(" + ").ifEmpty {"Health Connect"})))
            }
            // Heart rate is exported in batches. The record can begin before the camera
            // starts and end afterwards. Only individual sample times qualify for the set.
            val heartRange=if(metric==WatchMetric.HEART && period.workout)
                TimeInstantRangeFilter.Builder().setStartTime(from.minusSeconds(3600))
                    .setEndTime(minOf(end.plusSeconds(3600),Instant.now())).build() else range
            val raw=when(metric) {
                WatchMetric.HEART -> fetch(manager,executor,HeartRateRecord::class.java,heartRange,period.workout).flatMap { record ->
                    val source=watchSource(record.metadata.dataOrigin.packageName)
                    record.samples.map { WatchSample(it.time.toEpochMilli(),it.beatsPerMinute.toDouble(),source) }
                }
                WatchMetric.OXYGEN -> fetch(manager,executor,OxygenSaturationRecord::class.java,range,period.workout).map {
                    WatchSample(it.time.toEpochMilli(),it.percentage.value,watchSource(it.metadata.dataOrigin.packageName))
                }
                WatchMetric.REST -> fetch(manager,executor,RestingHeartRateRecord::class.java,range,false).map {
                    WatchSample(it.time.toEpochMilli(),it.beatsPerMinute.toDouble(),watchSource(it.metadata.dataOrigin.packageName))
                }
                else -> emptyList()
            }
            WatchResult(watchSamples(raw,period,metric))
        } ?: WatchResult(status="Timed out")
    } catch(e:CancellationException) { throw e }
      catch(e:SecurityException) { WatchResult(status="No access") }
      catch(e:Exception) { WatchResult(status="Read failed") }
}
