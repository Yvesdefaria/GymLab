package com.gymlab.app

import android.Manifest
import android.app.NotificationManager
import android.content.Context
import android.content.Intent
import android.os.Build
import android.os.SystemClock
import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.test.platform.app.InstrumentationRegistry
import com.google.android.gms.common.internal.safeparcel.SafeParcelableSerializer
import com.google.android.gms.location.ActivityTransitionEvent
import com.google.android.gms.location.ActivityTransitionResult
import org.junit.After
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Test
import org.junit.runner.RunWith

// F135.1 (S4, S5): transiciones de actividad → arranque/parada del servicio en vivo
// y su notificación. Se ejecuta solo en emulador.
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
