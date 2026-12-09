package com.rftihce

import android.nfc.cardemulation.HostApduService
import android.os.Bundle
import java.nio.charset.StandardCharsets

/**
 * Background Android Host Card Emulation (HCE) service for RFTI staff badges.
 * Responds to ISO-DEP SELECT AID (F052465449484345) with the opaque card_token + 90 00.
 * Transmits zero PII over NFC.
 */
class RftiHostApduService : HostApduService() {

    companion object {
        const val PREFS_NAME = "rfti_hce_prefs"
        const val KEY_CARD_TOKEN = "card_token"

        private val SELECT_APDU_HEADER = byteArrayOf(
            0x00.toByte(),
            0xA4.toByte(),
            0x04.toByte(),
            0x00.toByte()
        )
        private val RFTI_AID = byteArrayOf(
            0xF0.toByte(), 0x52, 0x46, 0x54, 0x49, 0x48, 0x43, 0x45
        )
        private val SW_OK = byteArrayOf(0x90.toByte(), 0x00.toByte())
        private val SW_FILE_NOT_FOUND = byteArrayOf(0x6A.toByte(), 0x82.toByte())
        private val SW_INS_NOT_SUPPORTED = byteArrayOf(0x6D.toByte(), 0x00.toByte())
    }

    override fun processCommandApdu(commandApdu: ByteArray?, extras: Bundle?): ByteArray {
        if (commandApdu == null || commandApdu.size < 4) {
            return SW_INS_NOT_SUPPORTED
        }

        if (!isSelectAidApdu(commandApdu)) {
            return SW_INS_NOT_SUPPORTED
        }

        val token = HceStorage.readCardToken(applicationContext)
        if (token.isNullOrBlank()) {
            return SW_FILE_NOT_FOUND
        }

        val payload = token.toByteArray(StandardCharsets.UTF_8)
        return payload + SW_OK
    }

    override fun onDeactivated(reason: Int) {
        // No transient session state to clear.
    }

    private fun isSelectAidApdu(apdu: ByteArray): Boolean {
        if (apdu.size < 5 + RFTI_AID.size) return false
        for (i in SELECT_APDU_HEADER.indices) {
            if (apdu[i] != SELECT_APDU_HEADER[i]) return false
        }
        val aidLength = apdu[4].toInt() and 0xFF
        if (aidLength != RFTI_AID.size) return false
        if (apdu.size < 5 + aidLength) return false
        for (i in RFTI_AID.indices) {
            if (apdu[5 + i] != RFTI_AID[i]) return false
        }
        return true
    }
}
