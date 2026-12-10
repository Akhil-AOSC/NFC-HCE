package com.rftihce

import android.content.Context
import android.content.SharedPreferences
import android.nfc.NfcAdapter
import android.util.Base64
import androidx.security.crypto.EncryptedSharedPreferences
import androidx.security.crypto.MasterKey
import com.facebook.react.bridge.Arguments
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod
import java.nio.charset.StandardCharsets
import java.time.Instant
import javax.crypto.Mac
import javax.crypto.spec.SecretKeySpec

internal data class StoredBadge(
    val badgeId: String,
    val secret: ByteArray,
    val qrStepSeconds: Int,
    val serverOffsetMs: Long
)

/**
 * Badge storage backed by EncryptedSharedPreferences (Android Keystore AES-256).
 * There is deliberately NO plaintext fallback: if the keystore is unavailable the badge is not
 * stored and the error is reported to the app.
 */
internal object HceStorage {
    private const val ENCRYPTED_PREFS = "rfti_hce_secure_prefs"
    private const val KEY_BADGE_ID = "badge_id"
    private const val KEY_SECRET = "secret_b64"
    private const val KEY_QR_STEP = "qr_step_seconds"
    private const val KEY_SERVER_OFFSET = "server_offset_ms"
    private val BADGE_ID_RE = Regex("^HCE_[0-9A-F]{32}$")

    @Volatile
    private var cached: SharedPreferences? = null

    @Throws(Exception::class)
    private fun prefs(context: Context): SharedPreferences {
        cached?.let { return it }
        val masterKey = MasterKey.Builder(context)
            .setKeyScheme(MasterKey.KeyScheme.AES256_GCM)
            .build()
        val created = EncryptedSharedPreferences.create(
            context,
            ENCRYPTED_PREFS,
            masterKey,
            EncryptedSharedPreferences.PrefKeyEncryptionScheme.AES256_SIV,
            EncryptedSharedPreferences.PrefValueEncryptionScheme.AES256_GCM
        )
        cached = created
        return created
    }

    @Throws(Exception::class)
    fun writeBadge(context: Context, badgeId: String, secretB64: String, qrStepSeconds: Int, serverOffsetMs: Long) {
        val normalized = badgeId.trim().uppercase()
        require(BADGE_ID_RE.matches(normalized)) { "Invalid badge id" }
        val secret = Base64.decode(secretB64, Base64.DEFAULT)
        require(secret.size >= 32) { "Invalid badge secret" }
        require(qrStepSeconds in 5..300) { "Invalid QR step" }
        val ok = prefs(context).edit()
            .putString(KEY_BADGE_ID, normalized)
            .putString(KEY_SECRET, Base64.encodeToString(secret, Base64.NO_WRAP))
            .putInt(KEY_QR_STEP, qrStepSeconds)
            .putLong(KEY_SERVER_OFFSET, serverOffsetMs)
            .commit()
        check(ok) { "Could not save badge" }
    }

    @Throws(Exception::class)
    fun clear(context: Context) {
        prefs(context).edit().clear().commit()
    }

    /** Returns null when no badge is provisioned or the secure store cannot be opened. */
    fun readBadge(context: Context): StoredBadge? {
        return try {
            val p = prefs(context)
            val badgeId = p.getString(KEY_BADGE_ID, null) ?: return null
            val secretB64 = p.getString(KEY_SECRET, null) ?: return null
            StoredBadge(
                badgeId = badgeId,
                secret = Base64.decode(secretB64, Base64.DEFAULT),
                qrStepSeconds = p.getInt(KEY_QR_STEP, 30),
                serverOffsetMs = p.getLong(KEY_SERVER_OFFSET, 0L)
            )
        } catch (_: Throwable) {
            null
        }
    }
}

class HceBridgeModule(reactContext: ReactApplicationContext) :
    ReactContextBaseJavaModule(reactContext) {

    override fun getName(): String = "HceBridge"

    /**
     * Stores the badge from GET /api/auth/my-badge. serverTimeIso is used to correct the phone clock
     * so rotating QR codes are generated in the backend's time window.
     */
    @ReactMethod
    fun setBadge(badgeId: String, secretB64: String, qrStepSeconds: Int, serverTimeIso: String, promise: Promise) {
        try {
            val serverMs = Instant.parse(serverTimeIso).toEpochMilli()
            HceStorage.writeBadge(
                reactApplicationContext,
                badgeId,
                secretB64,
                qrStepSeconds,
                serverMs - System.currentTimeMillis()
            )
            promise.resolve(true)
        } catch (e: Throwable) {
            promise.reject("HCE_SECURE_STORAGE_ERROR", e.message ?: "Secure storage unavailable", e)
        }
    }

    @ReactMethod
    fun clearBadge(promise: Promise) {
        try {
            HceStorage.clear(reactApplicationContext)
            promise.resolve(true)
        } catch (e: Throwable) {
            promise.reject("HCE_CLEAR_ERROR", e.message, e)
        }
    }

    @ReactMethod
    fun getStatus(promise: Promise) {
        try {
            val adapter = NfcAdapter.getDefaultAdapter(reactApplicationContext)
            val badge = HceStorage.readBadge(reactApplicationContext)
            val result = Arguments.createMap().apply {
                putBoolean("supported", adapter != null)
                putBoolean("enabled", adapter?.isEnabled == true)
                putBoolean("provisioned", badge != null)
                if (badge != null) putString("badgeId", badge.badgeId)
            }
            promise.resolve(result)
        } catch (e: Throwable) {
            promise.reject("HCE_STATUS_ERROR", e.message, e)
        }
    }

    /** Builds the current rotating QR value: RFTIQR1.<badgeId>.<window>.<mac> */
    @ReactMethod
    fun getRotatingQr(promise: Promise) {
        try {
            val badge = HceStorage.readBadge(reactApplicationContext)
            if (badge == null) {
                promise.reject("HCE_NOT_PROVISIONED", "No badge on this phone")
                return
            }
            val nowMs = System.currentTimeMillis() + badge.serverOffsetMs
            val window = nowMs / 1000L / badge.qrStepSeconds
            val mac = Mac.getInstance("HmacSHA256")
            mac.init(SecretKeySpec(badge.secret, "HmacSHA256"))
            val digest = mac.doFinal("QR|${badge.badgeId}|$window".toByteArray(StandardCharsets.UTF_8))
            val macHex = digest.copyOfRange(0, 10).joinToString("") { "%02X".format(it) }
            val secondsLeft = badge.qrStepSeconds - ((nowMs / 1000L) % badge.qrStepSeconds)
            val result = Arguments.createMap().apply {
                putString("value", "RFTIQR1.${badge.badgeId}.$window.$macHex")
                putInt("secondsLeft", secondsLeft.toInt())
            }
            promise.resolve(result)
        } catch (e: Throwable) {
            promise.reject("HCE_QR_ERROR", e.message, e)
        }
    }
}
