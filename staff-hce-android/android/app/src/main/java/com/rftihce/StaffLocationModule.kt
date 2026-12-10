package com.rftihce

import android.Manifest
import android.annotation.SuppressLint
import android.content.Context
import android.content.pm.PackageManager
import android.location.Location
import android.location.LocationListener
import android.location.LocationManager
import android.os.Build
import android.os.Bundle
import android.os.CancellationSignal
import android.os.Handler
import android.os.Looper
import com.facebook.react.bridge.Arguments
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod
import java.util.concurrent.atomic.AtomicBoolean

/**
 * One-shot location for door-QR scans (geofence check), using the platform LocationManager so the app
 * needs no Google Play services dependency. Never tracks: listeners are removed as soon as a fix
 * arrives or the timeout passes.
 */
class StaffLocationModule(private val reactContext: ReactApplicationContext) :
    ReactContextBaseJavaModule(reactContext) {

    override fun getName(): String = "StaffLocation"

    private fun granted(context: Context, permission: String): Boolean =
        context.checkSelfPermission(permission) == PackageManager.PERMISSION_GRANTED

    @SuppressLint("MissingPermission")
    @ReactMethod
    fun getCurrentPosition(timeoutMs: Double, promise: Promise) {
        val context = reactContext.applicationContext
        val fine = granted(context, Manifest.permission.ACCESS_FINE_LOCATION)
        val coarse = granted(context, Manifest.permission.ACCESS_COARSE_LOCATION)
        if (!fine && !coarse) {
            promise.reject("LOCATION_PERMISSION", "Location permission not granted")
            return
        }
        val manager = context.getSystemService(Context.LOCATION_SERVICE) as? LocationManager
        if (manager == null) {
            promise.reject("LOCATION_UNAVAILABLE", "Location is not available on this phone")
            return
        }
        val providers = listOf(LocationManager.GPS_PROVIDER, LocationManager.NETWORK_PROVIDER).filter { provider ->
            (provider != LocationManager.GPS_PROVIDER || fine) &&
                runCatching { manager.isProviderEnabled(provider) }.getOrDefault(false)
        }
        if (providers.isEmpty()) {
            promise.reject("LOCATION_DISABLED", "Location is switched off")
            return
        }

        val now = System.currentTimeMillis()
        val lastKnown = providers
            .mapNotNull { runCatching { manager.getLastKnownLocation(it) }.getOrNull() }
        val freshEnough = lastKnown
            .filter { now - it.time < 30_000 && it.hasAccuracy() && it.accuracy <= 50f }
            .minByOrNull { it.accuracy }
        if (freshEnough != null) {
            promise.resolve(toMap(freshEnough))
            return
        }

        val handler = Handler(Looper.getMainLooper())
        val settled = AtomicBoolean(false)
        val cancellers = mutableListOf<() -> Unit>()
        var best: Location? = null

        fun finish() {
            if (!settled.compareAndSet(false, true)) return
            handler.removeCallbacksAndMessages(null)
            cancellers.forEach { runCatching { it() } }
            val fallback = best ?: lastKnown
                .filter { System.currentTimeMillis() - it.time < 120_000 }
                .minByOrNull { if (it.hasAccuracy()) it.accuracy else Float.MAX_VALUE }
            if (fallback != null) {
                promise.resolve(toMap(fallback))
            } else {
                promise.reject("LOCATION_TIMEOUT", "Could not get your location in time")
            }
        }

        fun onFix(location: Location) {
            if (settled.get()) return
            val current = best
            val accuracy = if (location.hasAccuracy()) location.accuracy else Float.MAX_VALUE
            val currentAccuracy = if (current != null && current.hasAccuracy()) current.accuracy else Float.MAX_VALUE
            if (current == null || accuracy < currentAccuracy) best = location
            if (accuracy <= 40f || location.provider == LocationManager.GPS_PROVIDER) finish()
        }

        handler.post {
            for (provider in providers) {
                try {
                    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
                        val signal = CancellationSignal()
                        cancellers.add { signal.cancel() }
                        manager.getCurrentLocation(provider, signal, context.mainExecutor) { location: Location? ->
                            if (location != null) onFix(location)
                        }
                    } else {
                        // Override every method: on API < 30 they are abstract in the platform interface.
                        val listener = object : LocationListener {
                            override fun onLocationChanged(location: Location) = onFix(location)
                            @Deprecated("Deprecated in Java")
                            override fun onStatusChanged(provider: String?, status: Int, extras: Bundle?) {}
                            override fun onProviderEnabled(provider: String) {}
                            override fun onProviderDisabled(provider: String) {}
                        }
                        cancellers.add { manager.removeUpdates(listener) }
                        @Suppress("DEPRECATION")
                        manager.requestSingleUpdate(provider, listener, Looper.getMainLooper())
                    }
                } catch (_: Exception) {
                    // Provider unavailable: the other provider or the timeout decides.
                }
            }
            handler.postDelayed({ finish() }, timeoutMs.toLong().coerceIn(2_000L, 30_000L))
        }
    }

    private fun toMap(location: Location) = Arguments.createMap().apply {
        putDouble("latitude", location.latitude)
        putDouble("longitude", location.longitude)
        putDouble("accuracy", if (location.hasAccuracy()) location.accuracy.toDouble() else -1.0)
        putString("provider", location.provider ?: "")
        putDouble("time", location.time.toDouble())
    }
}
