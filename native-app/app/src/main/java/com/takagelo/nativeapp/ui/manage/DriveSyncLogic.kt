package com.takagelo.nativeapp.ui.manage

/**
 * ড্রাইভ সিঙ্ক মার্জ লজিক।
 *
 * নিয়ম (LAST-WRITE-WINS + TOMBSTONE):
 * - প্রতিটি রেকর্ডের _updatedAt Vergleich করা হয় — whichever বড়, সেটা জিতবে।
 * - রিমোটে _deletedAt > 0 এবং লোকালে ডিলিট নেই → লোকালে সফট-ডিলিট করা হবে।
 * - একই _updatedAt হলে রিমোটকে অগ্রাধিকার দেওয়া হবে।
 *
 * বিশেষ টেবিল:
 * - transaction_tags: compuesta কি (transactionId, tagId) দ্বারা মার্জ
 * - meta: key-value পেইর দ্বারা মার্জ
 */
object DriveSyncLogic {

    /** দুই স্ন্যাপশট(JSON স্ট্রিং) মার্জ করে resulting JSON রিটার্ন করে। */
    fun mergeSnapshots(localJson: String, remoteJson: String): String {
        val local = SimpleJsonParser(localJson).parseObject()
        val remote = SimpleJsonParser(remoteJson).parseObject()

        val idTables = listOf(
            "accounts", "categories", "transactions", "tag_groups", "tags",
            "templates", "pictures"
        )
        val specialTables = listOf("transaction_tags", "meta")

        val merged = mutableMapOf<String, Any?>()
        merged["schemaVersion"] = remote["schemaVersion"] ?: local["schemaVersion"]
        merged["exportedAt"] = System.currentTimeMillis().toString()

        for (table in idTables) {
            val localArr = (local[table] as? List<Map<String, Any?>>) ?: emptyList()
            val remoteArr = (remote[table] as? List<Map<String, Any?>>) ?: emptyList()
            merged[table] = mergeTableById(localArr, remoteArr)
        }

        for (table in specialTables) {
            val localArr = (local[table] as? List<Map<String, Any?>>) ?: emptyList()
            val remoteArr = (remote[table] as? List<Map<String, Any?>>) ?: emptyList()
            merged[table] = mergeTableSpecial(table, localArr, remoteArr)
        }

        return toJson(merged)
    }

    private fun mergeTableById(local: List<Map<String, Any?>>, remote: List<Map<String, Any?>>): List<Map<String, Any?>> {
        val byId = mutableMapOf<String, MutableMap<String, Any?>>()

        for (row in local) {
            val id = row["id"] as? String ?: continue
            byId[id] = row.toMutableMap()
        }

        for (row in remote) {
            val id = row["id"] as? String ?: continue
            val existing = byId[id]
            if (existing == null) {
                byId[id] = row.toMutableMap()
            } else {
                val localUpdated = updatedAt(existing)
                val remoteUpdated = updatedAt(row)
                if (remoteUpdated >= localUpdated) {
                    existing.putAll(row.toMutableMap())
                }
            }
        }

        return byId.values.toList()
    }

    private fun mergeTableSpecial(table: String, local: List<Map<String, Any?>>, remote: List<Map<String, Any?>>): List<Map<String, Any?>> {
        return when (table) {
            "transaction_tags" -> mergeTransactionTags(local, remote)
            "meta" -> mergeMeta(local, remote)
            else -> local
        }
    }

    private fun mergeTransactionTags(local: List<Map<String, Any?>>, remote: List<Map<String, Any?>>): List<Map<String, Any?>> {
        val byKey = mutableMapOf<String, MutableMap<String, Any?>>()

        for (row in local) {
            val key = "${row["transactionId"]}|${row["tagId"]}"
            byKey[key] = row.toMutableMap()
        }

        for (row in remote) {
            val key = "${row["transactionId"]}|${row["tagId"]}"
            val existing = byKey[key]
            if (existing == null) {
                byKey[key] = row.toMutableMap()
            } else {
                val localUpdated = updatedAt(existing)
                val remoteUpdated = updatedAt(row)
                if (remoteUpdated >= localUpdated) {
                    existing.putAll(row.toMutableMap())
                }
            }
        }

        return byKey.values.toList()
    }

    private fun mergeMeta(local: List<Map<String, Any?>>, remote: List<Map<String, Any?>>): List<Map<String, Any?>> {
        val byKey = mutableMapOf<String, MutableMap<String, Any?>>()

        for (row in local) {
            val key = row["key"] as? String ?: continue
            byKey[key] = row.toMutableMap()
        }

        for (row in remote) {
            val key = row["key"] as? String ?: continue
            val existing = byKey[key]
            if (existing == null) {
                byKey[key] = row.toMutableMap()
            } else {
                val localUpdated = updatedAt(existing)
                val remoteUpdated = updatedAt(row)
                if (remoteUpdated >= localUpdated) {
                    existing.putAll(row.toMutableMap())
                }
            }
        }

        return byKey.values.toList()
    }

    private fun updatedAt(row: Map<String, Any?>): Long {
        return (row["_updatedAt"] as? Long
            ?: (row["_updatedAt"] as? Int)?.toLong()
            ?: (row["_updatedAt"] as? String)?.toLongOrNull()
            ?: 0L)
    }

    /** মাসপ জসন স্ট্রিংে রূপান্তর (সাদা হ্যান্ড-রোলড) */
    private fun toJson(map: Map<String, Any?>): String {
        val sb = StringBuilder("{\n")
        val keys = map.keys.toList()
        keys.forEachIndexed { index, key ->
            sb.append("  \"$key\":")
            sb.append(valueToJson(map[key]))
            if (index < keys.size - 1) sb.append(",")
            sb.append("\n")
        }
        sb.append("}")
        return sb.toString()
    }

    private fun valueToJson(v: Any?): String {
        return when (v) {
            null -> "null"
            is String -> "\"" + v.replace("\\", "\\\\").replace("\"", "\\\"").replace("\n", "\\n") + "\""
            is Long, is Int -> v.toString()
            is Double -> v.toString()
            is Boolean -> v.toString()
            is List<*> -> listToJson(v)
            is Map<*, *> -> mapToJson(v)
            else -> "\"$v\""
        }
    }

    private fun listToJson(list: List<*>): String {
        if (list.isEmpty()) return "[]"
        val sb = StringBuilder("[\n")
        list.forEachIndexed { index, item ->
            sb.append("  ")
            sb.append(valueToJson(item))
            if (index < list.size - 1) sb.append(",")
            sb.append("\n")
        }
        sb.append("]")
        return sb.toString()
    }

    private fun mapToJson(map: Map<*, *>): String {
        if (map.isEmpty()) return "{}"
        val sb = StringBuilder("{\n")
        map.entries.forEachIndexed { index, (k, v) ->
            sb.append("  \"$k\":")
            sb.append(valueToJson(v))
            if (index < map.size - 1) sb.append(",")
            sb.append("\n")
        }
        sb.append("}")
        return sb.toString()
    }

    /** খুব সহজ জসন পার্সার — শুধুমাত্র স্ন্যাপশট ফরম্যাটের জন্য। */
    private class SimpleJsonParser(private val json: String) {
        private var pos = 0
        private var root: Map<String, Any?>? = null

        fun parseObject(): Map<String, Any?> {
            val map = mutableMapOf<String, Any?>()
            skipWhitespace()
            expect('{')
            skipWhitespace()
            if (peek() == '}') { pos++; return map }
            while (true) {
                skipWhitespace()
                val key = parseString()
                skipWhitespace()
                expect(':')
                skipWhitespace()
                map[key] = parseValue()
                skipWhitespace()
                if (peek() == ',') { pos++; continue }
                if (peek() == '}') { pos++; break }
            }
            root = map
            return map
        }

        fun parseArray(): List<Map<String, Any?>> {
            val list = mutableListOf<Map<String, Any?>>()
            skipWhitespace()
            expect('[')
            skipWhitespace()
            if (peek() == ']') { pos++; return list }
            while (true) {
                skipWhitespace()
                list += parseObject()
                skipWhitespace()
                if (peek() == ',') { pos++; continue }
                if (peek() == ']') { pos++; break }
            }
            return list
        }

        fun getArray(key: String): List<Map<String, Any?>> {
            return root?.get(key) as? List<Map<String, Any?>> ?: emptyList()
        }

        private fun parseValue(): Any? {
            skipWhitespace()
            return when (peek()) {
                '"' -> parseString()
                '{' -> parseObject()
                '[' -> parseArray()
                't', 'f' -> parseBoolean()
                'n' -> { pos += 4; null }
                else -> parseNumber()
            }
        }

        private fun parseString(): String {
            pos++
            val sb = StringBuilder()
            while (pos < json.length) {
                val c = json[pos]
                if (c == '\\') {
                    pos++
                    val esc = json[pos]
                    sb.append(when (esc) {
                        '"' -> '"'
                        '\\' -> '\\'
                        '/' -> '/'
                        'b' -> '\b'
                        'f' -> '\u000C'
                        'n' -> '\n'
                        'r' -> '\r'
                        't' -> '\t'
                        else -> esc
                    })
                    pos++
                } else if (c == '"') {
                    pos++
                    return sb.toString()
                } else {
                    sb.append(c)
                    pos++
                }
            }
            return sb.toString()
        }

        private fun parseNumber(): Any? {
            val start = pos
            while (pos < json.length && (json[pos].isDigit() || json[pos] == '.' || json[pos] == '-' || json[pos] == 'e' || json[pos] == 'E' || json[pos] == '+')) pos++
            val num = json.substring(start, pos)
            return if (num.contains(".") || num.contains("e") || num.contains("E")) num.toDouble() else num.toLong()
        }

        private fun parseBoolean(): Boolean {
            val result = json.startsWith("true", pos)
            pos += if (result) 4 else 5
            return result
        }

        private fun skipWhitespace() {
            while (pos < json.length && json[pos].isWhitespace()) pos++
        }

        private fun peek(): Char = if (pos < json.length) json[pos] else '\u0000'

        private fun expect(c: Char) {
            skipWhitespace()
            if (pos < json.length && json[pos] == c) pos++
        }
    }
}
