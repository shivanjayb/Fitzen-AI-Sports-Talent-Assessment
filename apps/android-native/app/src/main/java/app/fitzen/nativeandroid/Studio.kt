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
import java.util.Calendar

import androidx.compose.ui.graphics.drawscope.*
import androidx.compose.ui.draw.shadow
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import kotlin.math.*

private data class Pass(val id:String,val title:String,val kind:String,val paper:Color,val accent:Color)
private val passes=listOf(
    Pass("countermovement-jump","Vertical jump","Power",Color(0xffc2e3ff),Color(0xff6499fb)),
    Pass("bodyweight-squat","Squat","Strength",Color(0xffffcb99),Color(0xffff7c3f)),
    Pass("push-up","Push-up","Control",Color(0xffd3c6ff),Color(0xff9783f0)),
    Pass("plank","Plank","Endurance",Color(0xffd6ef9a),Color(0xffa1cf50))
)

@Composable
fun ActivityDeck(moves:List<Move>,open:(String)->Unit) {
    val pager=rememberPagerState(initialPage=1) {passes.size}
    val tick=rememberTick()
    LaunchedEffect(pager) {
        var prior=pager.settledPage
        snapshotFlow { pager.settledPage }.collect { page ->
            if(page!=prior) tick()
            prior=page
        }
    }
    val scope=rememberCoroutineScope()
    Column(horizontalAlignment=Alignment.CenterHorizontally) {
        BoxWithConstraints(Modifier.fillMaxWidth()) {
            val edge=(maxWidth*.163f).coerceAtLeast(34.dp)
            HorizontalPager(pager,contentPadding=PaddingValues(horizontal=edge),pageSpacing=(-5).dp,
                beyondViewportPageCount=1,modifier=Modifier.fillMaxWidth()) { i ->
                val pass=passes[i]
                val movement=remember(moves,i) { moves.firstOrNull { it.id==pass.id } }
                var turned by rememberSaveable { mutableStateOf(false) }
                LaunchedEffect(pager.settledPage) { if(i!=pager.settledPage) turned=false }
                val angle by animateFloatAsState(if(turned)180f else 0f,tween(470),label="Turn pass")
                val back=angle>90
                val offset={ (i-pager.currentPage-pager.currentPageOffsetFraction).coerceIn(-1f,1f) }
                val pct=abs(offset())
                val lift by animateFloatAsState(if(pager.settledPage==i) 1f else 0f,
                    spring(.61f,280f),label="Equipment")
                Box(Modifier.zIndex(1f-pct).padding(vertical=17.dp)
                    .graphicsLayer {
                        val d=offset()
                        cameraDistance=12f*density
                        rotationY=(if(back)angle-180 else angle)-d*9
                        rotationZ=d*8
                        scaleY=1f-.05f*sin(angle*PI.toFloat()/180)
                        translationY=abs(d)*15.dp.toPx()
                        scaleX=1-abs(d)*.105f
                        scaleY*=scaleX
                    }.shadow(12.dp,rounded,ambientColor=ink.copy(.26f),spotColor=ink.copy(.32f))
                    .clip(rounded).background(Brush.linearGradient(listOf(pass.paper,lerp(pass.paper,pass.accent,.27f))))
                    .border(1.25.dp,white.copy(.75f),rounded)
                    .liquidClick { when {
                        i!=pager.currentPage -> scope.launch {pager.animateScrollToPage(i)}
                        turned -> turned=false
                        else -> open(pass.id)
                    } }
                    .semantics {contentDescription=pass.title+" assessment"}) {
                    if(back && movement!=null) {
                        movement.photo?.let { photo ->
                            Image(painterResource(photo),null,Modifier.matchParentSize().background(white),contentScale=ContentScale.Fit)
                        }
                        Box(Modifier.matchParentSize().background(Brush.verticalGradient(listOf(
                            ink.copy(.48f),ink.copy(.04f),ink.copy(.96f)))))
                    } else {
                        Canvas(Modifier.matchParentSize()) {
                            repeat(22) { n ->
                                drawCircle(white.copy(.34f),size.width*(.075f+n*.057f),
                                    Offset(size.width*.94f,size.height*.27f),style=Stroke(1.dp.toPx()))
                            }
                        }
                    }
                    Column(Modifier.fillMaxWidth().padding(horizontal=15.dp,vertical=10.dp)) {
                        Row(verticalAlignment=Alignment.CenterVertically) {
                            Label(if(back)"Setup" else "0${i+1}",12,bold=true,
                                modifier=Modifier.glass(shape=CircleShape).padding(10.dp,5.dp))
                            Spacer(Modifier.weight(1f))
                            LiquidIconButton({if(i==pager.currentPage) turned=!turned else scope.launch {pager.animateScrollToPage(i)}},
                                Modifier.size(44.dp)) {
                                Icon(if(back) Icons.Default.Close else Icons.Default.Info,
                                    if(back)"Close setup" else "Show ${pass.title} setup",
                                    Modifier.size(31.dp).background(ink,CircleShape).padding(6.dp),tint=white)
                            }
                        }
                        if(back) {
                            Box(Modifier.fillMaxWidth().height(154.dp),contentAlignment=Alignment.BottomStart) {
                                Label(movement?.setup?.firstOrNull()?:pass.title,14,white,true,4,
                                    Modifier.fillMaxWidth().glass(true,RoundedCornerShape(14.dp)).padding(10.dp))
                            }
                        } else {
                            Canvas(Modifier.fillMaxWidth().height(105.dp).graphicsLayer {
                                val d=offset()
                                rotationZ= -9*d + (1-lift)*8
                                translationX= -d*12.dp.toPx()
                                scaleX=.9f+.22f*lift
                                scaleY=scaleX
                            }) { equipment(i,pass.accent) }
                            Label(pass.title,24,bold=true)
                            Label(pass.kind+"   ·   Side view",13)
                        }
                    }
                }
            }
        }
        Row(Modifier.padding(bottom=10.dp),horizontalArrangement=Arrangement.spacedBy(5.dp)) {
            passes.forEachIndexed { i,_ ->
                val w by animateDpAsState(if(pager.currentPage==i) 22.dp else 6.dp,spring(.7f,360f),label="Page")
                Box(Modifier.size(w,6.dp).background(if(pager.currentPage==i) ink else ink.copy(.16f),CircleShape))
            }
        }
        val current=passes[pager.currentPage]
        val tint by animateColorAsState(current.paper,label="Action")
        Row(Modifier.fillMaxWidth().glass(true,CircleShape).liquidClick {open(current.id)}.padding(8.dp),
            verticalAlignment=Alignment.CenterVertically) {
            Spacer(Modifier.width(14.dp))
            Label("Start exercise",16,white,true)
            Spacer(Modifier.weight(1f))
            AnimatedContent(current.kind,label="Mode") { Label(it,13,white) }
            Spacer(Modifier.width(12.dp))
            Icon(Icons.Default.ArrowForward,null,Modifier.size(40.dp).background(tint,CircleShape).padding(10.dp))
        }
    }
}

private fun DrawScope.equipment(i:Int,color:Color) {
    val s=min(size.width/200,size.height/150)
    drawOval(Brush.radialGradient(listOf(ink.copy(.23f),Color.Transparent),Offset(center.x,size.height*.86f),65*s),
        Offset(center.x-65*s,size.height*.86f),Size(130*s,9*s))
    withTransform({translate(center.x,center.y); scale(s,s,Offset.Zero); rotate(if(i==0)-14f else -9f,Offset.Zero)}) {
        val ivory=Color(0xfffffcf0)
        fun box(x:Float,y:Float,w:Float,h:Float,r:Float,t:Color) {
            drawRoundRect(t,Offset(x,y),Size(w,h),CornerRadius(r))
            drawRoundRect(ink,Offset(x,y),Size(w,h),CornerRadius(r),style=Stroke(4f))
        }
        fun line(x:Float,y:Float,u:Float,v:Float,t:Color=ink,width:Float=4f) =
            drawLine(t,Offset(x,y),Offset(u,v),width,StrokeCap.Round)
        when(i) {
            0 -> {
                val shoe=Path().apply {
                    moveTo(-78f,17f); lineTo(-65f,-34f);quadraticTo(-60f,-49f,-47f,-34f)
                    quadraticTo(-32f,-12f,-11f,-40f);lineTo(50f,0f)
                    cubicTo(84f,3f,87f,16f,78f,30f);quadraticTo(28f,50f,-76f,33f);close()
                }
                drawPath(shoe,ivory);drawPath(shoe,ink,style=Stroke(4f))
                drawPath(Path().apply {moveTo(-77f,19f);quadraticTo(25f,34f,81f,14f);lineTo(78f,32f)
                    quadraticTo(28f,52f,-77f,34f);close()},ink)
                for(k in 0..2) line(-2f+k*12,-32f+k*8,-12f+k*12,-19f+k*8)
                line(-57f,-18f,-47f,2f,color,11f);line(-47f,2f,18f,10f,color,11f)
            }
            1 -> {
                box(-40f,-58f,80f,73f,27f,ink)
                box(-24f,-42f,48f,39f,12f,Color(0xffffc18c))
                box(-51f,-21f,102f,80f,34f,color)
                drawCircle(ink,23f,Offset(0f,19f))
                for(k in 0..2) line(-8f,12f+k*7,9f-k*4,12f+k*7,ivory,3f)
                drawArc(white,172f,64f,false,Offset(-41f,-11f),Size(55f,54f),style=Stroke(5f,cap=StrokeCap.Round))
                line(-16f,-51f,8f,-51f,white.copy(.8f),3f)
            }
            2 -> {
                for(x in listOf(-72f,-30f)) {
                    val y=if(x< -40) -43f else 2f
                    box(x,y,106f,46f,17f,color)
                    box(x+13,y+15,80f,35f,7f,Color(0xffd0c3ff))
                    box(x-9,y+38,33f,13f,6f,ink);box(x+82,y+38,33f,13f,6f,ink)
                    box(x+14,y-5,78f,22f,10f,ivory)
                    repeat(5) {line(x+29+it*12,y,x+26+it*12,y+11,ink,2f)}
                }
            }
            else -> {
                box(-78f,-30f,155f,67f,31f,color)
                box(-26f,-30f,31f,67f,7f,ivory)
                drawCircle(ink,34f,Offset(47f,4f))
                drawCircle(ivory,30f,Offset(47f,4f))
                drawCircle(color,22f,Offset(47f,4f))
                drawCircle(ink,13f,Offset(47f,4f))
                line(-62f,-14f,-40f,-14f,ivory)
                line(-54f,-50f,-60f,-60f);line(-39f,-48f,-37f,-62f)
            }
        }
    }
}

@Composable
fun Orbit() {
    val phase by rememberInfiniteTransition(label="Preparing").animateFloat(0f,1f,
        infiniteRepeatable(tween(2350,easing=LinearEasing)),label="Orbit")
    val palette=remember {listOf(Color(0xffff813e),Color(0xffacd958),Color(0xff64dcce),
        Color(0xff85adfb),Color(0xffd29aff),Color(0xffffa4a0),Color(0xffffc353))}
    Canvas(Modifier.size(145.dp)) {
        val s=size.width/160
        drawCircle(Brush.radialGradient(listOf(white.copy(.18f),Color.Transparent)))
        palette.forEachIndexed { i,color ->
            val a=2*PI*(phase+i.toFloat()/palette.size)
            val pos=center+Offset(cos(a).toFloat()*56*s,sin(a).toFloat()*46*s)
            rotate((a*180/PI).toFloat()+65,pos) {
                val d=Size(35*s,17*s)
                drawOval(Brush.radialGradient(listOf(white,color,color.copy(.32f)),pos-Offset(4*s,5*s),20*s),
                    pos-Offset(d.width/2,d.height/2),d)
                drawOval(white.copy(.65f),pos-Offset(d.width/2,d.height/2),d,style=Stroke(s))
            }
        }
    }
}
