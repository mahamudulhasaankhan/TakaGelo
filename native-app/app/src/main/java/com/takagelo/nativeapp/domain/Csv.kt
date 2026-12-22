package com.takagelo.nativeapp.domain

/** Minimal CSV reader/writer (quoted fields, CRLF/LF, embedded commas/newlines in quotes). */
object Csv {

    fun write(rows: List<List<String>>): String {
        val sb = StringBuilder()
        for (row in rows) {
            row.joinTo(sb, ",") { escape(it) }
            sb.append("\r\n")
        }
        return sb.toString()
    }

    private fun escape(field: String): String {
        val needsQuotes = field.any { it == '"' || it == ',' || it == '\n' || it == '\r' }
        return if (needsQuotes) "\"" + field.replace("\"", "\"\"") + "\"" else field
    }

    fun parse(text: String): List<List<String>> {
        val rows = mutableListOf<MutableList<String>>()
        var row = mutableListOf<String>()
        val field = StringBuilder()
        var inQuotes = false
        var i = 0
        fun endField() { row += field.toString(); field.setLength(0) }
        fun endRow() { endField(); rows += row; row = mutableListOf() }
        while (i < text.length) {
            val ch = text[i]
            if (inQuotes) {
                if (ch == '"') {
                    if (i + 1 < text.length && text[i + 1] == '"') { field.append('"'); i += 2; continue }
                    inQuotes = false; i++; continue
                }
                field.append(ch); i++; continue
            }
            when (ch) {
                '"' -> { inQuotes = true; i++ }
                ',' -> { endField(); i++ }
                '\r' -> { if (i + 1 < text.length && text[i + 1] == '\n') i++; endRow(); i++ }
                '\n' -> { endRow(); i++ }
                else -> { field.append(ch); i++ }
            }
        }
        // Trailing field/row without newline.
        if (field.isNotEmpty() || row.isNotEmpty()) endRow()
        return rows.filter { r -> r.any { it.isNotBlank() } }
    }
}
