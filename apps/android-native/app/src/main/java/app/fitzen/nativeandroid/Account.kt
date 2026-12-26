package app.fitzen.nativeandroid

import android.content.Context
import android.content.Intent
import android.net.Uri
import android.security.keystore.KeyGenParameterSpec
import android.security.keystore.KeyProperties
import android.util.Base64
import androidx.compose.foundation.layout.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.input.PasswordVisualTransformation
import androidx.compose.ui.unit.dp
import com.dokar.quickjs.QuickJs
import kotlinx.coroutines.*
import org.json.*
import java.net.HttpURLConnection
import java.net.URL
import java.security.*
import java.text.SimpleDateFormat
import java.util.*
import javax.crypto.*
import javax.crypto.spec.GCMParameterSpec

private const val endpoint="https://rmaheshfcwbwspgujghe.supabase.co"
private const val publishable="sb_publishable_7qXTu55xLba0yb5Uz2uRTQ_56kzYISJ"
private fun b64(value:ByteArray)=Base64.encodeToString(value,Base64.NO_WRAP or Base64.NO_PADDING or Base64.URL_SAFE)
private const val flags=Base64.NO_WRAP or Base64.NO_PADDING or Base64.URL_SAFE
private class SessionFile(context:Context) {
    private val prefs=context.getSharedPreferences("fitzen.auth",Context.MODE_PRIVATE)
    private val key:SecretKey by lazy {
        val alias="fitzen.auth.v1"
        val store=KeyStore.getInstance("AndroidKeyStore").apply{load(null)}
        store.getKey(alias,null) as? SecretKey ?: KeyGenerator.getInstance("AES","AndroidKeyStore").run{
            init(KeyGenParameterSpec.Builder(alias,KeyProperties.PURPOSE_ENCRYPT or KeyProperties.PURPOSE_DECRYPT)
                .setBlockModes(KeyProperties.BLOCK_MODE_GCM).setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE).build())
            generateKey()
        }
    }
    fun save(name:String,value:String){
        val cipher=Cipher.getInstance("AES/GCM/NoPadding")
        cipher.init(Cipher.ENCRYPT_MODE,key)
        check(prefs.edit().putString(name,b64(cipher.iv+cipher.doFinal(value.toByteArray()))).commit())
    }
    fun read(name:String):String? {
        val bytes=Base64.decode(prefs.getString(name,null)?:return null,flags)
        val cipher=Cipher.getInstance("AES/GCM/NoPadding")
        cipher.init(Cipher.DECRYPT_MODE,key,GCMParameterSpec(128,bytes,0,12))
        return cipher.doFinal(bytes.copyOfRange(12,bytes.size)).decodeToString()
    }
    fun remove(name:String){check(prefs.edit().remove(name).commit())}
}

class Account(private val context:Context,private val scope:CoroutineScope) {
    private val file=SessionFile(context)
    private var session by mutableStateOf(runCatching{JSONObject(file.read("account")?:"{}")}.getOrDefault(JSONObject()))
    val owner get()=session.optString("id")
    val email get()=session.optString("email")
    var busy by mutableStateOf(false)
    var message by mutableStateOf("")
    var profile by mutableStateOf(JSONObject())
    var remote by mutableStateOf(emptyList<Assessment>())
    var manual by mutableStateOf(emptyList<JSONObject>())
    var wellness by mutableStateOf(emptyList<JSONObject>())
    var board by mutableStateOf(emptyList<JSONObject>())
    var title by mutableStateOf("")
    private var queuedSync:(()->Unit)?=null
    private val prefs=context.getSharedPreferences("fitzen.uploads",0)
    suspend fun request(path:String,body:Any?=null,method:String="POST"):String {
        val token=session.optString("access_token")
        return withContext(Dispatchers.IO) {
            val http=URL(endpoint+path).openConnection() as HttpURLConnection
            try {
                http.instanceFollowRedirects=false
                http.connectTimeout=15000
                http.readTimeout=20000
                http.useCaches=false
                http.setRequestProperty("apikey",publishable)
                if(path.startsWith("/rest/"))http.setRequestProperty("Authorization","Bearer "+token)
                if(method=="DELETE")http.requestMethod=method
                if(body!=null){
                    http.requestMethod=method
                    http.doOutput=true
                    http.setRequestProperty("Content-Type","application/json")
                    if(path.contains("on_conflict"))http.setRequestProperty("Prefer","resolution=ignore-duplicates,return=minimal")
                    http.outputStream.use{it.write(body.toString().toByteArray())}
                }
                check(http.responseCode in 200..299)
                http.inputStream.bufferedReader().use{it.readText()}
            }finally{http.disconnect()}
        }
    }
    fun runTask(block:suspend ()->Unit){
        if(busy)return
        busy=true
        message=""
        scope.launch{
            try{
                if(owner.isNotEmpty() && session.optLong("expires")<System.currentTimeMillis()+90000){
                    authorize("token?grant_type=refresh_token",JSONObject().put("refresh_token",session.getString("refresh_token")))
                }
                block()
            }catch(e:CancellationException){throw e}
            catch(e:Exception){message=if(owner.isEmpty()) "Unable to sign in. Check your account or connection." else "Couldn’t sync. Local sets are safe. Retry or sign in again."}
            finally{busy=false;val next=queuedSync;queuedSync=null;next?.invoke()}
        }
    }
    private suspend fun authorize(path:String,body:JSONObject){
        val response=JSONObject(request("/auth/v1/"+path,body))
        if(path=="signup"&&!response.has("access_token")){message="Confirm your email, then sign in.";return}
        val user=response.getJSONObject("user")
        val uid=UUID.fromString(user.getString("id")).toString()
        check(owner.isEmpty()||owner==uid)
        val next=JSONObject().put("id",uid).put("email",user.getString("email"))
            .put("access_token",response.getString("access_token")).put("refresh_token",response.getString("refresh_token"))
            .put("expires",System.currentTimeMillis()+response.getLong("expires_in")*1000)
        file.save("account",next.toString())
        session=next
    }
    fun password(email:String,secret:String,signup:Boolean)=runTask{
        authorize(if(signup)"signup" else "token?grant_type=password",JSONObject().put("email",email.trim()).put("password",secret))
    }
    fun google()=runTask{
        val verifier=b64(ByteArray(48).also{SecureRandom().nextBytes(it)})
        file.save("pending",verifier)
        val challenge=b64(MessageDigest.getInstance("SHA-256").digest(verifier.toByteArray()))
        val url=Uri.parse(endpoint+"/auth/v1/authorize").buildUpon().appendQueryParameter("provider","google")
            .appendQueryParameter("redirect_to","fitzenandroid://auth/callback").appendQueryParameter("code_challenge",challenge)
            .appendQueryParameter("code_challenge_method","s256").build()
        context.startActivity(Intent(Intent.ACTION_VIEW,url).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
    }
    fun callback(url:Uri?){
        if(owner.isNotEmpty()||url?.scheme!="fitzenandroid"||url.host!="auth"||url.path!="/callback")return
        runTask{
            val verifier=file.read("pending")?:return@runTask
            file.remove("pending")
            authorize("token?grant_type=pkce",JSONObject().put("auth_code",requireNotNull(url.getQueryParameter("code"))).put("code_verifier",verifier))
        }
    }
    fun logout(){
        if(busy)return
        file.remove("pending");file.remove("account")
        profile=JSONObject();title="";remote=emptyList();manual=emptyList();wellness=emptyList();board=emptyList();message=""
        session=JSONObject()
    }
    fun updateSex(j:Journal,choice:String)=runTask {
        check(owner.isNotBlank() && owner==j.owner && profile.length()>0)
        val value=choice.takeIf { it=="male" || it=="female" } ?: JSONObject.NULL
        request("/rest/v1/profiles?id=eq."+owner,JSONObject().put("sex",value),"PATCH")
        profile=JSONObject(profile.toString()).put("sex",value)
        j.chooseRunner(choice)
        message="Profile updated"
    }
    fun saveProfile(name:String,year:Int,publish:Boolean,j:Journal?=null,sex:String="")=runTask{
        val values=JSONObject().put("public_boards",publish)
        if(profile.length()==0){
            values.put("id",owner).put("display_name",name.trim()).put("birth_year",year)
            if(sex=="male" || sex=="female") values.put("sex",sex)
            request("/rest/v1/profiles",values)
            j?.chooseRunner(sex)
        }else request("/rest/v1/profiles?id=eq."+owner,values,"PATCH")
        profile=if(profile.length()==0) values else JSONObject(profile.toString()).put("public_boards",publish)
        message="Profile saved. Sync now to submit eligible results."
    }
    fun ranks(move:Move)=runTask{
        board=JSONArray(request("/rest/v1/rpc/leaderboard",JSONObject().put("scope","world").put("exercise",move.id))).objects()
        title=move.name
    }
    private suspend fun transform(method:String,json:String)=withContext(Dispatchers.Default){
        require(method=="accountRows"||method=="cloudReports")
        QuickJs.create(Dispatchers.IO).use{js->
            val code=context.assets.open("motion.js").bufferedReader().use{it.readText()}
            js.evaluate<String>(code+"\n; Motion."+method+"("+JSONObject.quote(json)+")")
        }
    }
    fun sync(j:Journal,history:List<Assessment>){
        if(owner.isBlank()||owner!=j.owner)return
        if(busy){queuedSync={sync(j,history)};return}
        runTask{
            val filter="?user_id=eq."+owner
            profile=JSONArray(request("/rest/v1/profiles?id=eq."+owner+"&select=display_name,public_boards,birth_year,sex")).optJSONObject(0)?:JSONObject()
            if(profile.length()>0) j.chooseRunner(profile.optString("sex"))
            val sent=prefs.getStringSet(owner,emptySet()).orEmpty().toMutableSet()
            val day=SimpleDateFormat("yyyy-MM-dd",Locale.US)
            val entries=j.entries.filter{it.id !in sent}.map{
                JSONObject().put("manual",it.workout).put("title",it.syncTitle).put("id",it.id).put("time",it.date).put("day",day.format(Date(it.date)))
                    .put("amount",it.value).put("unit",it.unit).put("note",it.note).put("protein",it.protein).put("carbs",it.carbs).put("fat",it.fat)
            }
            val attempts=history.filter{it.id !in sent}.map{it.json}
            val payload=JSONObject().put("owner",owner).put("attempts",JSONArray(attempts)).put("entries",JSONArray(entries))
            val plan=JSONObject(transform("accountRows",payload.toString()))
            for((name,table) in listOf("sessions" to "sessions","wellness" to "wellness_records","manual" to "training_log","results" to "results")){
                if(name=="results"&&profile.length()==0)continue
                for(batch in plan.getJSONArray(name).objects().chunked(20))request("/rest/v1/"+table+"?on_conflict=id",JSONArray(batch))
            }
            val deferred=if(profile.length()==0)plan.getJSONArray("results").objects().map{it.getString("id")} else emptyList()
            for(row in plan.getJSONArray("sessions").objects()+plan.getJSONArray("wellness").objects()+plan.getJSONArray("manual").objects()){
                val id=row.getString("id")
                if(id !in deferred)sent.add(id)
            }
            prefs.edit().putStringSet(owner,sent).apply()
            val rows=request("/rest/v1/sessions"+filter+"&select=id,source,started_at,data&order=started_at.desc&limit=100")
            val local=history.map{it.id}.toSet()
            remote=JSONArray(transform("cloudReports",rows)).objects().mapNotNull{runCatching{Assessment(it)}.getOrNull()}.filter{it.id !in local}
            wellness=JSONArray(request("/rest/v1/wellness_records"+filter+"&deleted_at=is.null&select=id,recorded_on,title,values&order=updated_at.desc&limit=100")).objects()
            manual=JSONArray(request("/rest/v1/training_log"+filter+"&order=recorded_at.desc&limit=100")).objects().filter{row->j.entries.none{it.id==row.optString("id")}}
            message="Updated "+System.currentTimeMillis().formatDay("HH:mm")
        }
    }
}

@Composable
fun AccountPanel(account:Account,j:Journal,history:List<Assessment>){
    var email by remember{mutableStateOf("")}
    var password by remember{mutableStateOf("")}
    var year by remember{mutableStateOf("")}
    var publish by remember{mutableStateOf(false)}
    var expanded by remember{mutableStateOf(false)}
    Panel {
        if(account.owner.isEmpty()){
            Label("Sync your training",20,bold=true)
            Label("Signed-in sets and supported readings sync privately. Guest records stay on this phone.")
            LiquidButton({account.google()},enabled=!account.busy){Text("Continue with Google")}
            LiquidOutlinedTextField(email,{email=it},label={Text("Email")},singleLine=true)
            LiquidOutlinedTextField(password,{password=it},label={Text("Password")},singleLine=true,visualTransformation=PasswordVisualTransformation())
            Row(horizontalArrangement=Arrangement.spacedBy(8.dp)){
                for(create in listOf(false,true))LiquidTextButton({account.password(email,password,create)},enabled=email.isNotBlank()&&password.length>=8&&!account.busy){
                    Text(if(create)"Create account" else "Sign in")
                }
            }
        }else{
            Label(account.email,17,bold=true)
            CoachPanel(account,null)
            Row{
                LiquidTextButton({account.sync(j,history)},enabled=!account.busy){Text("Sync now")}
                LiquidTextButton({account.logout()},enabled=!account.busy){Text("Sign out")}
            }
            if(account.profile.length()==0){
                var sex by remember {mutableStateOf("")}
                Label("Leaderboard name · "+j.name)
                Label("Profile sex · Mixed leaves this unspecified",13,muted)
                RunnerChoice(sex) { sex=it }
                LiquidOutlinedTextField(year,{year=it.take(4)},label={Text("Birth year")})
                Row(verticalAlignment=androidx.compose.ui.Alignment.CenterVertically,horizontalArrangement=Arrangement.spacedBy(12.dp)){LiquidSwitch(publish,{publish=it});Label("Share eligible results publicly")}
                LiquidButton({account.saveProfile(j.name,year.toInt(),publish,j,sex)},enabled=!account.busy&&(year.toIntOrNull()?:0) in 1920..Calendar.getInstance().get(Calendar.YEAR)){Text("Save profile")}
            }else{
                AccountRunner(account,j)
                Row(verticalAlignment=androidx.compose.ui.Alignment.CenterVertically,horizontalArrangement=Arrangement.spacedBy(12.dp)){LiquidSwitch(account.profile.optBoolean("public_boards"),{account.saveProfile("",0,it)},enabled=!account.busy);Label("Public leaderboard")}
                LiquidButton({expanded=true}){Text("World leaderboard")}
                DropdownMenu(expanded,{expanded=false}){j.moves.forEach{m->DropdownMenuItem({Text(m.name)},{expanded=false;account.ranks(m)})}}
                Label(account.title,16,bold=true)
                if(account.title.isNotBlank()&&account.board.isEmpty())Label("No eligible scores yet.")
                account.board.forEach{row->Label("#"+row.optInt("rank")+"  "+row.optString("display_name")+" · "+row.optDouble("value")+" "+row.optString("metric"))}
            }
        }
        if(account.busy)LinearProgressIndicator()
        if(account.message.isNotEmpty())Label(account.message,13,muted)
    }
}

@Composable
fun CoachPanel(account:Account,item:Assessment?) {
    var open by remember{mutableStateOf(false)}
    var coaches by remember{mutableStateOf(emptyList<JSONObject>())}
    var offers by remember{mutableStateOf(emptyList<JSONObject>())}
    var inbox by remember{mutableStateOf(emptyList<JSONObject>())}
    var thread by remember{mutableStateOf("")}
    var chat by remember{mutableStateOf(emptyList<JSONObject>())}
    var selected by remember{mutableStateOf<JSONObject?>(null)}
    var draft by remember{mutableStateOf("")}
    var end by remember{mutableStateOf(false)}
    suspend fun readChat(){
        if(thread.isBlank())return
        val id=UUID.fromString(thread)
        chat=JSONArray(account.request("/rest/v1/messages?connection_id=eq."+id+"&order=id.desc&limit=80")).objects().reversed()
    }
    suspend fun refresh(){
        if(item!=null){
            coaches=JSONArray(account.request("/rest/v1/rpc/coach_directory",JSONObject())).objects()
            offers=JSONArray(account.request("/rest/v1/coach_offers?listed=eq.true")).objects()
        }
        inbox=JSONArray(account.request("/rest/v1/rpc/my_connections",JSONObject())).objects()
        if(inbox.none{it.optString("id")==thread}){thread="";chat=emptyList()}
        readChat()
    }
    Panel{
        LiquidButton({
            open=!open
            if(open && account.owner.isNotEmpty())account.runTask{refresh()}
        },enabled=!account.busy){Text(if(open)"Close coaching" else if(item!=null)"Ask a coach" else "Coach messages")}
        if(open && account.owner.isEmpty())Label("Sign in from Profile to ask a coach.")
        else if(open){
            if(item!=null){
                if(coaches.isEmpty()&&!account.busy)Label("No coaches available.")
                coaches.forEach{c->
                    val offer=offers.firstOrNull{it.optString("coach_id")==c.optString("id")}
                    Label(c.optString("display_name")+(if(c.optBoolean("temporary"))" · Trial coach" else ""),bold=true)
                    if(offer!=null){
                        Label(offer.optString("expertise")+" · ₹"+offer.optInt("rate_inr")+" per "+offer.optString("billing_unit"))
                        if(!offer.isNull("athletes_coached"))Label(offer.optInt("athletes_coached").toString()+" athletes coached · self-reported")
                    }else Label("Rates and expertise not listed")
                    LiquidTextButton({selected=c},enabled=!account.busy){Text("Request a review")}
                }
                if(selected!=null)AlertDialog(containerColor=white.copy(.95f),shape=rounded,onDismissRequest={selected=null},
                    title={Text("Share with "+selected?.optString("display_name")+"?")},
                    text={Text("Send this summary now. After acceptance the coach can read past and future synced training reports until disconnected. No payment is taken.")},
                    dismissButton={LiquidTextButton({selected=null}){Text("Cancel")}},
                    confirmButton={LiquidTextButton({
                        val id=selected?.getString("id")
                        selected=null
                        account.runTask{
                            account.request("/rest/v1/rpc/ask_coach",JSONObject().put("coach",id).put("exercise",item.exercise)
                                .put("note","Please review "+item.name+" · "+item.reading+" · "+item.verdict))
                            refresh()
                        }
                    }){Text("Send request")}})
            }
            Label("Conversations",17,bold=true)
            LiquidTextButton({account.runTask{refresh()}},enabled=!account.busy){Text("Refresh")}
            inbox.forEach{c->
                LiquidTextButton({
                    draft="";thread=c.getString("id");chat=emptyList()
                    account.runTask{readChat()}
                },enabled=!account.busy){Text(c.optString("other_name")+" · "+c.optString("status"))}
            }
            inbox.firstOrNull{it.getString("id")==thread}?.let{c->
                chat.forEach{m->Label((if(m.optString("sender")==account.owner)"You" else c.optString("other_name"))+" · "+m.optString("body"))}
                if(c.optString("status")=="accepted"){
                    LiquidOutlinedTextField(draft,{draft=it.take(2000)},label={Text("Your message")},enabled=!account.busy)
                    LiquidButton({account.runTask{
                        account.request("/rest/v1/messages",JSONObject().put("connection_id",thread).put("body",draft))
                        draft="";readChat()
                    }},enabled=!account.busy&&draft.isNotBlank()){Text("Send")}
                }else if(c.optString("status")=="pending"&&!c.optBoolean("started_by_me")){
                    Label("Accepting enables chat and shares the athlete’s synced training reports with the coach.")
                    for(accept in listOf(true,false)) LiquidTextButton({account.runTask{
                        account.request("/rest/v1/rpc/answer_connection",JSONObject().put("c",thread).put("accept",accept));refresh()
                    }},enabled=!account.busy){Text(if(accept)"Accept" else "Decline")}
                }
                LiquidTextButton({end=true},enabled=!account.busy){Text("End connection")}
                if(end)AlertDialog(containerColor=white.copy(.95f),shape=rounded,onDismissRequest={end=false},title={Text("Delete this conversation for both people and revoke access?")},
                    confirmButton={LiquidTextButton({end=false;account.runTask{
                        account.request("/rest/v1/connections?id=eq."+UUID.fromString(thread),method="DELETE");refresh()
                    }}){Text("End")}},dismissButton={LiquidTextButton({end=false}){Text("Cancel")}})
            }
            if(account.busy)LinearProgressIndicator()
            if(account.message.isNotBlank())Label(account.message)
        }
    }
}
