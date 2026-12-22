package com.takagelo.nativeapp.ui.manage

import android.database.sqlite.SQLiteDatabase
import android.database.Cursor
import com.takagelo.nativeapp.data.DbHelper

/**
 * ডাটাবেসের পুরো ডেটা একটা JSON স্ন্যাপশটে এক্সপোর্ট করে, আর JSON থেকে আমদানি (ইমপোর্ট) করে।
 * গুগেল ড্রাইভ ব্যাকআপের জন্য একই ফরম্যাট ব্যবহার হবে।
 */
object DriveBackup {

    private val dateFmt = java.text.SimpleDateFormat("yyyy-MM-dd'T'HH:mm:ss.SSS'Z'", java.util.Locale.US)

    /** পুরো ডাটাবেস একটা JSON স্ট্রিংয়ে রূপান্তর করে (এক্সপোর্ট)। */
    fun exportSnapshot(db: SQLiteDatabase): String {
        return buildJsonString(db)
    }

    private fun buildJsonString(db: SQLiteDatabase): String {
        return """
        {
          "schemaVersion": ${DbHelper.SCHEMA_VERSION},
          "exportedAt": "${nowIso()}",
          "accounts": ${queryList(db, "accounts", arrayOf(
              "id","name","parentId","category","type","currency","initialBalanceMinor",
              "balanceTime","color","comment","displayOrder","visible",
              "creditCardStatementDate","creditCardLimitMinor","lastReconciledTime",
              "_updatedAt","_deletedAt"
          ))},
          "categories": ${queryList(db, "categories", arrayOf(
              "id","name","parentId","type","color","comment","displayOrder","visible",
              "_updatedAt","_deletedAt"
          ))},
          "transactions": ${queryList(db, "transactions", arrayOf(
              "id","timeSequenceId","type","categoryId","time","utcOffsetMinutes",
              "sourceAccountId","destinationAccountId","sourceAmountMinor",
              "destinationAmountMinor","hideAmount","comment","latitude","longitude",
              "_updatedAt","_deletedAt"
          ))},
          "tag_groups": ${queryList(db, "tag_groups", arrayOf(
              "id","name","displayOrder","_updatedAt","_deletedAt"
          ))},
          "tags": ${queryList(db, "tags", arrayOf(
              "id","name","groupId","displayOrder","hidden","_updatedAt","_deletedAt"
          ))},
          "transaction_tags": ${queryList(db, "transaction_tags", arrayOf("transactionId","tagId"))},
          "templates": ${queryList(db, "templates", arrayOf(
              "id","name","templateType","type","categoryId","sourceAccountId",
              "destinationAccountId","sourceAmountMinor","destinationAmountMinor","comment",
              "frequencyType","nextScheduledTime","scheduledEndDate","scheduledStatus",
              "timeZone","utcOffsetMinutes","displayOrder","hidden","_updatedAt","_deletedAt"
          ))},
          "pictures": ${queryList(db, "pictures", arrayOf("id","transactionId","filePath","_updatedAt","_deletedAt"))},
          "meta": ${queryList(db, "meta", arrayOf("key","value"))}
        }
        """.trimIndent()
    }

    private fun queryList(db: SQLiteDatabase, table: String, columns: Array<String>): String {
        val rows = mutableListOf<Map<String, Any?>>()
        db.query(table, columns, null, null, null, null, null).use { c ->
            while (c.moveToNext()) {
                val row = mutableMapOf<String, Any?>()
                for (i in columns.indices) {
                    val col = columns[i]
                    row[col] = when {
                        c.isNull(i) -> null
                        c.getType(i) == Cursor.FIELD_TYPE_INTEGER -> c.getLong(i)
                        c.getType(i) == Cursor.FIELD_TYPE_FLOAT -> c.getDouble(i)
                        else -> c.getString(i)
                    }
                }
                rows += row
            }
        }
        return rowsToJson(rows)
    }

    private fun rowsToJson(rows: List<Map<String, Any?>>): String {
        if (rows.isEmpty()) return "[]"
        val sb = StringBuilder("[\n")
        rows.forEachIndexed { index, row ->
            sb.append("  {")
            val entries = row.entries.joinToString(",") { (k, v) ->
                "\"$k\":${valueToJson(v)}"
            }
            sb.append(entries)
            sb.append("}")
            if (index < rows.size - 1) sb.append(",")
            sb.append("\n")
        }
        sb.append("]")
        return sb.toString()
    }

    private fun valueToJson(v: Any?): String {
        return when (v) {
            null -> "null"
            is String -> "\"" + v.replace("\\", "\\\\").replace("\"", "\\\"").replace("\n", "\\n") + "\""
            is Long, is Int -> v.toString()
            is Double -> v.toString()
            is Boolean -> v.toString()
            else -> "\"$v\""
        }
    }

    private fun nowIso(): String = dateFmt.format(java.util.Date())

    /**
     * JSON স্ন্যাপশট থেকে ডাটাবেসে ডেটা আমদানি করে (ইমপোর্ট)। আগের ডেটা মুছে ফেলে নতুন লোড করে।
     * সিঙ্কের জন্য মার্জ লজিক আলাদা থেকে ডাকা হবে।
     */
    fun importSnapshot(db: SQLiteDatabase, json: String) {
        val parser = SimpleJsonParser(json)
        val root = parser.parseObject()
        val getArray = { key: String -> (root[key] as? List<Map<String, Any?>>) ?: emptyList() }
        val tables = mapOf(
            "accounts" to { db.execSQL("DELETE FROM accounts"); insertList(db, "accounts", getArray("accounts"), accountColumns()) },
            "categories" to { db.execSQL("DELETE FROM categories"); insertList(db, "categories", getArray("categories"), categoryColumns()) },
            "transactions" to { db.execSQL("DELETE FROM transactions"); insertList(db, "transactions", getArray("transactions"), txColumns()) },
            "tag_groups" to { db.execSQL("DELETE FROM tag_groups"); insertList(db, "tag_groups", getArray("tag_groups"), tgColumns()) },
            "tags" to { db.execSQL("DELETE FROM tags"); insertList(db, "tags", getArray("tags"), tagColumns()) },
            "transaction_tags" to { db.execSQL("DELETE FROM transaction_tags"); insertList(db, "transaction_tags", getArray("transaction_tags"), ttColumns()) },
            "templates" to { db.execSQL("DELETE FROM templates"); insertList(db, "templates", getArray("templates"), templateColumns()) },
            "pictures" to { db.execSQL("DELETE FROM pictures"); insertList(db, "pictures", getArray("pictures"), picColumns()) },
            "meta" to { db.execSQL("DELETE FROM meta"); insertList(db, "meta", getArray("meta"), metaColumns()) },
        )
        tables.values.forEach { it() }
    }

    private fun accountColumns() = listOf("id","name","parentId","category","type","currency","initialBalanceMinor","balanceTime","color","comment","displayOrder","visible","creditCardStatementDate","creditCardLimitMinor","lastReconciledTime","_updatedAt","_deletedAt")
    private fun categoryColumns() = listOf("id","name","parentId","type","color","comment","displayOrder","visible","_updatedAt","_deletedAt")
    private fun txColumns() = listOf("id","timeSequenceId","type","categoryId","time","utcOffsetMinutes","sourceAccountId","destinationAccountId","sourceAmountMinor","destinationAmountMinor","hideAmount","comment","latitude","longitude","_updatedAt","_deletedAt")
    private fun tgColumns() = listOf("id","name","displayOrder","_updatedAt","_deletedAt")
    private fun tagColumns() = listOf("id","name","groupId","displayOrder","hidden","_updatedAt","_deletedAt")
    private fun ttColumns() = listOf("transactionId","tagId")
    private fun templateColumns() = listOf("id","name","templateType","type","categoryId","sourceAccountId","destinationAccountId","sourceAmountMinor","destinationAmountMinor","comment","frequencyType","nextScheduledTime","scheduledEndDate","scheduledStatus","timeZone","utcOffsetMinutes","displayOrder","hidden","_updatedAt","_deletedAt")
    private fun picColumns() = listOf("id","transactionId","filePath","_updatedAt","_deletedAt")
    private fun metaColumns() = listOf("key","value")

    private fun insertList(db: SQLiteDatabase, table: String, arr: List<Map<String, Any?>>, columns: List<String>) {
        val sql = "INSERT INTO $table (${columns.joinToString(",")}) VALUES (${columns.map { "?" }.joinToString(",")})"
        db.beginTransaction()
        try {
            val stmt = db.compileStatement(sql)
            for (row in arr) {
                for (i in columns.indices) {
                    val v = row[columns[i]]
                    when (v) {
                        null -> stmt.bindNull(i + 1)
                        is Long -> stmt.bindLong(i + 1, v)
                        is Double -> stmt.bindDouble(i + 1, v)
                        is String -> stmt.bindString(i + 1, v)
                        is Int -> stmt.bindLong(i + 1, v.toLong())
                        else -> stmt.bindString(i + 1, v.toString())
                    }
                }
                stmt.executeInsert()
                stmt.clearBindings()
            }
            db.setTransactionSuccessful()
        } finally {
            db.endTransaction()
        }
    }

    /** খুব সহজ হ্যান্ড-রোল্লড JSON পার্সার — শুধুমাত্র আমাদের স্ন্যাপশট ফরম্যাটের জন্য। */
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
