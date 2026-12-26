package app.fitzen.nativeandroid

import android.content.Context
import android.util.AtomicFile
import android.security.keystore.KeyGenParameterSpec
import android.security.keystore.KeyProperties
import java.io.File
import java.security.KeyStore
import java.security.MessageDigest
import java.util.UUID
import javax.crypto.KeyGenerator
import javax.crypto.Mac
import javax.crypto.SecretKey
import org.json.JSONObject

data class Assessment(val json:JSONObject) {
    val report=json.getJSONObject("report")
    val evidence=json.getJSONObject("evidence")
    val integrity=json.getJSONObject("integrity")
    val date=json.getLong("captured")
    val id=json.getString("id")
    val exercise=report.getString("exerciseId")
    val name=report.getString("name")
    val value=json.getDouble("value")
    val unit=json.getString("unit")
    val assessed=json.getBoolean("assessed")
    val live=json.optBoolean("gesture")
    val reliableView=(json.optJSONObject("view")?.optDouble("offPct",100.0) ?: 100.0)<=10 &&
        (json.optJSONObject("view")?.optInt("frames") ?: 0)>=.75*report.optInt("frames")
    val review=json.optJSONObject("review")
    val disputed=review?.optBoolean("agrees")==false
    val comparable=!disputed && assessed && live && reliableView && evidence.getBoolean("comparable") &&
        evidence.getJSONArray("factors").objects().none {
            it.optString("id") in setOf("tracking","gap","noise","view","frameRate","plane","match") && it.optString("status")!="good"
        } &&
        evidence.getString("level")=="strong" && integrity.getString("verdict")=="ok" &&
        !json.isNull("view") && !json.optBoolean("gap")
    val verdict=when {
        json.optString("source")=="demo" -> "Sample replay"
        disputed -> "Review needed"
        !assessed -> "Retest needed"
        integrity.getString("verdict")!="ok" || json.optBoolean("gap") -> "Review needed"
        !live -> "Practice only"
        comparable -> "Ready to compare"
        else -> "Limited evidence"
    }
    val reading get()=if(!assessed) "—" else if(unit=="sec"||unit=="cm") "%.1f %s".format(value,unit)
        else "${value.toInt()} $unit"
    fun entry()=Entry(name,value,unit,date,true)
}

// Manual journal entries never enter this store. The MAC protects the original
// serialized bytes, including the session ID, evidence and source. It cannot
// attest to identity or prove physical presence on a compromised device.
class AssessmentStore(context:Context,owner:String="") {
    private val dir=File(context.noBackupFilesDir,"assessments"+owner)
    private val key:SecretKey by lazy {
        val alias="fitzen.assessments.v1"
        val store=KeyStore.getInstance("AndroidKeyStore").apply {load(null)}
        store.getKey(alias,null) as? SecretKey ?:
            KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_HMAC_SHA256,"AndroidKeyStore").run {
                init(KeyGenParameterSpec.Builder(alias,KeyProperties.PURPOSE_SIGN or KeyProperties.PURPOSE_VERIFY)
                    .setDigests(KeyProperties.DIGEST_SHA256).build())
                generateKey()
            }
    }
    private fun mac(data:ByteArray)=Mac.getInstance("HmacSHA256").run {init(key);doFinal(data)}
    fun save(result:Assessment) {
        require(UUID.fromString(result.id).toString()==result.id)
        dir.mkdirs()
        val file=AtomicFile(File(dir,result.id+".fit"))
        val bytes=result.json.toString().toByteArray()
        val tag=mac(bytes)
        val stream=file.startWrite()
        try {
            stream.write(tag)
            stream.write(bytes)
            file.finishWrite(stream)
        } catch(e:Exception) {
            file.failWrite(stream)
            throw e
        }
    }
    fun load():Pair<List<Assessment>,Int> {
        val files=dir.listFiles { f->f.extension=="fit" }.orEmpty()
        val valid=files.mapNotNull { file ->
            runCatching {
                val data=AtomicFile(file).readFully()
                val bytes=data.copyOfRange(32,data.size)
                require(MessageDigest.isEqual(mac(bytes),data.copyOfRange(0,32)))
                Assessment(JSONObject(String(bytes,Charsets.UTF_8))).also {
                    require(it.id==file.nameWithoutExtension)
                }
            }.getOrNull()
        }.sortedByDescending {it.date}
        return valid to (files.size-valid.size)
    }
}
