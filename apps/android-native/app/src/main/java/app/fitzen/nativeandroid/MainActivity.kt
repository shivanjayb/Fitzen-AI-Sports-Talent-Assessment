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
        enableEdgeToEdge()
        account=Account(applicationContext,work)
        account.callback(intent.data)
        setContent {
            MaterialTheme(colorScheme = lightColorScheme(primary=ink, surface=white, onSurface=ink)) {
                ProvideTextStyle(LocalTextStyle.current.copy(fontFamily=manrope,color=ink)) { key(account.owner){Fitzen(remember{Journal(this@MainActivity,account.owner)},account,resumeVersion)} }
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
        else -> Modifier.background(color.copy(.87f),rounded).border(1.dp,white.copy(.7f),rounded)
    }
    Column(Modifier.fillMaxWidth().then(style).padding(19.dp),
        verticalArrangement=Arrangement.spacedBy(11.dp),content=content)
}

@Composable
fun Action(label:String, click:()->Unit) {
    Button(onClick=click, colors=ButtonDefaults.buttonColors(containerColor=ink)) {
        Label(label,14,white,true)
    }
}

private val tabs = listOf("Home" to Icons.Default.Home,"Train" to Icons.Default.PlayArrow,
    "Reports" to Icons.Default.DateRange,"Health" to Icons.Default.Favorite,"Profile" to Icons.Default.Person)

@Composable
fun Fitzen(j:Journal,account:Account,resumeVersion:Int) {
    var page by rememberSaveable { mutableIntStateOf(0) }
    var move by rememberSaveable { mutableStateOf<String?>(null) }
    val context=LocalContext.current
    val store=remember { AssessmentStore(context,j.owner) }
    var history by remember { mutableStateOf(emptyList<Assessment>()) }
    var excluded by remember { mutableIntStateOf(0) }
    var pending by remember { mutableStateOf<Assessment?>(null) }
    var result by remember { mutableStateOf<Assessment?>(null) }
    var capture by remember { mutableStateOf<Move?>(null) }
    var saveFailed by remember { mutableStateOf(false) }
    LaunchedEffect(pending) {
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
    LaunchedEffect(history,j.entries.size,resumeVersion){account.sync(j,history)}
    var metric by rememberSaveable { mutableIntStateOf(-1) }
    var query by rememberSaveable { mutableStateOf("") }
    var category by rememberSaveable { mutableStateOf("All") }
    val states = tabs.map { rememberLazyListState() }
    val scope = rememberCoroutineScope()
    val snack = remember { SnackbarHostState() }
    val save:(Entry)->Unit = {
        j.log(it)
        move=null
        metric=-1
        scope.launch { snack.showSnackbar("Saved on this device") }
    }
    val camera=capture
    val showing=result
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
        ResultPage(showing,previous,saveFailed,{result=null;page=2},{
            capture=j.moves.find {it.id==showing.exercise}
            result=null
        },account)
        return
    }
    BackHandler(page!=0 && move==null && metric<0) { page=0 }
    Box(Modifier.fillMaxSize().sky(page)
        .safeDrawingPadding()) {
        Box(Modifier.fillMaxSize(),contentAlignment=Alignment.TopCenter) {
            AnimatedContent(page,transitionSpec={
                (fadeIn(tween(270))+scaleIn(tween(330),initialScale=.963f)+slideInHorizontally(tween(330)) { if(targetState>initialState) it/10 else -it/10 })
                    .togetherWith(fadeOut(tween(130))+scaleOut(tween(175),targetScale=.97f))
            },label="Screen") { index ->
                LazyColumn(Modifier.widthIn(max=760.dp).fillMaxSize(),state=states[index],
                    contentPadding=PaddingValues(16.dp,8.dp,16.dp,110.dp),
                    verticalArrangement=Arrangement.spacedBy(14.dp)) {
                    item {
                        Row(verticalAlignment=Alignment.CenterVertically) {
                            Image(painterResource(R.drawable.logo),null,Modifier.size(28.dp))
                            Label(" fitzen",24,bold=true)
                            Spacer(Modifier.weight(1f))
                            IconButton({page=1;scope.launch { states[1].scrollToItem(0) }},Modifier.background(white,CircleShape)) {
                                Icon(Icons.Default.Search,"Find a movement")
                            }
                            Spacer(Modifier.width(8.dp))
                            IconButton({page=4},Modifier.background(ink,CircleShape)) {
                                Label(j.name.take(1).uppercase(),17,white,true)
                            }
                        }
                    }
                    when(index) {
                        0 -> home(j,{move=it},{metric=it},{page=it},history,{saveFailed=false;result=it})
                        1 -> library(j,query,category,{query=it},{category=it}) { move=it }
                        2 -> {
                            reports(j,history,excluded,{saveFailed=false;result=it}) {page=1}
                            if(account.manual.isNotEmpty()){
                              item{Label("Other devices · manual log",18,bold=true)}
                              items(account.manual.size){i->val r=account.manual[i];Panel{
                                Label(r.optString("title")+" · "+r.optString("amount")+" "+r.optString("unit"),bold=true)
                                Label(r.optString("recorded_at").take(10))
                              }}
                            }
                            if(account.remote.isNotEmpty()){
                              item { Label("From your account",20,bold=true) }
                              items(account.remote.size){i->val row=account.remote[i];ReportCard(row){saveFailed=false;result=row}}
                            }
                        }
                        3 -> {
                            health(j,history) {metric=it}
                            if(account.wellness.isNotEmpty()){
                                item{Label("Account readings",20,bold=true)}
                                items(account.wellness.size){i->
                                  val row=account.wellness[i]
                                  val values=row.getJSONObject("values")
                                  Panel{Label(row.getString("recorded_on")+" · "+row.getString("title"),bold=true)
                                  Label(values.keys().asSequence().joinToString(" · "){it+" "+values.get(it)})}
                                }
                            }
                        }
                        4 -> item { Column { AccountPanel(account,j,history);Spacer(Modifier.height(12.dp));Profile(j) } }
                    }
                }
            }
        }
        Column(Modifier.align(Alignment.BottomCenter).widthIn(max=520.dp).padding(12.dp)) {
            SnackbarHost(snack)
            GlassDock(tabs,page) { destination ->
                if(page==destination) scope.launch { states[destination].animateScrollToItem(0) }
                page=destination
            }
        }
    }
    val selected=j.moves.find { it.id==move }
    if(selected!=null || metric>=0) {
        key(move,metric) { LogSheet(selected,metrics.getOrNull(metric),{move=null;metric=-1},save,{capture=it;move=null}) }
    }
}
