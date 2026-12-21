package app.fitzen.nativeandroid

import androidx.compose.animation.*
import androidx.compose.foundation.*
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.ui.*
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.*
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.unit.*
import kotlin.math.*

private fun Long.localDate()=formatDay("yyyyMMdd")

// Mirrors recoveryEstimate in the web client. At most the most recent reading
// per local day contributes, even if several readings were taken that morning.
fun recovery(entries:List<Entry>,goal:Double):Int? {
    val today=day(0).localDate()
    val window=(-29..0).map {day(it).localDate()}.toSet()
    fun baseline(label:String):Double? {
        val values=entries.filter {it.label==label && it.unit!="kcal" && it.date.localDate() in window}
            .distinctBy {it.date.localDate()}
        if(values.size<7) return null
        val current=values.firstOrNull {it.date.localDate()==today}?:return null
        val base=values.filterNot {it===current}.map {it.value}
        val mean=base.average()
        val deviation=sqrt(base.map {(it-mean).pow(2)}.average()).coerceAtLeast(1.0)
        return ((current.value-mean)/deviation).coerceIn(-2.5,2.5)
    }
    val signals=listOfNotNull(baseline("HRV"),baseline("Resting pulse")?.unaryMinus())
    if(signals.isEmpty()) return null
    val sleep=entries.firstOrNull {it.label=="Sleep" && it.unit=="hours" && it.date.localDate()==today}
    val parts=signals+listOfNotNull(sleep?.let {((it.value-goal)/1.5).coerceIn(-2.5,2.5)})
    return (50+20*parts.average()).roundToInt().coerceIn(0,100)
}

@Composable
fun RecoveryPanel(j:Journal) {
    val reading=remember(j.entries.size,j.sleepGoal,day(0).localDate()){recovery(j.entries,j.sleepGoal)}
    var expanded by rememberSaveable {mutableStateOf(false)}
    Column(Modifier.fillMaxWidth().glass(true).clickable {expanded=!expanded}.animateContentSize().padding(18.dp),
        verticalArrangement=Arrangement.spacedBy(9.dp)) {
        Row(verticalAlignment=Alignment.CenterVertically) {
            Label("Recovery estimate",18,white,true,modifier=Modifier.weight(1f))
            Label(reading?.let {"$it / 100"}?:"—",20,white,true)
        }
        if(reading==null) Label("Log HRV or resting pulse on 7 days in the past 30, including today.",14,white)
        else LinearProgressIndicator(progress={reading/100f},modifier=Modifier.fillMaxWidth(),color=orange,trackColor=white.copy(.25f))
        Label(if(expanded)"Hide calculation   −" else "How it works   +",13,Color(0xffffc69e),true)
        if(expanded) Label("Fitzen compares today’s readings with your recent average and includes last night’s sleep against your ${j.sleepGoal} h goal when available. This is a personal trend estimate.",14,white)
    }
}

@Composable
fun MealPanel(j:Journal) {
    var adding by rememberSaveable {mutableStateOf(false)}
    var food by rememberSaveable { mutableStateOf("") }
    var calories by rememberSaveable { mutableStateOf("") }
    var protein by rememberSaveable { mutableStateOf("") }
    val today=day(0).localDate()
    val meals=j.entries.filter {it.unit=="kcal" && !it.workout && it.date.localDate()==today}
    val cal=calories.toIntOrNull()
    val grams=protein.replace(',','.').toDoubleOrNull()
    Column(Modifier.fillMaxWidth().glass().animateContentSize()) {
        Box(Modifier.fillMaxWidth().heightIn(min=170.dp).clip(rounded).background(ink)) {
            Image(painterResource(R.drawable.food),null,Modifier.matchParentSize(),contentScale=ContentScale.Crop)
            Column(Modifier.fillMaxWidth().background(Brush.horizontalGradient(listOf(ink.copy(.93f),ink.copy(.35f))))
                .padding(18.dp),verticalArrangement=Arrangement.spacedBy(5.dp)) {
                Label("Nutrition today",17,white,true)
                Label("${meals.sumOf {it.value.toInt()}} kcal",29,white,true)
                Label("%.1f g protein  ·  %d meals".format(meals.sumOf {it.protein?:0.0},meals.size),13,white)
                TextButton({adding=!adding},Modifier.glass(shape=CircleShape)) {
                    Label(if(adding)"Cancel" else "Add meal  +",14,bold=true)
                }
            }
        }
        if(adding) Column(Modifier.padding(16.dp),verticalArrangement=Arrangement.spacedBy(10.dp)) {
            OutlinedTextField(food,{food=it.take(60)},Modifier.fillMaxWidth(),singleLine=true,label={ Text("Meal name") })
            Row(horizontalArrangement=Arrangement.spacedBy(10.dp)) {
                OutlinedTextField(calories,{calories=it.take(5)},Modifier.weight(1f),singleLine=true,
                    keyboardOptions=KeyboardOptions(keyboardType=KeyboardType.Number),label={ Text("Calories") })
                OutlinedTextField(protein,{protein=it.take(6)},Modifier.weight(1f),singleLine=true,
                    keyboardOptions=KeyboardOptions(keyboardType=KeyboardType.Decimal),label={ Text("Protein (g)") })
            }
            Button({
                j.log(Entry(food.trim(),cal!!.toDouble(),"kcal",System.currentTimeMillis(),false,grams))
                food="";calories="";protein="";adding=false
            },enabled=food.isNotBlank() && cal!=null && cal>0 && grams!=null && grams in 0.0..1000.0) {Text("Save meal")}
        }
    }
}

@Composable
fun CheckIn(j:Journal) {
    var mood by rememberSaveable {mutableIntStateOf(0)}
    var note by rememberSaveable { mutableStateOf("") }
    val moods=listOf("Rough","Low","Okay","Good","Great")
    Panel {
        Label("Daily journal",18,bold=true)
        Label(if(mood==0)"How are you feeling?" else moods[mood-1],14,muted)
        Row(horizontalArrangement=Arrangement.spacedBy(6.dp)) {
            moods.forEachIndexed {i,name->
                Column(Modifier.weight(1f).clip(rounded).background(if(mood==i+1)ink else ice)
                    .clickable {mood=i+1}.padding(vertical=12.dp),horizontalAlignment=Alignment.CenterHorizontally) {
                    Label(name,12,if(mood==i+1) white else ink,true)
                }
            }
        }
        if(mood>0) {
            OutlinedTextField(note,{note=it.take(350)},Modifier.fillMaxWidth(),label={ Text("Notes (optional)") })
            Action("Save check-in") {
                j.log(Entry("Mood · "+moods[mood-1],mood.toDouble(),"/5",System.currentTimeMillis(),false,note=note.trim()))
                mood=0;note=""
            }
        }
    }
}
