package app.fitzen.nativeandroid
import kotlinx.coroutines.launch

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
data class RecoveryFactor(val entry:Entry,val reference:Double,val normalized:Double)
data class RecoveryDetails(val days:Map<String,Int>,val factors:List<RecoveryFactor>) {
    val score=if(factors.isEmpty()) null else (50+20*factors.map {it.normalized}.average()).roundToInt().coerceIn(0,100)
    fun points(factor:RecoveryFactor)=20*factor.normalized/factors.size
}

fun recovery(entries:List<Entry>,goal:Double)=recoveryDetails(entries,goal).score

fun recoveryDetails(entries:List<Entry>,goal:Double):RecoveryDetails {
    val today=day(0).localDate()
    val window=(-29..0).map {day(it).localDate()}.toSet()
    val days=mutableMapOf<String,Int>()
    fun baseline(label:String,direction:Double):RecoveryFactor? {
        val values=entries.filter {it.label==label && it.unit!="kcal" && it.date.localDate() in window}
            .distinctBy {it.date.localDate()}
        days[label]=values.size
        if(values.size<7) return null
        val current=values.firstOrNull {it.date.localDate()==today}?:return null
        val base=values.filterNot {it===current}.map {it.value}
        val mean=base.average()
        val deviation=sqrt(base.map {(it-mean).pow(2)}.average()).coerceAtLeast(1.0)
        return RecoveryFactor(current,mean,direction*((current.value-mean)/deviation).coerceIn(-2.5,2.5))
    }
    val factors=mutableListOf<RecoveryFactor>()
    baseline("HRV",1.0)?.let { factors.add(it) }
    baseline("Resting pulse",-1.0)?.let { factors.add(it) }
    if(factors.isNotEmpty()) {
        val sleep=entries.firstOrNull {it.label=="Sleep" && it.unit=="hours" && it.date.localDate()==today}
        if(sleep!=null) factors.add(RecoveryFactor(sleep,goal,((sleep.value-goal)/1.5).coerceIn(-2.5,2.5)))
    }
    return RecoveryDetails(days,factors)
}

@Composable
fun MealPanel(j:Journal,open:()->Unit) {
    val today=day(0).localDate()
    val meals=j.entries.filter {it.unit=="kcal" && !it.workout && it.date.localDate()==today}
    Column(Modifier.fillMaxWidth().glass().animateContentSize()) {
        Box(Modifier.fillMaxWidth().heightIn(min=170.dp).clip(rounded).background(ink)) {
            Image(painterResource(R.drawable.food),null,Modifier.matchParentSize(),contentScale=ContentScale.Crop)
            Column(Modifier.fillMaxWidth().background(Brush.horizontalGradient(listOf(ink.copy(.93f),ink.copy(.35f))))
                .padding(18.dp),verticalArrangement=Arrangement.spacedBy(5.dp)) {
                Label("Nutrition today",17,white,true)
                Label("${meals.sumOf {it.value.toInt()}} kcal",29,white,true)
                Label("%.1f g protein  ·  %d".format(meals.sumOf {it.protein?:0.0},meals.size)+if(meals.size==1)" meal" else " meals",13,white)
                Label("%.1f g carbs · %.1f g fat logged".format(meals.sumOf{it.carbs?:0.0},meals.sumOf{it.fat?:0.0}),13,white)
                LiquidTextButton(open) {
                    Label("Add meal  +",14,bold=true)
                }
            }
        }
        if(meals.isNotEmpty()) Column(Modifier.padding(16.dp),verticalArrangement=Arrangement.spacedBy(8.dp)) {
            meals.take(3).forEach { meal ->
                Row(verticalAlignment=Alignment.CenterVertically,horizontalArrangement=Arrangement.spacedBy(10.dp)) {
                    Label(meal.date.formatDay("HH:mm"),12,muted)
                    Label(meal.label,14,bold=true,lines=2,modifier=Modifier.weight(1f))
                    Label(meal.amount,14,bold=true)
                }
            }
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
                    .liquidClick {mood=i+1}.padding(vertical=12.dp),horizontalAlignment=Alignment.CenterHorizontally) {
                    Label(name,12,if(mood==i+1) white else ink,true)
                }
            }
        }
        if(mood>0) {
            LiquidOutlinedTextField(note,{note=it.take(350)},Modifier.fillMaxWidth(),label={ Text("Notes (optional)") })
            Action("Save check-in") {
                j.log(Entry("Mood · "+moods[mood-1],mood.toDouble(),"/5",System.currentTimeMillis(),false,note=note.trim()))
                mood=0;note=""
            }
        }
    }
}

@Composable
internal fun MealPhoto(code:String?,select:(String)->Unit){
    val context=androidx.compose.ui.platform.LocalContext.current
    var status by remember{mutableStateOf("")}
    var choices by remember{mutableStateOf(emptyList<String>())}
    val scope=rememberCoroutineScope()
    val capture=androidx.activity.compose.rememberLauncherForActivityResult(
        androidx.activity.result.contract.ActivityResultContracts.TakePicturePreview()
    ){ bitmap->
        if(bitmap!=null){
            choices=emptyList()
            status="Checking this photo on your phone…"
            val labeler=com.google.mlkit.vision.label.ImageLabeling.getClient(
                com.google.mlkit.vision.label.defaults.ImageLabelerOptions.DEFAULT_OPTIONS)
            labeler.process(com.google.mlkit.vision.common.InputImage.fromBitmap(bitmap,0))
                .addOnSuccessListener{labels->
                    scope.launch{
                        choices=labels.take(8).map{it.text}.filter{
                            runCatching{code!=null && lookupFood(code,it,1.0).has("calories")}.getOrDefault(false)
                        }.distinct().take(4)
                        status=if(choices.isEmpty())"No clear food match. Type the name and portion." else "Select a food, check the portion and estimate."
                    }
                }
                .addOnFailureListener{status="Photo unavailable. Enter the food and portion."}
                .addOnCompleteListener{labeler.close()}
        }
    }
    fun take(){runCatching{capture.launch(null)}.onFailure{status="Camera unavailable. Type a description instead."}}
    val permission=androidx.activity.compose.rememberLauncherForActivityResult(
        androidx.activity.result.contract.ActivityResultContracts.RequestPermission()
    ){if(it)take() else status="Camera permission is needed for a meal photo."}
    LiquidTextButton({
        if(context.checkSelfPermission(android.Manifest.permission.CAMERA)==android.content.pm.PackageManager.PERMISSION_GRANTED)take()
        else permission.launch(android.Manifest.permission.CAMERA)
    }){Text("Photograph meal")}
    if(status.isNotBlank())Label(status,13,muted)
    choices.forEach{food->LiquidTextButton({select(food)}){Text(food)}}
}
