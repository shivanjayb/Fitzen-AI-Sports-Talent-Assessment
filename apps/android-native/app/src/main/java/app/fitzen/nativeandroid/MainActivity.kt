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
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        enableEdgeToEdge()
        val journal = Journal(this)
        setContent {
            MaterialTheme(colorScheme = lightColorScheme(primary=ink, surface=white, onSurface=ink)) {
                ProvideTextStyle(LocalTextStyle.current.copy(fontFamily=manrope,color=ink)) { Fitzen(journal) }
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
fun Fitzen(j:Journal) {
    var page by rememberSaveable { mutableIntStateOf(0) }
    var move by rememberSaveable { mutableStateOf<String?>(null) }
    val context=LocalContext.current
    val store=remember { AssessmentStore(context) }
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
        })
        return
    }
    BackHandler(page!=0 && move==null && metric<0) { page=0 }
    Box(Modifier.fillMaxSize().background(Brush.linearGradient(listOf(Color(0xfffff5e9),Color(0xfff5f6f4),Color(0xffdeebff))))
        .safeDrawingPadding()) {
        Box(Modifier.fillMaxSize(),contentAlignment=Alignment.TopCenter) {
            AnimatedContent(page,transitionSpec={
                (fadeIn(tween(240))+slideInHorizontally { if(targetState>initialState) it/9 else -it/9 })
                    .togetherWith(fadeOut(tween(130)))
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
                        2 -> reports(j,history,excluded,{saveFailed=false;result=it}) {page=1}
                        3 -> health(j) {metric=it}
                        4 -> item { Profile(j) }
                    }
                }
            }
        }
        Column(Modifier.align(Alignment.BottomCenter).widthIn(max=520.dp).padding(12.dp)) {
            SnackbarHost(snack)
            val position by animateFloatAsState(page.toFloat(),spring(.77f,420f),label="Lens")
            BoxWithConstraints(Modifier.fillMaxWidth().glass(true,CircleShape).padding(6.dp)) {
                val slot=maxWidth/tabs.size
                val direction=androidx.compose.ui.platform.LocalLayoutDirection.current
                Box(Modifier.matchParentSize()) {
                    Box(Modifier.width(slot).fillMaxHeight().graphicsLayer {
                        translationX=slot.toPx()*position*(if(direction==LayoutDirection.Rtl) -1 else 1)
                        scaleX=1f+.08f*kotlin.math.abs(page-position).coerceAtMost(1f)
                    }.glass(shape=CircleShape))
                }
                Row(Modifier.fillMaxWidth()) {
                    tabs.forEachIndexed { index,(name,icon) ->
                        val active = index==page
                        val lift by animateFloatAsState(if(active) 1.12f else 1f,spring(.58f,470f),label="Lift")
                        val selected=kotlin.math.abs(position-index)<.48f
                        Column(Modifier.weight(1f).clip(CircleShape).clickable {
                            if(active) scope.launch { states[index].animateScrollToItem(0) }
                            page=index
                        }.padding(vertical=9.dp),horizontalAlignment=Alignment.CenterHorizontally) {
                            Icon(icon,null,Modifier.size(21.dp).graphicsLayer {scaleX=lift;scaleY=lift},
                                tint=if(selected) Color(0xffd75216) else white)
                            Label(name,11,if(selected) ink else white,true,1)
                        }
                    }
                }
            }
        }
    }
    val selected=j.moves.find { it.id==move }
    if(selected!=null || metric>=0) {
        key(move,metric) { LogSheet(selected,metrics.getOrNull(metric),{move=null;metric=-1},save,{capture=it;move=null}) }
    }
}
