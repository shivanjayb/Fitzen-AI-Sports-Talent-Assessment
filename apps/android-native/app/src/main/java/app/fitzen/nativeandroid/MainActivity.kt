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
import androidx.compose.ui.semantics.*
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.ui.*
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
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import androidx.compose.ui.platform.LocalContext
import java.util.Calendar

import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.BackHandler
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge

val ink = Color(0xFF151C26)
val orange = Color(0xFFFF6929)
val muted = Color(0xFF555F6C)
val cream = Color(0xFFFFE7D6)
val ice = Color(0xFFE5EFFA)
val white = Color.White
val rounded = RoundedCornerShape(24.dp)
@OptIn(androidx.compose.ui.text.ExperimentalTextApi::class)
val manrope = if(android.os.Build.VERSION.SDK_INT>=26) FontFamily(
    Font(R.font.manrope, FontWeight.Normal, variationSettings=FontVariation.Settings(FontVariation.weight(490))),
    Font(R.font.manrope, FontWeight.Bold, variationSettings=FontVariation.Settings(FontVariation.weight(750)))
) else FontFamily.SansSerif
class MainActivity : ComponentActivity() {
    private var resumeVersion by mutableIntStateOf(0)
    override fun onResume() {
        super.onResume()
        resumeVersion++
    }
    private lateinit var account:Account
    private val work= kotlinx.coroutines.CoroutineScope(kotlinx.coroutines.SupervisorJob()+Dispatchers.Main.immediate)
    override fun onNewIntent(intent:android.content.Intent){
        super.onNewIntent(intent)
        account.callback(intent.data)
    }
    override fun onDestroy(){work.coroutineContext[kotlinx.coroutines.Job]?.cancel();super.onDestroy()}
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        enableEdgeToEdge(
            statusBarStyle=androidx.activity.SystemBarStyle.light(android.graphics.Color.TRANSPARENT,android.graphics.Color.DKGRAY),
            navigationBarStyle=androidx.activity.SystemBarStyle.light(android.graphics.Color.TRANSPARENT,android.graphics.Color.DKGRAY)
        )
        account=Account(applicationContext,work)
        account.callback(intent.data)
        setContent {
            MaterialTheme(colorScheme = lightColorScheme(primary=ink, surface=white, onSurface=ink)) {
                ProvideAppearance {
                    ProvideTextStyle(LocalTextStyle.current.copy(fontFamily=manrope,color=Color.Unspecified)) {
                        key(account.owner) {
                            FitzenRoot(remember { Journal(this@MainActivity,account.owner) },account,resumeVersion)
                        }
                    }
                }
            }
        }
    }
}

@Composable
fun Label(value:String, size:Int=14, color:Color=ink, bold:Boolean=false, lines:Int=8, modifier:Modifier=Modifier) {
    Text(value,modifier,color,fontSize=size.sp,fontFamily=manrope,
        fontWeight=if(bold) FontWeight.Bold else FontWeight.Normal,
        letterSpacing=(-size*.035).sp,lineHeight=(size*1.28).sp,maxLines=lines,overflow=TextOverflow.Ellipsis)
}

@Composable
fun Panel(color:Color=white, content:@Composable ColumnScope.()->Unit) {
    val style=when(color) {
        white -> Modifier.glass()
        ink -> Modifier.glass(true)
        else -> Modifier.glass(tint=color)
    }
    Column(Modifier.fillMaxWidth().then(style).padding(19.dp),
        verticalArrangement=Arrangement.spacedBy(11.dp),content=content)
}

@Composable
fun Action(label:String, click:()->Unit) {
    LiquidButton(onClick=click, colors=ButtonDefaults.buttonColors(containerColor=ink)) {
        Label(label,14,white,true)
    }
}

private val tabs = listOf("Home" to Icons.Default.Home,"Train" to Icons.Default.PlayArrow,
    "Reports" to Icons.Default.DateRange,"Health" to Icons.Default.Favorite,"Profile" to Icons.Default.Person)

@Composable
fun Fitzen(j:Journal,account:Account?,resumeVersion:Int) {
    CompositionLocalProvider(LocalRunner provides j.runner,LocalWatchEnabled provides j.showWatch) { FitzenContent(j,account,resumeVersion) }
}

@Composable
private fun FitzenContent(j:Journal,account:Account?,resumeVersion:Int) {
    check((account==null)==j.demo)
    val tour=LocalTour.current
    var page by rememberSaveable { mutableIntStateOf(0) }
    var move by rememberSaveable { mutableStateOf<String?>(null) }
    val context=LocalContext.current
    val store=remember { if(j.demo) null else AssessmentStore(context,j.owner) }
    var history by remember { mutableStateOf(emptyList<Assessment>()) }
    var excluded by remember { mutableIntStateOf(0) }
    var pending by remember { mutableStateOf<Assessment?>(null) }
    var result by remember { mutableStateOf<Assessment?>(null) }
    var capture by remember { mutableStateOf<Move?>(null) }
    var saveFailed by remember { mutableStateOf(false) }
    LaunchedEffect(pending) {
        if(store==null) {
            history=withContext(Dispatchers.IO) { demoAssessments(context) }
            return@LaunchedEffect
        }
        val next=pending
        val (loaded,invalid)=withContext(Dispatchers.IO) {
            if(next!=null) runCatching { store.save(next) }
            store.load()
        }
        excluded=invalid
        history=loaded
        if(next!=null) {
            saveFailed=loaded.none { it.id==next.id }
            result=next
            pending=null
        }
    }
    LaunchedEffect(history,j.entries.size,resumeVersion){account?.sync(j,history)}
    var mealOpen by rememberSaveable { mutableStateOf(false) }
    var metric by rememberSaveable { mutableIntStateOf(-1) }
    var query by rememberSaveable { mutableStateOf("") }
    var category by rememberSaveable { mutableStateOf("All") }
    val states = tabs.map { rememberLazyListState() }
    val scope = rememberCoroutineScope()
    val snack = remember { SnackbarHostState() }
    val tick=rememberTick()
    val save:(Entry)->Unit = {
        j.log(it)
        mealOpen=false
        move=null
        metric=-1
        tick()
        scope.launch {
            snack.currentSnackbarData?.dismiss()
            snack.showSnackbar(if(j.demo) "Demo only · ${it.amount} added" else "${it.label} · ${it.amount} saved on this device")
        }
    }
    val camera=capture
    val showing=result
    val view=androidx.compose.ui.platform.LocalView.current
    val window=(context as? ComponentActivity)?.window
    if(window!=null) SideEffect {
        val bars=androidx.core.view.WindowCompat.getInsetsController(window,view)
        bars.isAppearanceLightStatusBars=camera==null && pending==null
        bars.isAppearanceLightNavigationBars=camera==null && pending==null
    }
    if(camera!=null) {
        Capture(camera,{capture=null; move=camera.id}) { completed ->
            capture=null
            pending=completed
            page=2
        }
        return
    }
    if(pending!=null) {
        Box(Modifier.fillMaxSize().background(ink),contentAlignment=Alignment.Center) {
            Orbit()
        }
        return
    }
    if(showing!=null) {
        val previous=history.firstOrNull { it.exercise==showing.exercise && it.date<showing.date && it.comparable && it.unit==showing.unit }
        key(showing.id) { ResultPage(showing,previous,saveFailed,{result=null;page=2},{
            if(j.demo) result=history[(history.indexOf(showing)+1)%history.size]
            else {
                capture=j.moves.find {it.id==showing.exercise}
                result=null
            }
        },account) }
        return
    }
    BackHandler(page!=0 && move==null && metric<0 && !mealOpen) { page=0 }
    Column(Modifier.fillMaxSize().sky(page)
        .safeDrawingPadding()) {
        Box(Modifier.weight(1f).fillMaxWidth(),contentAlignment=Alignment.TopCenter) {
            AnimatedContent(page,transitionSpec={
                (fadeIn(tween(270))+scaleIn(tween(330),initialScale=.963f)+slideInHorizontally(tween(330)) { if(targetState>initialState) it/10 else -it/10 })
                    .togetherWith(fadeOut(tween(130))+scaleOut(tween(175),targetScale=.97f))
            },label="Screen") { index ->
                LazyColumn(Modifier.widthIn(max=760.dp).fillMaxSize(),state=states[index],
                    contentPadding=PaddingValues(16.dp,8.dp,16.dp,12.dp),
                    verticalArrangement=Arrangement.spacedBy(14.dp)) {
                    item {
                        Row(verticalAlignment=Alignment.CenterVertically) {
                            Image(painterResource(R.drawable.logo),null,Modifier.size(28.dp))
                            Label(" fitzen",24,bold=true)
                            Spacer(Modifier.weight(1f))
                            if(!j.demo && tour!=null && index==0) {
                                LiquidTextButton(tour.enter) { Label("Demo",13,bold=true) }
                                Spacer(Modifier.width(6.dp))
                            }
                            LiquidIconButton({page=1;scope.launch { states[1].scrollToItem(0) }}) {
                                Icon(Icons.Default.Search,"Find a movement")
                            }
                            Spacer(Modifier.width(8.dp))
                            LiquidIconButton({page=4;scope.launch { states[4].scrollToItem(0) }},Modifier.semantics { contentDescription="Open profile settings" },dark=true) {
                                Label(j.name.take(1).uppercase(),17,white,true)
                            }
                        }
                    }
                    when(index) {
                        0 -> home(j,{move=it},{metric=it},{page=it},history,{saveFailed=false;result=it},resumeVersion)
                        1 -> library(j,query,category,{query=it},{category=it}) { move=it }
                        2 -> {
                            reports(j,history,excluded,{saveFailed=false;result=it}) {page=1}
                            if(account!=null && account.manual.isNotEmpty()){
                              item{Label("Other devices · manual log",18,bold=true)}
                              items(account.manual.size){i->val r=account.manual[i];Panel{
                                Label(r.optString("title")+" · "+r.optString("amount")+" "+r.optString("unit"),bold=true)
                                Label(r.optString("recorded_at").take(10))
                              }}
                            }
                            if(account!=null && account.remote.isNotEmpty()){
                              item { Label("From your account",20,bold=true) }
                              items(account.remote.size){i->val row=account.remote[i];ReportCard(row){saveFailed=false;result=row}}
                            }
                        }
                        3 -> {
                            health(j,history,{mealOpen=true}) {metric=it}
                            if(account!=null && account.wellness.isNotEmpty()){
                                item{Label("Account readings",20,bold=true)}
                                items(account.wellness.size){i->
                                  val row=account.wellness[i]
                                  val values=row.getJSONObject("values")
                                  Panel{Label(row.getString("recorded_on")+" · "+row.getString("title"),bold=true)
                                  Label(values.keys().asSequence().joinToString(" · "){it+" "+values.get(it)})}
                                }
                            }
                        }
                        4 -> item {
                            // Keep unsent account and coaching inputs composed while scrolling.
                            Column(verticalArrangement=Arrangement.spacedBy(14.dp)) {
                                Label("Profile",32,bold=true)
                                if(j.demo) Panel(cream) {
                                    Label("Sample profile",17,bold=true)
                                    Label("Try changing goals or logging a set. Your demo changes disappear when you exit.")
                                } else {
                                    if(tour!=null) LiquidButton(tour.enter,Modifier.fillMaxWidth()) { Text("Explore Demo") }
                                    AppearancePanel()
                                }
                                Profile(j)
                                if(account!=null) {
                                    AccountPanel(account,j,history)
                                    DeviceInfo()
                                }
                            }
                        }
                    }
                }
            }
        }
        Column(Modifier.align(Alignment.CenterHorizontally).widthIn(max=520.dp).padding(12.dp,6.dp,12.dp,10.dp)) {
            SnackbarHost(snack)
            GlassDock(tabs,page) { destination ->
                if(page==destination) scope.launch { states[destination].animateScrollToItem(0) }
                page=destination
            }
        }
    }
    if(mealOpen) MealSheet(j,{mealOpen=false},save)
    val selected=j.moves.find { it.id==move }
    if(selected!=null || metric>=0) {
        key(move,metric) { LogSheet(selected,metrics.getOrNull(metric),{move=null;metric=-1},save,{ exercise ->
            if(j.demo) result=history.find {it.exercise==exercise.id} else capture=exercise
            move=null
        },
            previous=selected?.let { exercise -> j.entries.firstOrNull {
                it.workout && it.label==exercise.name && it.unit==exercise.unit
            } }) }
    }
}
