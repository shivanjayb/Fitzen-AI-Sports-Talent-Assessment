package app.fitzen.nativeandroid

import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.rememberScrollState
import androidx.compose.material3.Text
import androidx.compose.runtime.*
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import java.util.Calendar

private val men=intArrayOf(R.drawable.runner_sprint,R.drawable.runner_sunrise,R.drawable.runner_coast)
private val women=intArrayOf(R.drawable.run,R.drawable.runner_stride)
private val mixed=intArrayOf(women[0],men[0],women[1],men[1],men[2])

fun runnerPhoto(sex:String,dayIndex:Int):Int {
    val gallery=when(sex) { "male" -> men; "female" -> women; else -> mixed }
    return gallery[dayIndex.mod(gallery.size)]
}

val LocalRunner=staticCompositionLocalOf { "" }

fun dayIndex(date:Long):Int {
    val zone=Calendar.getInstance().timeZone
    return ((date+zone.getOffset(date))/86400000L).toInt()
}

@Composable
fun RunnerChoice(value:String,choose:(String)->Unit) {
    Row(Modifier.horizontalScroll(rememberScrollState()),horizontalArrangement=Arrangement.spacedBy(6.dp)) {
        listOf("" to "Mixed","male" to "Men","female" to "Women").forEach { (key,title) ->
            LiquidFilterChip(key==value,{choose(key)},{Label(title,14,bold=true)})
        }
    }
}

@Composable
fun AccountRunner(account:Account,j:Journal) {
    val sex=account.profile.optString("sex").takeIf { it=="male" || it=="female" }.orEmpty()
    var choice by rememberSaveable(sex) { mutableStateOf(sex) }
    Label("Profile sex",16,bold=true)
    Label("Sets your runner photos. Mixed leaves sex unspecified.",13,muted)
    RunnerChoice(choice) { choice=it }
    if(choice!=sex) LiquidButton({account.updateSex(j,choice)},enabled=!account.busy) { Text("Save selection") }
}
