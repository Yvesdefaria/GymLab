// Propósito: parser JSON mínimo para los tests JVM de contrato, sin agregar dependencias nuevas al módulo Android.
// Cubre: Fase 160 T7 (S6)
package com.gymlab.app

internal object ContractJson {
    fun resource(name: String): Map<String, Any?> {
        val stream = ContractJson::class.java.classLoader?.getResourceAsStream(name)
            ?: error("Contrato no encontrado en recursos de test: $name")
        val text = stream.bufferedReader(Charsets.UTF_8).use { it.readText() }
        @Suppress("UNCHECKED_CAST")
        return parse(text) as Map<String, Any?>
    }

    fun parse(text: String): Any? = Parser(text).parseDocument()

    private class Parser(private val text: String) {
        private var index = 0

        fun parseDocument(): Any? {
            val value = parseValue()
            skipWhitespace()
            require(index == text.length) { "JSON con caracteres sobrantes en $index" }
            return value
        }

        private fun parseValue(): Any? {
            skipWhitespace()
            require(index < text.length) { "JSON incompleto" }
            return when (val ch = text[index]) {
                '{' -> parseObject()
                '[' -> parseArray()
                '"' -> parseString()
                't' -> parseLiteral("true", true)
                'f' -> parseLiteral("false", false)
                'n' -> parseLiteral("null", null)
                else -> {
                    require(ch == '-' || ch.isDigit()) { "Carácter inesperado '$ch' en $index" }
                    parseNumber()
                }
            }
        }

        private fun parseObject(): Map<String, Any?> {
            index += 1
            val result = LinkedHashMap<String, Any?>()
            skipWhitespace()
            if (peek('}')) {
                index += 1
                return result
            }
            while (true) {
                skipWhitespace()
                require(index < text.length && text[index] == '"') { "Se esperaba clave string en $index" }
                val key = parseString()
                skipWhitespace()
                require(index < text.length && text[index] == ':') { "Se esperaba ':' en $index" }
                index += 1
                result[key] = parseValue()
                skipWhitespace()
                when {
                    peek(',') -> index += 1
                    peek('}') -> {
                        index += 1
                        return result
                    }
                    else -> error("Se esperaba ',' o '}' en $index")
                }
            }
        }

        private fun parseArray(): List<Any?> {
            index += 1
            val result = ArrayList<Any?>()
            skipWhitespace()
            if (peek(']')) {
                index += 1
                return result
            }
            while (true) {
                result.add(parseValue())
                skipWhitespace()
                when {
                    peek(',') -> index += 1
                    peek(']') -> {
                        index += 1
                        return result
                    }
                    else -> error("Se esperaba ',' o ']' en $index")
                }
            }
        }

        private fun parseString(): String {
            require(index < text.length && text[index] == '"') { "Se esperaba '\"' en $index" }
            index += 1
            val builder = StringBuilder()
            while (index < text.length) {
                val ch = text[index]
                index += 1
                when (ch) {
                    '"' -> return builder.toString()
                    '\\' -> {
                        require(index < text.length) { "Escape incompleto" }
                        when (val escaped = text[index]) {
                            '"', '\\', '/' -> {
                                builder.append(escaped)
                                index += 1
                            }
                            'b' -> {
                                builder.append('\b')
                                index += 1
                            }
                            'f' -> {
                                builder.append('\u000C')
                                index += 1
                            }
                            'n' -> {
                                builder.append('\n')
                                index += 1
                            }
                            'r' -> {
                                builder.append('\r')
                                index += 1
                            }
                            't' -> {
                                builder.append('\t')
                                index += 1
                            }
                            'u' -> {
                                require(index + 5 <= text.length) { "Unicode incompleto" }
                                val hex = text.substring(index + 1, index + 5)
                                builder.append(hex.toInt(16).toChar())
                                index += 5
                            }
                            else -> error("Escape inválido \\$escaped")
                        }
                    }
                    else -> builder.append(ch)
                }
            }
            error("String sin cerrar")
        }

        private fun parseLiteral(literal: String, value: Any?): Any? {
            require(text.startsWith(literal, index)) { "Literal inválido en $index" }
            index += literal.length
            return value
        }

        private fun parseNumber(): Any {
            val start = index
            if (text[index] == '-') index += 1
            while (index < text.length && text[index].isDigit()) index += 1
            var isFloat = false
            if (index < text.length && text[index] == '.') {
                isFloat = true
                index += 1
                while (index < text.length && text[index].isDigit()) index += 1
            }
            if (index < text.length && (text[index] == 'e' || text[index] == 'E')) {
                isFloat = true
                index += 1
                if (index < text.length && (text[index] == '+' || text[index] == '-')) index += 1
                while (index < text.length && text[index].isDigit()) index += 1
            }
            val raw = text.substring(start, index)
            return if (isFloat) raw.toDouble() else raw.toLong()
        }

        private fun skipWhitespace() {
            while (index < text.length && text[index].isWhitespace()) index += 1
        }

        private fun peek(expected: Char): Boolean = index < text.length && text[index] == expected
    }
}

@Suppress("UNCHECKED_CAST")
internal fun Map<String, Any?>.obj(key: String): Map<String, Any?> =
    this[key] as? Map<String, Any?> ?: error("Falta objeto '$key'")

internal fun Map<String, Any?>.str(key: String): String = this[key] as String

internal fun Map<String, Any?>.num(key: String): Int = (this[key] as Number).toInt()

internal fun Map<String, Any?>.bool(key: String): Boolean = this[key] as Boolean
