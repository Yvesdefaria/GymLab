package com.gymlab.app

import android.Manifest
import android.app.ActivityManager
import android.app.NotificationManager
import android.content.Context
import android.content.Intent
import android.os.Build
import android.os.Process
import android.os.SystemClock
import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.test.platform.app.InstrumentationRegistry
import com.google.android.gms.common.internal.safeparcel.SafeParcelableSerializer
import com.google.android.gms.location.ActivityTransitionEvent
import com.google.android.gms.location.ActivityTransitionResult
import org.junit.After
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Assume
import org.junit.Before
import org.junit.Test
import org.junit.runner.RunWith

// F135.1 (S4, S5): transiciones de actividad → arranque/parada del servicio en vivo
// y su notificación. Los casos que necesitan el servicio corriendo requieren sensor
// de pasos; en un dispositivo sin sensor se verifica que el servicio no queda activo.
@RunWith(AndroidJUnit4::class)
class LiveStepsTransitionTest {
    private val instrumentation = InstrumentationRegistry.getInstrumentation()
    private val context: Context = instrumentation.targetContext

    @Before
    fun setUp() {
        val uiAutomation = instrumentation.uiAutomation
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            uiAutomation.grantRuntimePermission(
                context.packageName,
                Manifest.permission.ACTIVITY_RECOGNITION,
            )
        }
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            uiAutomation.grantRuntimePermission(
                context.packageName,
                Manifest.permission.POST_NOTIFICATIONS,
            )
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
    }

    @Test
    fun walkingEnterStartsServiceWithNotification() {
        Assume.assumeTrue("requiere sensor de pasos", LiveSteps.hasStepSensor(context))
        LiveSteps.setEnabled(context, true)

        sendTransition(LiveStepsPolicy.WALKING, LiveStepsPolicy.ENTER)

        assertTrue(
            "el servicio en vivo debe arrancar al entrar en WALKING",
            waitUntil(5_000) { LiveStepsService.running },
        )
        assertTrue(
            "la notificación del canal ${LiveStepsService.CHANNEL_ID} debe estar activa",
            waitUntil(5_000) { hasLiveStepsNotification() },
        )
    }

    @Test
    fun stillEnterStopsService() {
        Assume.assumeTrue("requiere sensor de pasos", LiveSteps.hasStepSensor(context))
        LiveSteps.setEnabled(context, true)
        sendTransition(LiveStepsPolicy.WALKING, LiveStepsPolicy.ENTER)
        assertTrue(
            "el servicio en vivo debe arrancar al entrar en WALKING",
            waitUntil(5_000) { LiveStepsService.running },
        )

        sendTransition(LiveStepsPolicy.STILL, LiveStepsPolicy.ENTER)

        assertTrue(
            "el servicio en vivo debe detenerse al entrar en STILL",
            waitUntil(5_000) { !LiveStepsService.running },
        )
    }

    @Test
    fun withoutStepSensorWalkingEnterLeavesServiceStopped() {
        Assume.assumeFalse("requiere un dispositivo sin sensor de pasos", LiveSteps.hasStepSensor(context))
        LiveSteps.setEnabled(context, true)
        assertTrue(
            "el permiso de actividad física debe estar concedido",
            LiveSteps.hasPermission(context),
        )

        sendTransition(LiveStepsPolicy.WALKING, LiveStepsPolicy.ENTER)
        // El arranque es asíncrono: se espera a que el sistema cree el servicio y a
        // que onStartCommand lo apague por falta de sensor antes de comprobar.
        SystemClock.sleep(1_000)

        assertTrue(
            "sin sensor de pasos el servicio en vivo debe quedar detenido y sin notificación",
            waitUntil(4_000) { !LiveStepsService.running && !hasLiveStepsNotification() },
        )
    }

    @Test
    fun disableAndStopRightAfterWalkingEnterKeepsProcessAlive() {
        // F135.7 (S4): corre con o sin sensor de pasos. startForegroundService()
        // obliga a llamar startForeground() aunque el servicio se pare enseguida;
        // si no, Android 12+ mata el proceso con
        // ForegroundServiceDidNotStartInTimeException.
        LiveSteps.setEnabled(context, true)
        assertTrue(
            "el permiso de actividad física debe estar concedido",
            LiveSteps.hasPermission(context),
        )

        sendTransition(LiveStepsPolicy.WALKING, LiveStepsPolicy.ENTER)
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

    @Test
    fun disabledWalkingEnterNeverStartsService() {
        LiveSteps.setEnabled(context, false)

        sendTransition(LiveStepsPolicy.WALKING, LiveStepsPolicy.ENTER)
        SystemClock.sleep(2_000)

        assertFalse("apagado, WALKING ENTER no debe arrancar el servicio", LiveStepsService.running)
        assertFalse("apagado, no debe quedar notificación activa", hasLiveStepsNotification())
    }

    private fun sendTransition(activityType: Int, transitionType: Int) {
        val event = ActivityTransitionEvent(
            activityType,
            transitionType,
            SystemClock.elapsedRealtimeNanos(),
        )
        val result = ActivityTransitionResult(listOf(event))
        val intent = Intent("com.gymlab.app.LIVE_STEPS_TRANSITIONS")
        SafeParcelableSerializer.serializeToIntentExtra(
            result,
            intent,
            "com.google.android.location.internal.EXTRA_ACTIVITY_TRANSITION_RESULT",
        )
        LiveStepsTransitionReceiver().onReceive(context, intent)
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
