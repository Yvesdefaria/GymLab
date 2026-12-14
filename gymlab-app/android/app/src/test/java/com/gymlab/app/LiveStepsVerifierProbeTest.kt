package com.gymlab.app
import com.gymlab.app.LiveStepsPolicy.Action
import com.gymlab.app.LiveStepsPolicy.Transition
import org.junit.Assert.assertEquals
import org.junit.Test
// Sonda del verificador independiente de F135.1 (S4, S5).
class LiveStepsVerifierProbeTest {
  @Test fun s4() {
    val w=LiveStepsPolicy.WALKING; val r=LiveStepsPolicy.RUNNING; val st=LiveStepsPolicy.STILL
    val car=LiveStepsPolicy.IN_VEHICLE; val bike=LiveStepsPolicy.ON_BICYCLE
    val en=LiveStepsPolicy.ENTER; val ex=LiveStepsPolicy.EXIT
    assertEquals(Action.STOP, LiveStepsPolicy.decide(false, listOf(Transition(w,en))))
    assertEquals(Action.NONE, LiveStepsPolicy.decide(true, emptyList()))
    assertEquals(Action.START, LiveStepsPolicy.decide(true, listOf(Transition(w,en), Transition(r,en))))
    for (a in listOf(st,car,bike)) {
      assertEquals(Action.STOP, LiveStepsPolicy.decide(true, listOf(Transition(a,en))))
      assertEquals(Action.NONE, LiveStepsPolicy.decide(true, listOf(Transition(a,ex))))
    }
    assertEquals(Action.NONE, LiveStepsPolicy.decide(true, listOf(Transition(w,ex))))
    assertEquals(Action.NONE, LiveStepsPolicy.decide(true, listOf(Transition(99,en))))
    assertEquals(Action.STOP, LiveStepsPolicy.decide(true, listOf(Transition(w,en), Transition(st,en))))
    assertEquals(Action.START, LiveStepsPolicy.decide(true, listOf(Transition(st,en), Transition(r,en))))
  }
  @Test fun s5() {
    assertEquals("Pasos de hoy", LiveStepsText.title("es"))
    assertEquals("Today's steps", LiveStepsText.title("en"))
    assertEquals("6.240 pasos · 62 % de tu meta · 250 kcal", LiveStepsText.body("es",6240,10000))
    assertEquals("6,240 steps · 62% of your goal · 250 kcal", LiveStepsText.body("en",6240,10000))
    assertEquals("Widget en vivo", LiveStepsText.channelName("es"))
    assertEquals("Aparece mientras caminas para actualizar el widget de pasos.", LiveStepsText.channelDescription("es"))
    assertEquals("0 pasos · 0 % de tu meta · 0 kcal", LiveStepsText.body("fr",0,-1))
    assertEquals("1,000,000 steps · 10000% of your goal · 40000 kcal", LiveStepsText.body("en",1000000,10000))
    assertEquals("1.000.000 pasos · 10000 % de tu meta · 40000 kcal", LiveStepsText.body("es",1000000,10000))
  }
}
