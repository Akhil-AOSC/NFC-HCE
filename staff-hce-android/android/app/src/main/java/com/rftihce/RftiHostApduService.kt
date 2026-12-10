package com.rftihce

import android.nfc.cardemulation.HostApduService
import android.os.Bundle
import java.nio.charset.StandardCharsets
import javax.crypto.Mac
import javax.crypto.spec.SecretKeySpec

/**
 * Android Host Card Emulation (HCE) service for the Tapstead phone badge.
 *
 * Protocol (must match Staff-Management-System backend/src/utils/hce.ts):
 *  1. SELECT AID F052465449484345  -> badgeId (ASCII, "HCE_" + 32 hex) + 90 00
 *  2. AUTH 80 A1 00 00 10 <16-byte nonce> [Le]  -> HMAC-SHA256(secret, nonce) (32 bytes) + 90 00
 *
 * The badge id alone is useless to an attacker: the kiosk only accepts a tap together with a
 * fresh MAC over a kiosk-chosen nonce, which requires the per-badge secret held only on this phone.
 * No personal data is sent over NFC.
 */
class RftiHostApduService : HostApduService() {

    companion object {
        private val SELECT_APDU_HEADER = byteArrayOf(0x00, 0xA4.toByte(), 0x04, 0x00)
        private val RFTI_AID = byteArrayOf(0xF0.toByte(), 0x52, 0x46, 0x54, 0x49, 0x48, 0x43, 0x45)
        private const val AUTH_CLA = 0x80
        private const val AUTH_INS = 0xA1
        private const val NONCE_LENGTH = 16

        private val SW_OK = byteArrayOf(0x90.toByte(), 0x00)
        private val SW_WRONG_LENGTH = byteArrayOf(0x67, 0x00)
        private val SW_CONDITIONS_NOT_SATISFIED = byteArrayOf(0x69, 0x85.toByte())
        private val SW_FILE_NOT_FOUND = byteArrayOf(0x6A, 0x82.toByte())
        private val SW_INS_NOT_SUPPORTED = byteArrayOf(0x6D, 0x00)
    }

    /** True only between a successful SELECT and the end of this NFC session. */
    @Volatile
    private var selected = false

    override fun processCommandApdu(commandApdu: ByteArray?, extras: Bundle?): ByteArray {
        if (commandApdu == null || commandApdu.size < 4) {
            return SW_INS_NOT_SUPPORTED
        }

        if (isSelectAidApdu(commandApdu)) {
            val badge = HceStorage.readBadge(applicationContext)
            if (badge == null) {
                selected = false
                return SW_FILE_NOT_FOUND
            }
            selected = true
            return badge.badgeId.toByteArray(StandardCharsets.US_ASCII) + SW_OK
        }

        val cla = commandApdu[0].toInt() and 0xFF
        val ins = commandApdu[1].toInt() and 0xFF
        if (cla == AUTH_CLA && ins == AUTH_INS) {
            return handleAuth(commandApdu)
        }

        return SW_INS_NOT_SUPPORTED
    }

    private fun handleAuth(apdu: ByteArray): ByteArray {
        if (!selected) return SW_CONDITIONS_NOT_SATISFIED
        // CLA INS P1 P2 Lc(=16) <nonce> [Le]
        if (apdu.size < 5 + NONCE_LENGTH || (apdu[4].toInt() and 0xFF) != NONCE_LENGTH) {
            return SW_WRONG_LENGTH
        }
        val badge = HceStorage.readBadge(applicationContext) ?: return SW_FILE_NOT_FOUND
        val nonce = apdu.copyOfRange(5, 5 + NONCE_LENGTH)
        return try {
            val mac = Mac.getInstance("HmacSHA256")
            mac.init(SecretKeySpec(badge.secret, "HmacSHA256"))
            mac.doFinal(nonce) + SW_OK
        } catch (_: Throwable) {
            SW_CONDITIONS_NOT_SATISFIED
        }
    }

    override fun onDeactivated(reason: Int) {
        selected = false
    }

    private fun isSelectAidApdu(apdu: ByteArray): Boolean {
        if (apdu.size < 5 + RFTI_AID.size) return false
        for (i in SELECT_APDU_HEADER.indices) {
            if (apdu[i] != SELECT_APDU_HEADER[i]) return false
        }
        val aidLength = apdu[4].toInt() and 0xFF
        if (aidLength != RFTI_AID.size) return false
        for (i in RFTI_AID.indices) {
            if (apdu[5 + i] != RFTI_AID[i]) return false
        }
        return true
    }
}
