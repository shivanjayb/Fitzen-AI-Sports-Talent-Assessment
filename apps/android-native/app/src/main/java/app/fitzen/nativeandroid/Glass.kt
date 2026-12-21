package app.fitzen.nativeandroid

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.*

// Specular rim and translucent tint. Avoid full-screen blur in the camera hot path.
fun Modifier.glass(dark:Boolean=false,shape:Shape=rounded):Modifier {
    val tint=if(dark) listOf(Color(0xe5344255),Color(0xdf101725),Color(0xea222433))
        else listOf(Color(0xf9ffffff),Color(0xbcffffff),Color(0xe2f7faff))
    return clip(shape).background(Brush.linearGradient(tint))
        .border(androidx.compose.ui.unit.Dp(1f),Brush.linearGradient(listOf(white.copy(.78f),white.copy(.09f),white.copy(.48f))),shape)
}
