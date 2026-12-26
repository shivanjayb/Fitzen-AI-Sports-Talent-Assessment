package app.fitzen.nativeandroid

import androidx.compose.foundation.*
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.ui.*
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.unit.dp
import com.dokar.quickjs.QuickJs
import kotlinx.coroutines.*
import org.json.JSONObject

private fun String.quantity()=trim().replace(',','.').toDoubleOrNull()?.takeIf { it in 0.0..1000.0 }

internal suspend fun lookupFood(code:String,query:String,factor:Double)=withContext(Dispatchers.Default) {
    QuickJs.create(Dispatchers.IO).use { js ->
        JSONObject(js.evaluate<String>(code+"\n;Foods.lookup("+JSONObject.quote(query)+",$factor)"))
    }
}

@Composable
@OptIn(ExperimentalMaterial3Api::class)
fun MealSheet(j:Journal,close:()->Unit,save:(Entry)->Unit) {
    val recent=remember(j.entries.size) {
        j.entries.asSequence().filter { !it.workout && it.unit=="kcal" && it.protein!=null }
            .distinctBy { it.label.lowercase() }.take(6).toList()
    }
    ModalBottomSheet(onDismissRequest=close,sheetState=rememberModalBottomSheetState(skipPartiallyExpanded=true),
        containerColor=white) {
        Column(Modifier.fillMaxWidth().verticalScroll(rememberScrollState()).imePadding()) {
            MealEditor(recent,save)
        }
    }
}

@Composable
fun MealEditor(recent:List<Entry> = emptyList(),save:(Entry)->Unit) {
    var food by rememberSaveable { mutableStateOf("") }
    var factor by rememberSaveable { mutableDoubleStateOf(1.0) }
    var manual by rememberSaveable { mutableStateOf(false) }
    var calories by rememberSaveable { mutableStateOf("") }
    var protein by rememberSaveable { mutableStateOf("") }
    var carbs by rememberSaveable { mutableStateOf("") }
    var fat by rememberSaveable { mutableStateOf("") }
    val context=LocalContext.current
    val code by produceState<String?>(null,context) {
        value=withContext(Dispatchers.IO) {
            runCatching { context.assets.open("foods.js").bufferedReader().use { it.readText() } }.getOrDefault("")
        }
    }
    val query=food.trim()
    // Discard the previous result immediately, even while a new lookup is pending.
    var result by remember(query,factor,manual,code) { mutableStateOf<JSONObject?>(null) }
    LaunchedEffect(query,factor,manual,code) {
        val script=code ?: return@LaunchedEffect
        if(manual || query.isEmpty()) return@LaunchedEffect
        delay(220)
        result=try { lookupFood(script,query,factor) }
        catch(e:CancellationException) { throw e }
        catch(e:Exception) { JSONObject().put("error","Search unavailable. Enter label values.") }
    }
    val match=result?.takeIf { it.has("calories") }
    val kcal=if(manual) calories.toIntOrNull() else match?.getInt("calories")
    val p=if(manual) protein.quantity() else match?.getDouble("protein")
    val c=if(manual) carbs.quantity() else match?.getDouble("carbs")
    val f=if(manual) fat.quantity() else match?.getDouble("fat")
    val valid=query.isNotEmpty() && kcal!=null && kcal in 1..10000 && p!=null &&
        (!manual || ((carbs.isBlank() || c!=null) && (fat.isBlank() || f!=null)))
    fun search(value:String) {
        manual=false
        factor=1.0
        food=value
    }
    Column(Modifier.padding(16.dp),verticalArrangement=Arrangement.spacedBy(10.dp)) {
        Label(if(manual) "Nutrition label" else "Find a food",19,bold=true)
        LiquidOutlinedTextField(food,{if(manual) food=it else search(it)},singleLine=true,
            label={Text("Meal name")},placeholder={Text("2 roti and dal")})
        if(!manual) {
            val options=result?.optJSONArray("suggestions")
            if(query.isEmpty()) {
                if(recent.isNotEmpty()) {
                    Label("Recent meals · tap to reuse",13,muted,true)
                    Row(Modifier.horizontalScroll(rememberScrollState()),horizontalArrangement=Arrangement.spacedBy(8.dp)) {
                        recent.forEach { meal ->
                            Column(Modifier.widthIn(max=208.dp).glass(tint=ice).liquidClick {
                                food=meal.label
                                calories=meal.value.toInt().toString()
                                protein=meal.protein.toString()
                                fat=meal.fat?.toString().orEmpty()
                                carbs=meal.carbs?.toString().orEmpty()
                                manual=true
                            }.padding(14.dp)) {
                                Label(meal.label,14,bold=true,lines=2)
                                Label(meal.amount,13,muted)
                            }
                        }
                    }
                }
                Label("Type a name, count or weight. Combine foods with “and”.",13,muted)
                Row(Modifier.horizontalScroll(rememberScrollState()),horizontalArrangement=Arrangement.spacedBy(6.dp)) {
                    listOf("Roti","Dal","2 eggs","100 g paneer","Banana").forEach { name ->
                        LiquidFilterChip(false,{search(name)},{Label(name,13,bold=true)})
                    }
                }
            } else if(result==null) Label("Looking up food…",13,muted)
            if(match!=null) {
                Column(Modifier.fillMaxWidth().glass(true).padding(16.dp),verticalArrangement=Arrangement.spacedBy(5.dp)) {
                    Label("Estimated · "+match.getString("portions"),14,white,true)
                    Label("$kcal kcal",28,white,true)
                    Label("$p g protein  ·  $c g carbs  ·  $f g fat",14,white)
                    if(match.optString("note").isNotBlank()) Label(match.getString("note"),12,white)
                }
                Label("Portion multiplier",13,muted,true)
                Row(Modifier.horizontalScroll(rememberScrollState()),horizontalArrangement=Arrangement.spacedBy(5.dp)) {
                    listOf(.5,1.0,1.5,2.0).forEach { n ->
                        LiquidFilterChip(n==factor,{factor=n},{ Label(n.toString().removeSuffix(".0")+"×",13,bold=true) })
                    }
                }
            } else if(result!=null) Label(result!!.optString("error"),13,muted)
            if(options!=null && options.length()>0 && (match==null || options.length()>1)) {
                if(match!=null) Label("Other matches · per standard serving",12,muted)
                Row(Modifier.horizontalScroll(rememberScrollState()),horizontalArrangement=Arrangement.spacedBy(6.dp)) {
                    repeat(options.length()) { index ->
                        val option=options.getJSONObject(index)
                        if(match!=null && option.getString("text").equals(query,ignoreCase=true)) return@repeat
                        Column(Modifier.glass(tint=ice).liquidClick {search(option.getString("text"))}.padding(14.dp)) {
                            Label(option.getString("label"),14,bold=true)
                            Label(option.getString("serving")+" · "+option.getInt("calories")+" kcal",12,muted)
                        }
                    }
                }
            }
        } else {
            Row(horizontalArrangement=Arrangement.spacedBy(8.dp)) {
                NutrientField("Calories",calories,{calories=it},Modifier.weight(1f),true)
                NutrientField("Protein (g)",protein,{protein=it},Modifier.weight(1f))
            }
            Row(horizontalArrangement=Arrangement.spacedBy(8.dp)) {
                NutrientField("Carbs g",carbs,{carbs=it},Modifier.weight(1f))
                NutrientField("Fat g",fat,{fat=it},Modifier.weight(1f))
            }
            Label("Enter calories and protein. Carbs and fat are optional.",13,muted)
        }
        LiquidButton({
            if(valid) {
                val note=if(manual) "" else listOf("Estimated · "+match!!.getString("portions"),
                    match.optString("note")).filter { it.isNotBlank() }.joinToString(" · ")
                val title=if(manual || factor==1.0) query else factor.toString().removeSuffix(".0")+"× ("+query+")"
                save(Entry(title,kcal!!.toDouble(),"kcal",System.currentTimeMillis(),false,p,
                    note=note,carbs=c,fat=f))
            }
        },Modifier.fillMaxWidth(),enabled=valid) { Text("Save meal") }
        LiquidTextButton({
            if(!manual && match!=null) {
                calories=kcal.toString()
                protein=p.toString()
                carbs=c.toString()
                fat=f.toString()
            } else if(!manual) {
                calories="";protein="";carbs="";fat=""
            }
            manual=!manual
        }) { Text(if(manual) "Search by name" else if(match!=null) "Edit nutrition" else "Enter manually") }
        if(LocalTour.current?.active!=true) MealPhoto(code) { search(it) }
    }
}

@Composable
private fun NutrientField(title:String,value:String,edit:(String)->Unit,modifier:Modifier,whole:Boolean=false) {
    LiquidOutlinedTextField(value,edit,modifier,singleLine=true,label={ Text(title) },
        keyboardOptions=KeyboardOptions(keyboardType=if(whole) KeyboardType.Number else KeyboardType.Decimal))
}
