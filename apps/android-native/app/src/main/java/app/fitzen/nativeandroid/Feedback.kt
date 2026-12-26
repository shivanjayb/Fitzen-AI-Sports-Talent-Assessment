package app.fitzen.nativeandroid

import android.os.Build
import android.view.HapticFeedbackConstants
import androidx.compose.animation.*
import androidx.compose.animation.core.*
import androidx.compose.foundation.*
import androidx.compose.foundation.gestures.detectHorizontalDragGestures
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Add
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.platform.LocalView
import androidx.compose.ui.semantics.*
import androidx.compose.ui.unit.dp
import kotlin.math.abs
import kotlin.math.roundToInt

// View feedback respects the device's touch feedback preference.
@Composable
fun rememberTick(): () -> Unit {
    val view=LocalView.current
    return remember(view) {
        {
            view.performHapticFeedback(if(Build.VERSION.SDK_INT>=34)
                HapticFeedbackConstants.SEGMENT_TICK else HapticFeedbackConstants.CLOCK_TICK)
            Unit
        }
    }
}

private const val maxSet=99999

@Composable
fun SetDial(input:String,unit:String,onInput:(String)->Unit) {
    val count=input.toIntOrNull()?.takeIf { it in 1..maxSet } ?: 0
    val latest by rememberUpdatedState(count)
    val tick=rememberTick()
    val change by rememberUpdatedState<(Int)->Unit> { n ->
        if(n in 1..maxSet && n!=latest) {
            onInput(n.toString())
            tick()
        }
    }
    val position=animateFloatAsState(count.toFloat(),spring(.94f,650f),label="Set scale")
    Column(Modifier.fillMaxWidth().glass(true).padding(12.dp),horizontalAlignment=Alignment.CenterHorizontally) {
        Row(Modifier.fillMaxWidth(),verticalAlignment=Alignment.CenterVertically) {
            IconButton({change(count-1)},Modifier.background(white.copy(.12f),CircleShape)
                .semantics { contentDescription="Decrease $unit" },enabled=count>1) {
                Label("−",24,if(count>1) white else white.copy(.45f))
            }
            Column(Modifier.weight(1f),horizontalAlignment=Alignment.CenterHorizontally) {
                AnimatedContent(count,transitionSpec={
                    val direction=if(targetState>initialState) 1 else -1
                    (slideInVertically(tween(145)){ direction*it/2 }+fadeIn(tween(115)))
                        .togetherWith(slideOutVertically(tween(115)){ -direction*it/2 }+fadeOut(tween(90)))
                },label="Set value") { value ->
                    Label(if(value==0)"—" else value.toString(),if(value>999) 26 else 36,white,true)
                }
                Label(unit,13,white)
            }
            IconButton({change(count+1)},Modifier.background(orange,CircleShape),enabled=count<maxSet) {
                Icon(Icons.Default.Add,"Increase $unit",tint=ink)
            }
        }
        Canvas(Modifier.fillMaxWidth().height(52.dp).semantics {
            contentDescription="Adjust $unit"
            stateDescription=if(count==0)"No value" else "$count $unit"
            customActions=listOf(
                CustomAccessibilityAction("Increase") { if(latest>=maxSet) false else {change(latest+1);true} },
                CustomAccessibilityAction("Decrease") { if(latest<=1) false else {change(latest-1);true} }
            )
        }.pointerInput(unit) {
            var cursor=0f
            detectHorizontalDragGestures(onDragStart={cursor=latest.toFloat()}) { event,dx ->
                event.consume()
                cursor=(cursor-dx/13.dp.toPx()).coerceIn(0f,maxSet.toFloat())
                if(cursor.roundToInt()>0 || latest>0) change(cursor.roundToInt().coerceAtLeast(1))
            }
        }) {
            val spacing=13.dp.toPx()
            val visible=(center.x/spacing).toInt()+1
            val at=position.value
            for(i in (at.toInt()-visible).coerceAtLeast(1)..(at.toInt()+visible).coerceAtMost(maxSet)) {
                val x=center.x+(i-at)*spacing
                val h=(if(i%5==0) 21.dp else 10.dp).toPx()
                val strength=(1f-abs(x-center.x)/center.x.coerceAtLeast(1f)).coerceIn(0f,1f)
                drawLine(white.copy(.15f+.65f*strength),Offset(x,center.y-h/2),Offset(x,center.y+h/2),
                    2.dp.toPx(),StrokeCap.Round)
            }
            drawLine(orange,Offset(center.x,center.y-15.dp.toPx()),Offset(center.x,center.y+15.dp.toPx()),
                3.dp.toPx(),StrokeCap.Round)
        }
        Label("Slide to adjust or type below",12,white)
    }
}
