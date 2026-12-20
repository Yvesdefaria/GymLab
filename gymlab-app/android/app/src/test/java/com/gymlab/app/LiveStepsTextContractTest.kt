// Propósito: garantiza el contrato de copy aprobado de la notificación del widget en vivo en español e inglés, incluida meta inválida y pasos de un millón.
// Cubre: F135.1 (S5)
package com.gymlab.app
import org.junit.Assert.assertEquals
import org.junit.Test
// Sonda del verificador independiente de F135.1 (S5).
class LiveStepsTextContractTest {
  @Test fun s5() {
    assertEquals("Pasos de hoy", LiveStepsText.title("es"))
    assertEquals("Today's steps", LiveStepsText.title("en"))
    assertEquals("6.240 pasos · 62 % de tu meta · 250 kcal", LiveStepsText.body("es",6240,10000))
    assertEquals("6,240 steps · 62% of your goal · 250 kcal", LiveStepsText.body("en",6240,10000))
    assertEquals("Widget en vivo", LiveStepsText.channelName("es"))
    assertEquals("Mantiene el widget de pasos actualizado al momento.", LiveStepsText.channelDescription("es"))
    assertEquals("0 pasos · 0 % de tu meta · 0 kcal", LiveStepsText.body("fr",0,-1))
    assertEquals("1,000,000 steps · 10000% of your goal · 40000 kcal", LiveStepsText.body("en",1000000,10000))
    assertEquals("1.000.000 pasos · 10000 % de tu meta · 40000 kcal", LiveStepsText.body("es",1000000,10000))
  }
}
