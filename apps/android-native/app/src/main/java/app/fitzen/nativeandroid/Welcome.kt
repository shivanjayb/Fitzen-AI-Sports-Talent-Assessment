package app.fitzen.nativeandroid

import android.content.Context
import androidx.activity.ComponentActivity
import androidx.activity.compose.BackHandler
import androidx.compose.animation.*
import androidx.compose.animation.core.*
import androidx.compose.foundation.*
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.pager.*
import androidx.compose.foundation.selection.selectable
import androidx.compose.foundation.selection.selectableGroup
import androidx.compose.foundation.shape.*
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.*
import androidx.compose.material.icons.automirrored.filled.KeyboardArrowRight
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.runtime.saveable.*
import androidx.compose.ui.*
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.*
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.*
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.unit.dp
import kotlinx.coroutines.launch
import kotlin.math.abs

@Composable
fun FitzenRoot(j:Journal,account:Account,resumeVersion:Int) {
    val context=LocalContext.current
    val prefs=remember { context.getSharedPreferences("welcome",Context.MODE_PRIVATE) }
    var welcome by rememberSaveable { mutableStateOf(j.owner.isBlank() && j.entries.isEmpty() &&
        !prefs.getBoolean("complete",false)) }
    var demo by rememberSaveable { mutableStateOf(false) }
    val tour=remember { Tour(false,{demo=true},{demo=false}) }
    val state=rememberSaveableStateHolder()

    if (welcome && !demo && context is ComponentActivity) {
        val view = LocalView.current
        SideEffect {
            val bars = androidx.core.view.WindowCompat.getInsetsController(context.window,view)
            bars.isAppearanceLightStatusBars = false
            bars.isAppearanceLightNavigationBars = false
        }
    }
    if(demo) {
        BackHandler { demo=false }
        val sample=remember { demoJournal(context.applicationContext) }
        val active=remember { Tour(true,{},tour.exit) }
        CompositionLocalProvider(LocalTour provides active) {
            Column(Modifier.fillMaxSize().background(white).statusBarsPadding()) {
                Row(Modifier.fillMaxWidth().widthIn(max=760.dp).padding(horizontal=16.dp),
                    verticalAlignment=Alignment.CenterVertically) {
                    Box(Modifier.size(8.dp).background(orange,CircleShape))
                    Spacer(Modifier.width(8.dp))
                    Label("Demo · Sample data",14,bold=true,modifier=Modifier.weight(1f))
                    TextButton(onClick=tour.exit) {
                        Label("Exit demo",14,bold=true)
                        Icon(Icons.Default.Close,null,Modifier.padding(start=6.dp).size(16.dp))
                    }
                }
                Box(Modifier.weight(1f)) { Fitzen(sample,null,resumeVersion) }
            }
        }
    } else state.SaveableStateProvider("personal") {
        CompositionLocalProvider(LocalTour provides tour) {
            if(welcome) Welcome(j,tour.enter) {
                prefs.edit().putBoolean("complete",true).apply()
                welcome=false
            } else Fitzen(j,account,resumeVersion)
        }
    }
}

@Composable
fun GoalControl(goal:Int,change:(Int)->Unit) {
    val tick=rememberTick()
    Label("Weekly training goal",17,bold=true)
    Row(Modifier.fillMaxWidth().selectableGroup(),verticalAlignment=Alignment.CenterVertically) {
        (1..7).forEach { n ->
            val selected=goal==n
            // Switch foreground and background together so the number stays legible mid-transition.
            val scale by animateFloatAsState(if(selected) 1f else .9f, tween(160), label="Goal")
            Box(Modifier.weight(1f).heightIn(min=48.dp).clip(CircleShape)
                .selectable(selected,role=Role.RadioButton) {
                    if (!selected) { tick(); change(n) }
                },contentAlignment=Alignment.Center) {
                Box(Modifier.sizeIn(maxWidth=46.dp,maxHeight=46.dp).fillMaxWidth(.94f).aspectRatio(1f)
                    .graphicsLayer { scaleX=scale; scaleY=scale }
                    .background(if(selected) ink else ice,CircleShape),contentAlignment=Alignment.Center) {
                    Label(n.toString(),15,if(selected) white else ink,true)
                }
            }
        }
    }
    Label(if(goal==1)"Train once a week" else "Train $goal days a week",14,muted)
}

private data class Slide(val photo:Int,val headline:String,val copy:String,val focus:Float)
private val intro=listOf(
    Slide(R.drawable.run,"See how\nyou move.","Review your form, count reps and replay a set with your phone’s camera.",.6f),
    Slide(R.drawable.strength,"Every set\ntells a story.","Track reps and weight. Your camera analysis runs on this device, without saving video.",0f),
    Slide(R.drawable.runner_coast,"Find your\nrhythm.","Connect your watch, track meals and see how your recovery changes across the week.",.2f)
)

@Composable
fun Welcome(j:Journal,explore:()->Unit,finish:()->Unit) {
    var setup by rememberSaveable { mutableStateOf(false) }
    val pager=rememberPagerState { intro.size }
    val scope=rememberCoroutineScope()
    val tick=rememberTick()
    BackHandler(setup) { setup=false }
    BoxWithConstraints(Modifier.fillMaxSize().background(ink)) {
        val compact=maxHeight<670.dp
        HorizontalPager(pager,Modifier.fillMaxSize()) { index ->
            val slide=intro[index]
            Box(Modifier.fillMaxSize()) {
                Image(painterResource(slide.photo),null,Modifier.fillMaxWidth().fillMaxHeight(.76f)
                    .graphicsLayer {
                        val distance=abs(index-pager.currentPage-pager.currentPageOffsetFraction)
                        scaleX=1f+.09f*distance
                        scaleY=scaleX
                    },contentScale=ContentScale.Crop,alignment=BiasAlignment(slide.focus,-.3f))
                Box(Modifier.fillMaxSize().background(Brush.verticalGradient(
                    0f to ink.copy(.54f),.2f to Color.Transparent,.40f to ink.copy(.24f),
                    .64f to ink.copy(.95f),.755f to ink,1f to ink)))
            }
        }
        Column(Modifier.align(Alignment.Center).widthIn(max=580.dp).fillMaxSize().safeDrawingPadding()
            .padding(horizontal=24.dp,vertical=12.dp)) {
            Row(Modifier.fillMaxWidth(),verticalAlignment=Alignment.CenterVertically) {
                Image(painterResource(R.drawable.logo),null,Modifier.size(30.dp))
                Label(" fitzen",26,white,true)
                Spacer(Modifier.weight(1f))
                if(!setup) TextButton(onClick=finish) {Label("Skip",15,white,true)}
            }
            Spacer(Modifier.weight(1f))
            AnimatedContent(setup,transitionSpec={
                (slideInVertically(tween(320)){it/5}+fadeIn(tween(260))).togetherWith(fadeOut(tween(120)))
            },label="Welcome") { editing ->
                if(editing) {
                    var name by rememberSaveable {mutableStateOf("")}
                    var goal by rememberSaveable {mutableIntStateOf(j.weeklyGoal)}
                    Column(Modifier.fillMaxWidth().clip(rounded).background(white)
                        .verticalScroll(rememberScrollState()).padding(20.dp),
                        verticalArrangement=Arrangement.spacedBy(14.dp)) {
                        Label("Make it yours",27,bold=true)
                        LiquidOutlinedTextField(name,{name=it.take(35)},singleLine=true,label={Text("First name (optional)")})
                        GoalControl(goal){goal=it}
                        Label("Start on this phone. You can sign in from Profile to sync your activity.",13,muted)
                        LiquidButton({
                            if(name.isNotBlank()) j.rename(name)
                            j.changeWeeklyGoal(goal)
                            finish()
                        },Modifier.fillMaxWidth().heightIn(min=54.dp)) { Text("Start training") }
                        TextButton({setup=false},Modifier.fillMaxWidth()) {Text("Back")}
                    }
                } else Column(Modifier.fillMaxWidth().verticalScroll(rememberScrollState()),
                    verticalArrangement=Arrangement.spacedBy(if(compact) 8.dp else 14.dp)) {
                    Row(horizontalArrangement=Arrangement.spacedBy(5.dp)) {
                        intro.indices.forEach { i ->
                            val width by animateDpAsState(if(i==pager.currentPage) 32.dp else 10.dp,label="Page")
                            Box(Modifier.width(width).height(4.dp).background(
                                if(i==pager.currentPage) orange else white.copy(.48f),CircleShape))
                        }
                    }
                    AnimatedContent(pager.currentPage,label="Intro copy") { i ->
                        Column(verticalArrangement=Arrangement.spacedBy(8.dp)) {
                            Label(intro[i].headline,if(compact) 36 else 46,white,true)
                            Label(intro[i].copy,16,Color(0xffe2e7ed))
                        }
                    }
                    Button({ tick();explore() },Modifier.fillMaxWidth().heightIn(min=56.dp),
                        colors=ButtonDefaults.buttonColors(containerColor=orange)) {
                        Icon(Icons.Default.PlayArrow,null,tint=ink)
                        Spacer(Modifier.width(6.dp))
                        Label("Explore Demo",17,ink,true)
                    }
                    Row(Modifier.fillMaxWidth(),verticalAlignment=Alignment.CenterVertically) {
                        TextButton({setup=true},Modifier.weight(1f)) {Label("Get started",16,white,true)}
                        if(pager.currentPage<intro.lastIndex) IconButton({
                            scope.launch {pager.animateScrollToPage((pager.currentPage+1).coerceAtMost(intro.lastIndex))}
                        },Modifier.background(white.copy(.13f),CircleShape)) {
                            Icon(Icons.AutoMirrored.Filled.KeyboardArrowRight,"Next introduction",tint=white)
                        }
                    }
                }
            }
        }
    }
}
