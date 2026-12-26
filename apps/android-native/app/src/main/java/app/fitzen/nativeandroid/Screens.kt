package app.fitzen.nativeandroid

import androidx.compose.animation.*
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
import androidx.compose.ui.semantics.*
import androidx.compose.ui.draw.clip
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

fun LazyListScope.library(j:Journal,query:String,category:String,search:(String)->Unit,filter:(String)->Unit,open:(String)->Unit) {
    val moves=j.moves.filter { (category=="All"||it.category==category)&&it.name.contains(query.trim(),true) }
    item {
        Column(verticalArrangement=Arrangement.spacedBy(12.dp)) {
            Label("Train",32,bold=true)
            LiquidOutlinedTextField(query,search,Modifier.fillMaxWidth(),singleLine=true,
                placeholder={ Label("Search ${j.moves.size} movements",15,muted) },shape=CircleShape)
            LazyRow(horizontalArrangement=Arrangement.spacedBy(6.dp)) {
                items(listOf("All")+j.moves.map { it.category }.distinct()) { tag ->
                    LiquidFilterChip(category==tag,{filter(tag)},{Label(tag,13,bold=true)},shape=CircleShape)
                }
            }
            if(moves.isEmpty()) Label("No movements found. Try another search.")
        }
    }
    items(moves,key={it.id}) { move ->
        Row(Modifier.animateItem().fillMaxWidth().glass().liquidClick {open(move.id)}.padding(10.dp),
            verticalAlignment=Alignment.CenterVertically) {
            Image(painterResource(move.photo?:R.drawable.strength),null,
                Modifier.size(74.dp).clip(RoundedCornerShape(16.dp)).background(white),contentScale=ContentScale.Fit)
            Spacer(Modifier.width(14.dp))
            Column(Modifier.weight(1f)) {
                Label(move.name,16,bold=true)
                Label(move.category+"  ·  "+move.unit,13,muted)
            }
            Icon(Icons.Default.ArrowForward,null,Modifier.size(38.dp).background(ice,CircleShape).padding(9.dp),tint=ink)
        }
    }
}

fun LazyListScope.history(entries:List<Entry>) {
    items(entries) { entry ->
        Panel {
            Label(entry.date.formatDay("EEE, d MMM yyyy  ·  HH:mm"),12,muted)
            Label(entry.label,16,bold=true)
            Label(entry.amount,18,bold=true)
            if(entry.unit=="kcal") {
                Label(listOfNotNull(entry.protein?.let {"$it g protein"},entry.carbs?.let {"$it g carbs"},
                    entry.fat?.let {"$it g fat"}).joinToString("  ·  "),13,muted)
            }
            if(entry.note.isNotEmpty()) Label(entry.note,14,muted,lines=30)
        }
    }
}

fun LazyListScope.reports(j:Journal, measured:List<Assessment>,invalid:Int,show:(Assessment)->Unit, train:()->Unit) {
    val workouts=j.entries.filter { it.workout }
    item { Label("Reports",32,bold=true) }
    if(invalid>0) item { Panel(cream) {
        Label("$invalid local reports could not be authenticated. They have been excluded.",14,bold=true)
    } }
    item {
        Panel(ink) {
            Label(if(j.demo) "Sample assessments" else "Camera assessments",16,white,true)
            Label(if(j.demo) "${measured.size} motion replays" else "${measured.count { it.comparable }} comparable",30,white,true)
            if(!j.demo) Label("${measured.size} attempts  ·  ${measured.count { !it.comparable }} for review or practice",14,white)
            LiquidButton(train,colors=ButtonDefaults.buttonColors(containerColor=white)) { Label(if(j.demo)"Explore exercises" else "Start assessment",14,bold=true) }
        }
    }
    item { Coaching(measured) }
    items(measured,key={it.id}) { a -> ReportCard(a) { show(a) } }
    item {
        Panel(ink) {
            Label("Training history",16,white,true)
            Label("Manual entries",13,white)
            Label(if(workouts.size==1) "1 set" else "${workouts.size} sets",36,white,true)
            Label("${workouts.map { it.label }.distinct().size} movements   ·   ${workouts.sumOf { if(it.unit=="reps") it.value.toInt() else 0 }} reps",15,white)
            val volume=workouts.filter { it.unit=="reps" }.sumOf { it.value*(it.weightKg?:0.0) }
            if(volume>0) Label("%.2f kg lifted · reps × added weight".format(volume),14,white)
        }
    }
    item { Action("Log a workout",train) }
    history(workouts)
}

fun LazyListScope.health(j:Journal,measured:List<Assessment>,meal:()->Unit,open:(Int)->Unit) {
    item {
        Row(Modifier.fillMaxWidth(),verticalAlignment=Alignment.CenterVertically) {
            Label("Health",32,bold=true,modifier=Modifier.weight(1f))
            LiquidButton(meal) { Text("Track meal") }
        }
        Label(day(0).formatDay("EEEE, MMMM d"),14,muted)
    }
    item { RecoveryPanel(j,open) }
    if(j.entries.isNotEmpty() || measured.isNotEmpty()) item { DayTrace(j,measured) }
    item { Label("Body readings",20,bold=true) }
    item { VitalGrid(j,open) }
    item { WaterLog(j) {open(4)} }
    item { if(j.demo) DemoWatch() else Watch(j) }
    item { MealPanel(j,meal) }
    item { CheckIn(j) }
    item { Label("Reading history",20,bold=true) }
    history(j.entries.filterNot { it.workout })
}

@Composable
fun Profile(j:Journal) {
    var name by rememberSaveable { mutableStateOf(j.name) }
    Column(verticalArrangement=Arrangement.spacedBy(16.dp)) {
        Panel {
            Label("Display name",17,bold=true)
            LiquidOutlinedTextField(name,{name=it.take(35)},singleLine=true,shape=rounded)
            if(j.name!=name) Action("Save name") { j.rename(name);name=j.name }
        }
        Panel { GoalControl(j.weeklyGoal,j::changeWeeklyGoal) }
        if(j.owner.isBlank()) Panel {
            Label("Runner photos",17,bold=true)
            RunnerChoice(j.runner,j::chooseRunner)
        }
        Panel {
            Label("Sleep goal",17,bold=true)
            Row(Modifier.fillMaxWidth(),horizontalArrangement=Arrangement.SpaceBetween,verticalAlignment=Alignment.CenterVertically) {
                LiquidIconButton({j.adjustGoal(j.sleepGoal-.5)},Modifier.semantics { contentDescription="Decrease sleep goal" },tint=ice) {Label("−",22)}
                Label("${j.sleepGoal} hours",20,bold=true)
                LiquidIconButton({j.adjustGoal(j.sleepGoal+.5)},Modifier.semantics { contentDescription="Increase sleep goal" },tint=ice) {Label("+",22)}
            }
        }
    }
}

@Composable
fun DeviceInfo() {
    Panel(ice) {
        Label("On this device",18,bold=true)
        Label("Guest records stay local. Signed-in assessments and supported readings sync to your account. Removing the app clears local copies.")
        Label("Fitzen Native",12,muted)
    }
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun LogSheet(move:Move?,metric:Metric?,close:()->Unit,save:(Entry)->Unit,camera:(Move)->Unit,previous:Entry?=null) {
    var input by rememberSaveable { mutableStateOf("") }
    var load by rememberSaveable { mutableStateOf("") }
    val normalized=load.trim().replace(',','.')
    val kg=normalized.toDoubleOrNull()
    val weightValid=normalized.isEmpty() || (normalized.matches(Regex("[0-9]*[.]?[0-9]+")) && kg!=null && kg.isFinite() && kg in 0.0..99999.0)
    val title=move?.name?:metric!!.title
    val unit=move?.unit?:metric!!.unit
    val number=input.replace(',','.').toDoubleOrNull()
    val valid=weightValid && number!=null && number>0 && number<=(metric?.max?:99999.0) && (move==null || number%1==0.0)
    ModalBottomSheet(onDismissRequest=close,sheetState=rememberModalBottomSheetState(skipPartiallyExpanded=true),containerColor=Color(0xf0f8fafc),shape=RoundedCornerShape(topStart=34.dp,topEnd=34.dp)) {
        Column(Modifier.fillMaxWidth().glass().verticalScroll(rememberScrollState()).padding(22.dp),
            verticalArrangement=Arrangement.spacedBy(14.dp)) {
            Label(title,26,bold=true)
            move?.let {
                it.photo?.let { p -> Image(painterResource(p),title,
                    Modifier.fillMaxWidth().height(165.dp).clip(rounded),contentScale=ContentScale.Fit) }
                val exercise=it
                val demo=LocalTour.current?.active==true
                if(!demo || exercise.id in battery) LiquidButton({camera(exercise)},Modifier.fillMaxWidth().heightIn(min=54.dp),
                    colors=ButtonDefaults.buttonColors(containerColor=ink)) {
                    Icon(Icons.Default.PlayArrow,null,tint=orange)
                    Label(if(demo) "View sample assessment" else "Start camera assessment",15,white,true)
                }
                Label(if(demo) "Camera access is off in demo mode. You can try the manual log below." else "Up to 2 minutes  ·  Saves a joint replay on this device. No video is saved.",12,muted)
                Label(it.summary,16)
                it.setup.forEachIndexed { i,s -> Label("${i+1}. $s",14,muted) }
            }
            if(move!=null) {
                Label(if(LocalTour.current?.active==true)"Try logging a set" else "Or log a manual set",15,bold=true)
                if(previous!=null) {
                    LiquidTextButton({
                        input=previous.value.toInt().toString()
                        load=previous.weightKg?.toString()?.removeSuffix(".0") ?: ""
                    }) { Label("Use last set · "+previous.amount,14,bold=true) }
                }
                SetDial(input,unit) { input=it }
            }
            if(metric?.title=="Water") Pour(input) {input=it}
            if(metric?.title=="Water") Row(horizontalArrangement=Arrangement.spacedBy(8.dp)) {
                listOf(150,250,500).forEach { n ->
                    LiquidFilterChip(input==n.toString(),{input=n.toString()},{Label("$n ml")},shape=CircleShape)
                }
            }
            LiquidOutlinedTextField(input,{input=it},Modifier.fillMaxWidth(),singleLine=true,
                label={ Text("Enter $unit") },shape=rounded,
                keyboardOptions=KeyboardOptions(keyboardType=if(move==null)KeyboardType.Decimal else KeyboardType.Number))
            if(move!=null) {
                LiquidOutlinedTextField(load,{ load=it },singleLine=true,
                    label={ Text("Added weight (kg)") },placeholder={Text("Optional")},shape=rounded,
                    keyboardOptions=KeyboardOptions(keyboardType=KeyboardType.Decimal))
                if(!weightValid) Label("Enter a weight from 0 to 99999 kg.",13,Color(0xffa13217))
                else if(valid && kg!=null && kg>0 && unit=="reps")
                    Label("%.2f kg lifted this set".format(number!!*kg),14,bold=true)
                else Label("Leave blank for a set without added weight.",13,muted)
            }
            if(input.isNotBlank()&&!valid && weightValid) Label("Enter a positive "+(if(move==null)"value up to ${metric!!.max}" else "whole number up to 99999"),13,muted)
            LiquidButton({if(valid) save(Entry(title,number!!,unit,System.currentTimeMillis(),move!=null,weightKg=kg?.takeIf { it>0 }))},
                Modifier.fillMaxWidth().heightIn(min=52.dp),enabled=valid) {
                Text(if(move!=null)"Save set" else "Save reading")
            }
        }
    }
}
