package com.rftihce

import android.content.Context
import android.nfc.NfcAdapter
import androidx.security.crypto.EncryptedSharedPreferences
import androidx.security.crypto.MasterKey
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod

internal object HceStorage {
    private const val ENCRYPTED_PREFS = "rfti_hce_secure_prefs"

    private fun getPrefs(context: Context) = try {
        val masterKey = MasterKey.Builder(context)
            .setKeyScheme(MasterKey.KeyScheme.AES256_GCM)
            .build()
        EncryptedSharedPreferences.create(
            context,
            ENCRYPTED_PREFS,
            masterKey,
            EncryptedSharedPreferences.PrefKeyEncryptionScheme.AES256_SIV,
            EncryptedSharedPreferences.PrefValueEncryptionScheme.AES256_GCM
        )
    } catch (_: Throwable) {
        context.getSharedPreferences(RftiHostApduService.PREFS_NAME, Context.MODE_PRIVATE)
    }

    fun writeCardToken(context: Context, token: String?) {
        val editor = getPrefs(context).edit()
        if (token.isNullOrBlank()) {
            editor.remove(RftiHostApduService.KEY_CARD_TOKEN)
        } else {
            editor.putString(RftiHostApduService.KEY_CARD_TOKEN, token.trim())
        }
        editor.apply()
    }

    fun readCardToken(context: Context): String? {
        return getPrefs(context).getString(RftiHostApduService.KEY_CARD_TOKEN, null)
    }
}

class HceBridgeModule(reactContext: ReactApplicationContext) :
    ReactContextBaseJavaModule(reactContext) {

    override fun getName(): String = "HceBridge"

    @ReactMethod
    fun setCardToken(token: String, promise: Promise) {
        try {
            HceStorage.writeCardToken(reactApplicationContext, token)
            promise.resolve(true)
        } catch (e: Throwable) {
            promise.reject("HCE_WRITE_ERROR", e.message, e)
        }
    }

    @ReactMethod
    fun clearCardToken(promise: Promise) {
        try {
            HceStorage.writeCardToken(reactApplicationContext, null)
            promise.resolve(true)
        } catch (e: Throwable) {
            promise.reject("HCE_CLEAR_ERROR", e.message, e)
        }
    }

    @ReactMethod
    fun getNfcStatus(promise: Promise) {
        try {
            val adapter = NfcAdapter.getDefaultAdapter(reactApplicationContext)
            val result = com.facebook.react.bridge.Arguments.createMap().apply {
                putBoolean("supported", adapter != null)
                putBoolean("enabled", adapter?.isEnabled == true)
            }
            promise.resolve(result)
        } catch (e: Throwable) {
            promise.reject("HCE_STATUS_ERROR", e.message, e)
        }
    }
}
