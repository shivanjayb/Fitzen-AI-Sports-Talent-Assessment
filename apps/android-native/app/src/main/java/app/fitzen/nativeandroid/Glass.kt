package app.fitzen.nativeandroid

import androidx.compose.animation.animateColorAsState
import androidx.compose.animation.core.*
import androidx.compose.foundation.*
import androidx.compose.foundation.interaction.*
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import androidx.compose.ui.composed
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.drawWithCache
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.*
import androidx.compose.ui.text.input.VisualTransformation
import androidx.compose.ui.unit.dp

// Gradients are cached at the size of the control. No camera texture, bitmap
// capture or per-frame blur is needed, including on API 24.
@Composable
fun Modifier.glass(dark:Boolean=false, shape:Shape=rounded, tint:Color=if(dark) ink else white):Modifier {
    val strength=glassStrength
    if(strength==0f) return clip(shape).background(tint)
    val opaque = dark || tint != white
    fun surface(alpha:Float)=tint.copy(alpha=1f-(1f-alpha)*strength)
    return clip(shape).drawWithCache {
        val liquid = Brush.linearGradient(listOf(
            surface(if(opaque) .96f else .86f),
            surface(if(opaque) .86f else .51f),
            surface(if(opaque) .94f else .73f)
        ))
        val light = Brush.radialGradient(listOf(white.copy(if(dark) .18f else .42f), Color.Transparent),
            center=Offset(size.width*.18f, -size.height*.45f), radius=size.maxDimension.coerceAtLeast(1f)*.84f)
        val reflection = Brush.verticalGradient(listOf(Color.Transparent,Color(0x1486bfff)), startY=size.height*.62f)
        onDrawBehind { drawRect(liquid); drawRect(light); drawRect(reflection) }
    }.border(1.dp,Brush.linearGradient(listOf(white.copy(.85f),white.copy(.1f),white.copy(.52f))),shape)
}

// Observe Material's interaction stream so cancelled gestures, TalkBack,
// keyboard activation and nested scrolling keep Material semantics.
@Composable
private fun Modifier.lens(source:MutableInteractionSource):Modifier {
    val solid=glassStrength==0f
    val pressed by source.collectIsPressedAsState()
    val depth = animateFloatAsState(if(pressed) 1f else 0f,
        spring(dampingRatio=.68f,stiffness=560f),label="Glass displacement")
    val response=graphicsLayer {
        scaleX=1f-depth.value*(if(solid) .018f else .026f)
        scaleY=1f-depth.value*(if(solid) .018f else .046f)
    }
    if(solid) return response
    return response.drawWithCache {
        val gleam=Brush.linearGradient(listOf(white.copy(.26f),Color.Transparent,white.copy(.14f)))
        onDrawWithContent {
            drawContent()
            if(depth.value>0f) drawRect(gleam,alpha=depth.value.coerceIn(0f,1f))
        }
    }
}

fun Modifier.liquidClick(onClick:()->Unit):Modifier = composed {
    val source=remember { MutableInteractionSource() }
    if(glassStrength==0f) return@composed lens(source).clickable(
        interactionSource=source,indication=LocalIndication.current,onClick=onClick)
    lens(source).clickable(interactionSource=source,indication=null,onClick=onClick)
}

@Composable
fun LiquidButton(onClick:()->Unit,modifier:Modifier=Modifier,enabled:Boolean=true,
    colors:ButtonColors=ButtonDefaults.buttonColors(),content:@Composable RowScope.()->Unit) {
    val source=remember { MutableInteractionSource() }
    val base=if(enabled) colors.containerColor else Color(0xffd7dce3)
    Button(onClick,modifier.lens(source).glass(base.luminance()<.45f,CircleShape,base),enabled,
        colors=colors.copy(containerColor=Color.Transparent,disabledContainerColor=Color.Transparent),
        elevation=null,interactionSource=source,content=content)
}

@Composable
fun LiquidTextButton(onClick:()->Unit,modifier:Modifier=Modifier,enabled:Boolean=true,
    colors:ButtonColors=ButtonDefaults.textButtonColors(),dark:Boolean=false,content:@Composable RowScope.()->Unit) {
    val source=remember { MutableInteractionSource() }
    TextButton(onClick,modifier.lens(source).glass(dark || colors.containerColor.alpha>0f,CircleShape),
        enabled=enabled,colors=colors,interactionSource=source,content=content)
}

@Composable
fun LiquidIconButton(onClick:()->Unit,modifier:Modifier=Modifier,enabled:Boolean=true,
    dark:Boolean=false,tint:Color=if(dark) ink else white,content:@Composable ()->Unit) {
    val source=remember { MutableInteractionSource() }
    IconButton(onClick,modifier.lens(source).glass(dark,CircleShape,tint),enabled=enabled,
        interactionSource=source,content=content)
}

@Composable
fun LiquidFilterChip(selected:Boolean,onClick:()->Unit,label:@Composable ()->Unit,shape:Shape=CircleShape) {
    val source=remember { MutableInteractionSource() }
    val tint by animateColorAsState(if(selected) Color(0xffffbb87) else white,tween(220),label="Selection")
    FilterChip(selected,onClick,label,modifier=Modifier.lens(source).glass(shape=shape,tint=tint),shape=shape,
        colors=FilterChipDefaults.filterChipColors(containerColor=Color.Transparent,selectedContainerColor=Color.Transparent),
        border=null,interactionSource=source)
}

@Composable
fun LiquidSwitch(checked:Boolean,onCheckedChange:(Boolean)->Unit,enabled:Boolean=true) {
    Switch(checked,onCheckedChange,enabled=enabled,colors=SwitchDefaults.colors(
        checkedTrackColor=Color(0xffb5410b), checkedThumbColor=white,uncheckedTrackColor=ice,
        uncheckedThumbColor=ink,uncheckedBorderColor=ink.copy(.24f)))
}

@Composable
fun LiquidOutlinedTextField(value:String,onValueChange:(String)->Unit,modifier:Modifier=Modifier.fillMaxWidth(),
    enabled:Boolean=true,singleLine:Boolean=false,label:(@Composable ()->Unit)?=null,
    placeholder:(@Composable ()->Unit)?=null,shape:Shape=RoundedCornerShape(20.dp),
    visualTransformation:VisualTransformation=VisualTransformation.None,
    keyboardOptions:KeyboardOptions=KeyboardOptions.Default) {
    val source=remember { MutableInteractionSource() }
    val focused by source.collectIsFocusedAsState()
    val rim by animateColorAsState(if(focused) Color(0xffb44310) else ink.copy(.14f),tween(200),label="Field focus")
    val strength=glassStrength
    OutlinedTextField(value,onValueChange,modifier,enabled=enabled,singleLine=singleLine,label=label,
        placeholder=placeholder,shape=shape,visualTransformation=visualTransformation,keyboardOptions=keyboardOptions,
        interactionSource=source,colors=OutlinedTextFieldDefaults.colors(
            focusedContainerColor=white.copy(1f-.17f*strength),unfocusedContainerColor=white.copy(1f-.51f*strength),
            focusedBorderColor=rim,unfocusedBorderColor=rim,cursorColor=Color(0xffb44310)))
}
