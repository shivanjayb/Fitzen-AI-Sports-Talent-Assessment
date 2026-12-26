package app.fitzen.nativeandroid

import androidx.compose.animation.animateColorAsState
import androidx.compose.animation.core.*
import androidx.compose.foundation.*
import androidx.compose.foundation.gestures.detectHorizontalDragGestures
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.selection.selectable
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.material3.Icon
import androidx.compose.runtime.*
import androidx.compose.ui.*
import androidx.compose.ui.draw.*
import androidx.compose.ui.geometry.*
import androidx.compose.ui.graphics.*
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.platform.LocalLayoutDirection
import androidx.compose.ui.semantics.*
import androidx.compose.ui.unit.*
import kotlin.math.*

@Composable
fun Modifier.sky(page:Int):Modifier {
    val light by animateColorAsState(when(page) {
        0 -> Color(0xffffcca8)
        1 -> Color(0xffaecbf7)
        2 -> Color(0xffbcb8ef)
        3 -> Color(0xffffc396)
        else -> Color(0xff97d6d1)
    },tween(420),label="Sky")
    if(glassStrength==0f) return drawBehind {
        drawRect(Color(0xfff3f4f6))
        drawRect(Brush.radialGradient(listOf(light.copy(.36f),Color.Transparent),
            Offset(size.width,0f),size.minDimension*.94f))
    }
    return drawBehind {
        drawRect(Brush.linearGradient(listOf(Color(0xfff7f5ee),Color(0xffeaf0ff),Color(0xfff9f8fc))))
        drawRect(Brush.radialGradient(listOf(light,Color.Transparent),
            Offset(0f,0f),size.minDimension*1.1f))
        drawRect(Brush.radialGradient(listOf(Color(0x88bcb9ff),Color.Transparent),
            Offset(size.width,size.height*.25f),size.minDimension*.85f))
    }
}

// An LED readout with a short left-to-right light sweep when the value changes.
private val numerals = listOf(
    intArrayOf(14,17,17,17,17,17,14), intArrayOf(4,12,4,4,4,4,14),
    intArrayOf(14,17,1,2,4,8,31), intArrayOf(30,1,1,14,1,1,30),
    intArrayOf(2,6,10,18,31,2,2), intArrayOf(31,16,16,30,1,1,30),
    intArrayOf(14,16,16,30,17,17,14), intArrayOf(31,1,2,4,8,8,8),
    intArrayOf(14,17,17,14,17,17,14), intArrayOf(14,17,17,15,1,1,14)
)

@Composable
fun Dots(number:Int,description:String,height:Dp=56.dp) {
    val digits=number.toString()
    val reveal=remember(number) { Animatable(0f) }
    LaunchedEffect(reveal) { reveal.animateTo(1f,tween(490)) }
    Canvas(Modifier.size(height*((digits.length*6-1)/7f),height)
        .semantics { contentDescription=description }) {
        val step=size.height/7
        digits.forEachIndexed { i,d ->
            numerals[d.digitToInt()].forEachIndexed { row,bits ->
                repeat(5) { col ->
                    val x=(i*6+col+.5f)*step
                    if(bits and (16 shr col)!=0) {
                        val a=(reveal.value*1.35f-x/size.width).times(3f).coerceIn(0f,1f)
                        drawCircle(white.copy(.22f+.78f*a),step*(.23f+.18f*a),Offset(x,(row+.5f)*step))
                    }
                }
            }
        }
    }
}

// The finger always previews a destination. Only releasing inside commits it.
@Composable
fun GlassDock(tabs:List<Pair<String,ImageVector>>,page:Int,select:(Int)->Unit) {
    val rtl=LocalLayoutDirection.current==LayoutDirection.Rtl
    var finger by remember {mutableStateOf<Float?>(null)}
    var inside by remember {mutableStateOf(false)}
    val last=tabs.lastIndex
    val tick=rememberTick()
    fun activate(i:Int) {
        if(page!=i) tick()
        select(i)
    }
    val target=if(inside) finger?:page.toFloat() else page.toFloat()
    val lens by animateFloatAsState(target,if(finger==null) spring(.74f,520f) else snap(),label="Lens")
    val tail by animateFloatAsState(target,spring(.88f,275f),label="Glass tail")
    val rise by animateFloatAsState(if(finger==null)0f else 1f,spring(.69f,430f),label="Touch")
    BoxWithConstraints(Modifier.fillMaxWidth().shadow(14.dp,CircleShape,spotColor=ink.copy(.28f))
        .background(Color(0xafeef0fc),CircleShape).glass(shape=CircleShape).padding(5.dp)
        .pointerInput(rtl,tabs.size,page) {
            fun preview(p:Offset) {
                inside=p.x in 0f..size.width.toFloat() && p.y in -24.dp.toPx()..size.height+24.dp.toPx()
                val slot=p.x/size.width*tabs.size-.5f
                finger=(if(rtl)last-slot else slot).coerceIn(0f,last.toFloat())
            }
            detectHorizontalDragGestures(onDragStart={preview(it)},onDragCancel={finger=null},
                onDragEnd={
                    val index=finger?.roundToInt()
                    finger=null
                    if(inside && index!=null && index!=page) activate(index)
                }) { change,_ -> change.consume();preview(change.position) }
        }.semantics {contentDescription="Navigation"}) {
        val slot=maxWidth/tabs.size
        Box(Modifier.matchParentSize()) {
            Box(Modifier.width(slot).fillMaxHeight().graphicsLayer {
                val stretch=(tail-lens).coerceIn(-.46f,.46f)
                translationX=slot.toPx()*(lens+stretch*.5f)*(if(rtl)-1 else 1)
                scaleX=1f+abs(stretch)
                scaleY=1f+.09f*rise
            }.glass(dark=true,shape=CircleShape))
        }
        Row(Modifier.fillMaxWidth()) {
            tabs.forEachIndexed { i,(name,icon) ->
                val distance=abs(lens-i)
                val focus=(1f-distance).coerceIn(0f,1f)
                val tint=if(distance<.52f)white else muted
                Column(Modifier.weight(1f).clip(CircleShape)
                    .selectable(i==page,role=Role.Tab,onClick={activate(i)})
                    .padding(vertical=8.dp),horizontalAlignment=Alignment.CenterHorizontally) {
                    Icon(icon,null,Modifier.size(22.dp).graphicsLayer {
                        scaleX=1+focus*(.08f+.13f*rise)
                        scaleY=scaleX
                        translationY= -focus*rise*2.dp.toPx()
                    },tint=if(tint==white) Color(0xffffb27d) else tint)
                    Label(name,11,tint,true,1)
                }
            }
        }
    }
}
