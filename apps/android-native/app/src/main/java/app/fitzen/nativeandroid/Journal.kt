package app.fitzen.nativeandroid

import android.content.Context
import androidx.compose.runtime.*
import org.json.JSONArray
import org.json.JSONObject
import java.text.SimpleDateFormat
import java.util.*

data class Move(val id:String, val name:String, val category:String, val summary:String,
                val setup:List<String>, val unit:String, val photo:Int?)
data class Entry(val label:String, val value:Double, val unit:String, val date:Long, val workout:Boolean,val protein:Double?=null,val note:String="",val id:String=UUID.randomUUID().toString(),val carbs:Double?=null,val fat:Double?=null,
    val weightKg:Double?=null) {
    private val loadText get()=weightKg?.let { it.toString().removeSuffix(".0")+" kg" }
    // The shared training_log schema only accepts one numeric measure.
    val syncTitle get()=loadText?.let { label.take(97-it.length)+" · "+it } ?: label
    val amount get() = value.toString().removeSuffix(".0") + " " + unit + (loadText?.let { " × $it" } ?: "")
}
fun Long.formatDay(pattern:String) = SimpleDateFormat(pattern,Locale.getDefault()).format(Date(this))
fun day(offset:Int) = Calendar.getInstance().apply { add(Calendar.DATE,offset) }.timeInMillis
fun JSONArray.strings() = List(length()) { getString(it) }

class Journal(context:Context,val owner:String="",val demo:Boolean=false) {
    private val prefs = if(demo) null else context.getSharedPreferences("journal"+owner, Context.MODE_PRIVATE)
    var weeklyGoal by mutableIntStateOf(prefs?.getInt("weeklyGoal",3)?.coerceIn(1,7) ?: 3)
        private set
    fun changeWeeklyGoal(value:Int) {
        weeklyGoal=value.coerceIn(1,7)
        prefs?.edit()?.putInt("weeklyGoal",weeklyGoal)?.apply()
    }
    var runner by mutableStateOf(prefs?.getString("runner","").orEmpty())
        private set
    fun chooseRunner(value:String) {
        val selection=value.takeIf { it=="male" || it=="female" }.orEmpty()
        if(runner==selection) return
        prefs?.edit()?.putString("runner",selection)?.apply()
        runner=selection
    }
    var showWatch by mutableStateOf(prefs?.getBoolean("homeWatch",false) ?: false)
        private set
    fun homeWatch(value:Boolean) {
        prefs?.edit()?.putBoolean("homeWatch",value)?.apply()
        showWatch=value
    }
    var sleepGoal by mutableStateOf(prefs?.getFloat("sleepGoal",8f)?.toDouble() ?: 8.0)
        private set
    fun adjustGoal(hours:Double) {
        sleepGoal=hours.coerceIn(1.0,24.0)
        prefs?.edit()?.putFloat("sleepGoal",sleepGoal.toFloat())?.apply()
    }
    var name by mutableStateOf(prefs?.getString("name","Athlete") ?: "Athlete")
        private set
    fun rename(value:String) {
        name = value.trim().ifEmpty { "Athlete" }
        prefs?.edit()?.putString("name",name)?.apply()
    }
    val moves = JSONArray(context.assets.open("movements.json").bufferedReader().use { it.readText() }).let { array ->
        List(array.length()) { i ->
            val obj = array.getJSONObject(i)
            val id = obj.getString("id")
            val photo = context.resources.getIdentifier("m_"+id.replace('-','_'),"drawable",context.packageName)
            Move(id,obj.getString("name"),obj.getString("category").replaceFirstChar { it.uppercase() },
                obj.getString("summary"),obj.getJSONArray("setup").strings(),
                when(obj.getString("mode")) { "hold" -> "sec"; "event" -> "attempts"; else -> "reps" },
                photo.takeIf { it != 0 })
        }
    }
    private val saved = JSONArray(prefs?.getString("entries","[]") ?: "[]")
    val entries = mutableStateListOf<Entry>()
    init {
        for(i in saved.length()-1 downTo 0) {
            val o = saved.getJSONObject(i)
            entries.add(Entry(o.getString("label"),o.getDouble("value"),o.getString("unit"),
                o.getLong("date"),o.getBoolean("workout"),o.optDouble("protein").takeIf {it.isFinite()},o.optString("note"),o.optString("id","old-"+i),o.optDouble("carbs").takeIf{it.isFinite()},o.optDouble("fat").takeIf{it.isFinite()},
                o.optDouble("weightKg").takeIf { it.isFinite() && it>0 }))
        }
    }
    fun log(entry:Entry) {
        if(demo) {
            entries.add(0,entry)
            return
        }
        saved.put(JSONObject().put("id",entry.id).put("label",entry.label).put("value",entry.value)
            .put("unit",entry.unit).put("date",entry.date).put("workout",entry.workout).put("protein",entry.protein).put("carbs",entry.carbs).put("fat",entry.fat).put("weightKg",entry.weightKg).put("note",entry.note))
        prefs?.edit()?.putString("entries",saved.toString())?.apply()
        entries.add(0,entry)
    }
}
