// Propósito: garantiza que el widget en vivo use el idioma por defecto del producto (inglés) sin idioma guardado y conserve el idioma empujado por la app.
// Cubre: Fase 160 T3 (S3)
package com.gymlab.app

import org.junit.Assert.assertEquals
import org.junit.Test

class LiveStepsLanguageDefaultTest {
    @Test
    fun sin_idioma_guardado_usa_el_default_del_producto_en() {
        assertEquals("en", LiveStepsRender.DEFAULT_LANGUAGE)
        assertEquals("en", LiveStepsRender.resolveLanguage(null))
    }

    @Test
    fun idioma_guardado_por_el_usuario_se_conserva() {
        assertEquals("es", LiveStepsRender.resolveLanguage("es"))
        assertEquals("en", LiveStepsRender.resolveLanguage("en"))
    }

    @Test
    fun normalizacion_existente_de_es_y_en_se_conserva() {
        assertEquals("es", LiveStepsRender.normalizeLanguage("es"))
        assertEquals("en", LiveStepsRender.normalizeLanguage("en"))
    }
}
