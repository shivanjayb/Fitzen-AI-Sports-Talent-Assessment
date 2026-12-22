package app.fitzen.nativeandroid

import androidx.compose.animation.core.*
import androidx.compose.foundation.*
import androidx.compose.foundation.gestures.*
import androidx.compose.foundation.layout.*
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.*
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.semantics.*
import androidx.compose.ui.unit.dp
import kotlin.math.*

// The slider previews a serving only. The journal changes on Save reading.
@Composable
fun Pour(input:String,onAmount:(String)->Unit) {
    val amount=input.replace(',','.').toFloatOrNull()?.takeIf { it.isFinite() }?:0f
    val level by animateFloatAsState((amount/1000).coerceIn(0f,1f),spring(.58f,160f),label="Serving")
    val wave=remember { Animatable(1f) }
    LaunchedEffect(amount) {
        wave.snapTo(0f)
        wave.animateTo(1f,tween(940,easing=LinearEasing))
    }
    val update by rememberUpdatedState(onAmount)
    fun set(value:Float) {update(((value*20).roundToInt().coerceIn(1,20)*50).toString())}
    Box(Modifier.fillMaxWidth().height(120.dp).glass()) {
        Canvas(Modifier.matchParentSize()
            .semantics {
                contentDescription="Water serving in millilitres"
                progressBarRangeInfo=ProgressBarRangeInfo(amount.coerceIn(0f,1000f),0f..1000f,19)
                setProgress { set(it/1000);true }
            }
            .pointerInput(Unit) { detectTapGestures {set(it.x/size.width)} }
            .pointerInput(Unit) {
                detectHorizontalDragGestures {change,_ -> change.consume();set(change.position.x/size.width)}
            }) {
            val phase=wave.value
            val h=size.height*(.91f-.7f*level)
            repeat(2) {i ->
                val path=Path()
                path.moveTo(0f,size.height)
                for(n in 0..64) {
                    val x=n/64f
                    val y=h+sin(x*8f+phase*7f+i*2.1f)*((1-phase)*10f+4f).dp.toPx()
                    path.lineTo(size.width*x,y)
                }
                path.lineTo(size.width,size.height)
                path.close()
                drawPath(path,if(i==0)Color(0x705ec4fb) else Color(0x994399eb))
            }
            repeat(16) {k ->
                val x=size.width*((k*.618f+.08f)%1f)
                val y=(k*.23f+phase*.55f)%1f*size.height
                val r=(1.4f+(k%4)*.64f).dp.toPx()
                drawCircle(white.copy(.38f),r,Offset(x,y))
                drawCircle(white.copy(.84f),r*.33f,Offset(x-r*.26f,y-r*.3f))
            }
            repeat(21) {k ->
                val x=k*size.width/20
                drawLine(ink.copy(.4f),Offset(x,size.height),Offset(x,size.height-(if(k%5==0)19 else 10).dp.toPx()),1.5.dp.toPx())
            }
            drawCircle(ink,5.dp.toPx(),Offset((size.width-12.dp.toPx())*level+6.dp.toPx(),size.height-24.dp.toPx()))
        }
        Column(Modifier.padding(18.dp,12.dp)) {
            Label(if(amount>0f) "${input} ml" else "Choose an amount",21,bold=true)
            Label("Slide for 50–1,000 ml or type below",13)
        }
    }
}
