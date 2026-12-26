package app.fitzen.nativeandroid

import android.content.Context
import androidx.compose.animation.animateContentSize
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.selection.*
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.material3.Switch
import androidx.compose.material3.SwitchDefaults
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.unit.dp

enum class Transparency(val title:String, val strength:Float) {
    LOW("Low", .35f), BALANCED("Balanced", .72f), CLEAR("Clear", 1.15f)
}

class Appearance(context:Context) {
    private val prefs=context.getSharedPreferences("appearance",Context.MODE_PRIVATE)
    var enabled by mutableStateOf(prefs.getBoolean("glass",false))
        private set
    var level by mutableStateOf(Transparency.entries.firstOrNull {
        it.name==prefs.getString("level",null)
    } ?: Transparency.LOW)
        private set

    fun toggle(value:Boolean) {
        enabled=value
        prefs.edit().putBoolean("glass",value).apply()
    }
    fun choose(value:Transparency) {
        level=value
        prefs.edit().putString("level",value.name).apply()
    }
}

private val LocalAppearance=staticCompositionLocalOf<Appearance?> { null }
val glassStrength:Float
    @Composable get()=LocalAppearance.current?.takeIf { it.enabled }?.level?.strength ?: 0f

@Composable
fun ProvideAppearance(content:@Composable ()->Unit) {
    val context=LocalContext.current.applicationContext
    val appearance=remember(context) { Appearance(context) }
    CompositionLocalProvider(LocalAppearance provides appearance,content=content)
}

@Composable
fun AppearancePanel() {
    val settings=LocalAppearance.current ?: return
    Panel {
        Label("Appearance",18,bold=true)
        Row(Modifier.fillMaxWidth().toggleable(settings.enabled,role=Role.Switch,onValueChange=settings::toggle),
            verticalAlignment=Alignment.CenterVertically,horizontalArrangement=Arrangement.spacedBy(12.dp)) {
            Column(Modifier.weight(1f)) {
                Label("Liquid Glass",16,bold=true)
                Label(if(settings.enabled) "Translucent surfaces" else "Solid surfaces",13,muted)
            }
            Switch(settings.enabled,null,colors=SwitchDefaults.colors(checkedTrackColor=ink,checkedThumbColor=white))
        }
        Column(Modifier.fillMaxWidth().animateContentSize(),verticalArrangement=Arrangement.spacedBy(8.dp)) {
            if(settings.enabled) {
                Label("Transparency",14,bold=true)
                Row(Modifier.fillMaxWidth().selectableGroup().background(ice,CircleShape).padding(4.dp),
                    verticalAlignment=Alignment.CenterVertically) {
                    Transparency.entries.forEach { option ->
                        val selected=option==settings.level
                        Box(Modifier.weight(if(option==Transparency.BALANCED) 1.5f else 1f)
                            .clip(CircleShape).background(if(selected) ink else ice)
                            .selectable(selected,role=Role.RadioButton) { settings.choose(option) }
                            .heightIn(min=48.dp),contentAlignment=Alignment.Center) {
                            Label(option.title,13,if(selected) white else ink,true)
                        }
                    }
                }
            }
        }
    }
}
