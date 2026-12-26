package app.fitzen.nativeandroid

import android.app.Activity
import android.os.*
import androidx.compose.runtime.*
class WatchPrivacy:Activity(){
    override fun onCreate(state:Bundle?){
        super.onCreate(state)
        setContentView(android.widget.TextView(this).apply{
            setPadding(64,140,64,64)
            textSize=18f
            text="Fitzen reads heart rate, resting pulse, oxygen saturation and steps from Health Connect when you request them or enable widgets on Home and in camera reports. Only readings you choose to save are added to your journal and synced if signed in. Manage permissions in Health Connect at any time."
        })
    }
}

@Composable
fun Watch(j:Journal?,attempt:Assessment?=null) {
    if(Build.VERSION.SDK_INT>=34) WatchPanel(j,attempt,home=false)
}

val LocalWatchEnabled=compositionLocalOf { false }
