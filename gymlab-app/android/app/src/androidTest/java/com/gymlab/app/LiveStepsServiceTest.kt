// Propósito: garantiza en dispositivo que el servicio en vivo siempre está encendido mientras el widget está activado y que el ciclo enable/disable coincide con el del plugin.
// Cubre: F135.1 (S4 actualizada 2026-12-15) · Ejecutar: gradlew :app:connectedDebugAndroidTest
package com.gymlab.app

import android.Manifest
import android.app.ActivityManager
import android.app.NotificationManager
import android.content.Context
import android.content.pm.PackageManager
import android.os.Build
import android.os.Process
import android.os.SystemClock
import androidx.core.content.ContextCompat
import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.test.platform.app.InstrumentationRegistry
import org.junit.After
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Assume
import org.junit.Before
import org.junit.Test
import org.junit.runner.RunWith

// F135.1 (S4 actualizada 2026-12-15): servicio en vivo siempre encendido mientras el
// widget está activado. El camino enable/disable es el mismo del plugin; los casos
// que necesitan el servicio corriendo requieren sensor de pasos.
@RunWith(AndroidJUnit4::class)
class LiveStepsServiceTest {
    private val instrumentation = InstrumentationRegistry.getInstrumentation()
    private val context: Context = instrumentation.targetContext
    private var initiallyEnabled = false
    private var initiallyRunning = false

    @Before
    fun setUp() {
        // F135.7 (S4): en el teléfono real el widget puede estar activado por el
        // usuario; se recuerda su estado para restaurarlo en tearDown.
        initiallyEnabled = LiveSteps.isEnabled(context)
        initiallyRunning = LiveStepsService.running
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            ensurePermission(Manifest.permission.ACTIVITY_RECOGNITION)
        }
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            ensurePermission(Manifest.permission.POST_NOTIFICATIONS)
        }
        LiveSteps.setEnabled(context, false)
        LiveStepsService.stop(context)
        waitUntil(5_000) { !LiveStepsService.running }
        notificationManager().cancel(LiveStepsService.NOTIFICATION_ID)
    }

    @After
    fun tearDown() {
        LiveSteps.setEnabled(context, false)
        LiveStepsService.stop(context)
        waitUntil(5_000) { !LiveStepsService.running }
        notificationManager().cancel(LiveStepsService.NOTIFICATION_ID)
        // F135.7 (S4): deja el widget en vivo como estaba antes de la prueba; nunca se
        // revocan permisos porque el usuario los concedió a mano en el teléfono.
        if (initiallyEnabled) {
            LiveSteps.setEnabled(context, true)
            if (initiallyRunning) {
                LiveStepsService.start(context)
            }
        }
    }

    private fun ensurePermission(permission: String) {
        if (ContextCompat.checkSelfPermission(context, permission) == PackageManager.PERMISSION_GRANTED) {
            return
        }
        val granted = try {
            instrumentation.uiAutomation.grantRuntimePermission(context.packageName, permission)
            true
        } catch (error: SecurityException) {
            false
        }
        if (!granted || ContextCompat.checkSelfPermission(context, permission) != PackageManager.PERMISSION_GRANTED) {
            Assume.assumeTrue(
                "requiere permiso concedido (el OEM bloquea concederlo desde el test)",
                false,
            )
        }
    }

    @Test
    fun enableStartsServiceWithNotification() {
        Assume.assumeTrue("requiere sensor de pasos", LiveSteps.hasStepSensor(context))

        enableLiveSteps()

        assertTrue(
            "el servicio en vivo debe arrancar al activar el widget",
            waitUntil(5_000) { LiveStepsService.running },
        )
        assertTrue(
            "la notificación del canal ${LiveStepsService.CHANNEL_ID} debe estar activa",
            waitUntil(5_000) { hasLiveStepsNotification() },
        )
    }

    @Test
    fun disableStopsService() {
        Assume.assumeTrue("requiere sensor de pasos", LiveSteps.hasStepSensor(context))
        enableLiveSteps()
        assertTrue(
            "el servicio en vivo debe arrancar al activar el widget",
            waitUntil(5_000) { LiveStepsService.running },
        )

        disableLiveSteps()

        assertTrue(
            "el servicio en vivo debe detenerse al desactivar el widget",
            waitUntil(5_000) { !LiveStepsService.running },
        )
        assertTrue(
            "la notificación del widget en vivo debe desaparecer al desactivarlo",
            waitUntil(5_000) { !hasLiveStepsNotification() },
        )
    }

    @Test
    fun withoutStepSensorStartIsRefused() {
        Assume.assumeFalse("requiere un dispositivo sin sensor de pasos", LiveSteps.hasStepSensor(context))
        LiveSteps.setEnabled(context, true)
        assertTrue(
            "el permiso de actividad física debe estar concedido",
            LiveSteps.hasPermission(context),
        )

        LiveStepsService.start(context)
        SystemClock.sleep(1_000)

        assertTrue(
            "sin sensor de pasos el servicio en vivo debe quedar detenido y sin notificación",
            waitUntil(4_000) { !LiveStepsService.running && !hasLiveStepsNotification() },
        )
    }

    @Test
    fun startThenImmediateStopKeepsProcessAlive() {
        // F135.7 (S4): corre con o sin sensor de pasos. startForegroundService()
        // obliga a llamar startForeground() aunque el servicio se pare enseguida;
        // si no, Android 12+ mata el proceso con
        // ForegroundServiceDidNotStartInTimeException.
        LiveSteps.setEnabled(context, true)
        assertTrue(
            "el permiso de actividad física debe estar concedido",
            LiveSteps.hasPermission(context),
        )

        LiveStepsService.start(context)
        LiveSteps.setEnabled(context, false)
        LiveStepsService.stop(context)

        // El timeout de startForeground() en el emulador es de 10 s (FGS_START_TIMEOUT);
        // se espera 12 s para dejar que el sistema dispare el crash si ocurre.
        SystemClock.sleep(12_000)

        assertTrue(
            "el proceso de instrumentación debe seguir vivo tras la ventana de timeout",
            isOwnProcessAlive(),
        )
        assertFalse("el servicio en vivo no debe quedar corriendo", LiveStepsService.running)
    }

    private fun enableLiveSteps() {
        LiveSteps.setEnabled(context, true)
        LiveStepsService.start(context)
    }

    private fun disableLiveSteps() {
        LiveSteps.setEnabled(context, false)
        LiveStepsService.stop(context)
    }

    private fun isOwnProcessAlive(): Boolean {
        val pid = Process.myPid()
        val manager = context.getSystemService(Context.ACTIVITY_SERVICE) as? ActivityManager
        val processes = manager?.runningAppProcesses
        if (processes != null) return processes.any { it.pid == pid }
        return java.io.File("/proc/$pid").exists()
    }

    private fun notificationManager(): NotificationManager =
        context.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager

    private fun hasLiveStepsNotification(): Boolean =
        notificationManager().activeNotifications.any { sbn ->
            sbn.notification.channelId == LiveStepsService.CHANNEL_ID
        }

    private fun waitUntil(timeoutMs: Long, condition: () -> Boolean): Boolean {
        val deadline = SystemClock.uptimeMillis() + timeoutMs
        while (SystemClock.uptimeMillis() < deadline) {
            if (condition()) return true
            SystemClock.sleep(50)
        }
        return condition()
    }
}
