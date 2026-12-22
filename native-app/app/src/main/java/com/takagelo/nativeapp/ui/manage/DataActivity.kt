package com.takagelo.nativeapp.ui.manage

import android.app.Activity
import android.app.AlertDialog
import android.content.Intent
import android.net.Uri
import android.os.Bundle
import android.text.InputType
import android.widget.EditText
import android.widget.Toast
import com.takagelo.nativeapp.data.AccountDao
import com.takagelo.nativeapp.data.CategoryDao
import com.takagelo.nativeapp.data.DbHelper
import com.takagelo.nativeapp.data.PictureDao
import com.takagelo.nativeapp.data.TagDao
import com.takagelo.nativeapp.data.TemplateDao
import com.takagelo.nativeapp.data.TransactionDao
import com.takagelo.nativeapp.data.newId
import com.takagelo.nativeapp.domain.BackupCrypto
import com.takagelo.nativeapp.domain.Csv
import com.takagelo.nativeapp.domain.Money
import com.takagelo.nativeapp.domain.model.Account
import com.takagelo.nativeapp.domain.model.Category
import com.takagelo.nativeapp.domain.model.CategoryType
import com.takagelo.nativeapp.domain.model.Tag
import com.takagelo.nativeapp.domain.model.TagGroup
import com.takagelo.nativeapp.domain.model.Template
import com.takagelo.nativeapp.domain.model.Transaction
import com.takagelo.nativeapp.domain.model.TxType
import com.takagelo.nativeapp.ui.Ui
import org.json.JSONArray
import org.json.JSONObject
import java.text.SimpleDateFormat
import java.util.Locale

/**
 * Data management (Phase 4): CSV export/import (own parser/writer) and
 * encrypted backup/restore (passphrase, AES-GCM) via the Storage Access
 * Framework. Backup JSON covers accounts/categories/transactions/tags/
 * transaction_tags/templates; picture files stay on device (paths only).
 */
class DataActivity : Activity() {

    private lateinit var helper: DbHelper
    private lateinit var accountDao: AccountDao
    private lateinit var categoryDao: CategoryDao
    private lateinit var transactionDao: TransactionDao
    private lateinit var tagDao: TagDao
    private lateinit var templateDao: TemplateDao

    private var pendingPassphrase: String = ""

    override fun onCreate(savedInstanceState: Bundle?) {
        Ui.apply(this)
        super.onCreate(savedInstanceState)
        helper = DbHelper(this)
        accountDao = AccountDao(helper)
        categoryDao = CategoryDao(helper)
        transactionDao = TransactionDao(helper)
        tagDao = TagDao(helper)
        templateDao = TemplateDao(helper)

        val root = Ui.screenRoot(this)
        Ui.installTopBar(this, "Data & backup")
        root.addView(Ui.bodyText(this, "Export/import and encrypted backup. Backup files contain your data — keep the passphrase safe."))
        root.addView(Ui.button(this, "Export transactions (CSV)") {
            createDocument("takagelo-export.csv", "text/csv", REQUEST_EXPORT_CSV)
        })
        root.addView(Ui.button(this, "Import transactions (CSV)") {
            openDocument(REQUEST_IMPORT_CSV)
        })
        root.addView(Ui.button(this, "Backup (encrypted)") {
            promptPassphrase("Backup passphrase") { passphrase ->
                pendingPassphrase = passphrase
                createDocument("takagelo-backup.enc.json", "application/json", REQUEST_EXPORT_BACKUP)
            }
        })
        root.addView(Ui.button(this, "Restore backup (encrypted)") {
            openDocument(REQUEST_IMPORT_BACKUP)
        })
        root.addView(Ui.bodyText(this, "CSV import columns: date, amount, type, category, account, comment (headers or this order). Amounts can be negative for expense. Dates: yyyy-MM-dd, dd/MM/yyyy or epoch millis. Unknown accounts/categories are created automatically."))
    }

    // ---------- SAF helpers ----------

    private fun createDocument(name: String, mime: String, code: Int) {
        val intent = Intent(Intent.ACTION_CREATE_DOCUMENT).apply {
            addCategory(Intent.CATEGORY_OPENABLE)
            type = mime
            putExtra(Intent.EXTRA_TITLE, name)
        }
        startActivityForResult(intent, code)
    }

    private fun openDocument(code: Int) {
        val intent = Intent(Intent.ACTION_OPEN_DOCUMENT).apply {
            addCategory(Intent.CATEGORY_OPENABLE)
            type = "*/*"
        }
        startActivityForResult(intent, code)
    }

    private fun writeTo(uri: Uri, content: String) {
        contentResolver.openOutputStream(uri, "wt")?.use { it.write(content.toByteArray(Charsets.UTF_8)) }
    }

    private fun readFrom(uri: Uri): String? =
        try {
            contentResolver.openInputStream(uri)?.use { it.readBytes().toString(Charsets.UTF_8) }
        } catch (_: Exception) { null }

    private fun promptPassphrase(title: String, onOk: (String) -> Unit) {
        val input = EditText(this).apply {
            hint = "Passphrase"
            inputType = InputType.TYPE_CLASS_TEXT or InputType.TYPE_TEXT_VARIATION_PASSWORD
        }
        AlertDialog.Builder(this)
            .setTitle(title)
            .setView(input)
            .setPositiveButton("Continue") { _, _ ->
                val value = input.text.toString()
                if (value.length < 4) toast("Passphrase too short (min 4 characters)")
                else onOk(value)
            }
            .setNegativeButton("Cancel", null)
            .show()
    }

    @Deprecated("SAF result routing; migrate to ActivityResultContract later")
    override fun onActivityResult(requestCode: Int, resultCode: Int, data: Intent?) {
        super.onActivityResult(requestCode, resultCode, data)
        if (resultCode != RESULT_OK) return
        val uri = data?.data ?: return
        try {
            when (requestCode) {
                REQUEST_EXPORT_CSV -> {
                    writeTo(uri, buildCsv())
                    toast("Exported")
                }
                REQUEST_IMPORT_CSV -> {
                    val text = readFrom(uri) ?: run { toast("Could not read file"); return }
                    val count = importCsv(text)
                    toast("Imported $count transactions")
                }
                REQUEST_EXPORT_BACKUP -> {
                    writeTo(uri, BackupCrypto.encrypt(buildBackupJson(), pendingPassphrase))
                    toast("Backup saved")
                }
                REQUEST_IMPORT_BACKUP -> {
                    val text = readFrom(uri) ?: run { toast("Could not read file"); return }
                    promptPassphrase("Restore passphrase") { passphrase ->
                        try {
                            val json = BackupCrypto.decrypt(text, passphrase)
                            restoreBackupJson(json)
                            toast("Backup restored")
                        } catch (_: Exception) {
                            toast("Wrong passphrase or corrupt backup")
                        }
                    }
                }
            }
        } catch (e: Exception) {
            toast("Failed: ${e.message ?: "unknown error"}")
        }
    }

    // ---------- CSV ----------

    private val dateOut = SimpleDateFormat("yyyy-MM-dd HH:mm:ss", Locale.US)

    private fun buildCsv(): String {
        val accounts = accountDao.allActive().associateBy { it.id }
        val categories = categoryDao.allActive().associateBy { it.id }
        val txTags = tagDao.tagsByTransaction()
        val tagNames = tagDao.tags().associate { it.id to it.name }
        val rows = mutableListOf(
            listOf("id", "date", "type", "category", "account", "destination_account", "amount", "destination_amount", "currency", "comment", "tags", "latitude", "longitude"),
        )
        for (tx in transactionDao.allActive().sortedBy { it.timeSequenceId }) {
            val typeLabel = when (tx.type) {
                TxType.INCOME -> "income"
                TxType.EXPENSE -> "expense"
                TxType.TRANSFER -> "transfer"
                else -> "balance"
            }
            val signed = if (tx.type == TxType.EXPENSE) -tx.sourceAmountMinor else tx.sourceAmountMinor
            rows += listOf(
                tx.id,
                dateOut.format(java.util.Date(tx.time)),
                typeLabel,
                categories[tx.categoryId]?.name ?: "",
                accounts[tx.sourceAccountId]?.name ?: "",
                accounts[tx.destinationAccountId]?.name ?: "",
                formatDecimal(signed),
                if (tx.type == TxType.TRANSFER) formatDecimal(tx.destinationAmountMinor) else "",
                accounts[tx.sourceAccountId]?.currency ?: "",
                tx.comment,
                (txTags[tx.id] ?: emptySet()).mapNotNull { tagNames[it] }.joinToString(";"),
                tx.latitude?.toString() ?: "",
                tx.longitude?.toString() ?: "",
            )
        }
        return Csv.write(rows)
    }

    private fun formatDecimal(minor: Long): String {
        val sign = if (minor < 0) "-" else ""
        val abs = kotlin.math.abs(minor)
        return "$sign${abs / 100}.${(abs % 100).toString().padStart(2, '0')}"
    }

    private fun importCsv(text: String): Int {
        val rows = Csv.parse(text)
        if (rows.isEmpty()) return 0
        val header = rows.first().map { it.trim().lowercase() }
        val hasHeader = header.any { it in HEADER_NAMES }
        val col = mutableMapOf<String, Int>()
        if (hasHeader) {
            header.forEachIndexed { index, name ->
                when (name) {
                    "date", "time", "timestamp" -> col["date"] = index
                    "amount", "value" -> col["amount"] = index
                    "type" -> col["type"] = index
                    "category" -> col["category"] = index
                    "account", "source_account" -> col["account"] = index
                    "destination_account", "destination account", "to_account" -> col["destination"] = index
                    "comment", "description", "note", "memo" -> col["comment"] = index
                    "currency" -> col["currency"] = index
                }
            }
            if ("amount" !in col) col["amount"] = 1
            if ("date" !in col) col["date"] = 0
        } else {
            col["date"] = 0; col["amount"] = 1; col["comment"] = 2
        }
        fun cell(row: List<String>, key: String): String =
            col[key]?.let { row.getOrNull(it) }?.trim() ?: ""

        var count = 0
        val dataRows = if (hasHeader) rows.drop(1) else rows
        for (row in dataRows) {
            val amountMinor = Money.parse(cell(row, "amount").replace("+", "")) ?: continue
            val typeText = cell(row, "type").lowercase()
            val type = when {
                "transfer" in typeText -> TxType.TRANSFER
                "income" in typeText || "credit" in typeText -> TxType.INCOME
                "expense" in typeText || "debit" in typeText -> TxType.EXPENSE
                amountMinor < 0 -> TxType.EXPENSE
                else -> TxType.INCOME
            }
            val currency = cell(row, "currency").uppercase().ifEmpty { Ui.defaultCurrency(this) }
            val accountName = cell(row, "account").ifEmpty { "Cash" }
            val source = findOrCreateAccount(accountName, currency)
            val dest = if (type == TxType.TRANSFER) {
                val destName = cell(row, "destination").ifEmpty { "Cash" }
                findOrCreateAccount(destName, currency)
            } else null
            val categoryName = cell(row, "category")
            val categoryId = if (categoryName.isNotEmpty()) {
                findOrCreateCategory(categoryName, type).id
            } else ""
            val time = parseDate(cell(row, "date")) ?: System.currentTimeMillis()
            transactionDao.insert(
                Transaction(
                    id = newId(),
                    timeSequenceId = transactionDao.nextTimeSequenceId(),
                    type = type,
                    categoryId = categoryId,
                    time = time,
                    utcOffsetMinutes = 0,
                    sourceAccountId = source.id,
                    destinationAccountId = dest?.id ?: "0",
                    sourceAmountMinor = kotlin.math.abs(amountMinor),
                    destinationAmountMinor = if (type == TxType.TRANSFER) kotlin.math.abs(amountMinor) else 0,
                    comment = cell(row, "comment"),
                )
            )
            count++
        }
        return count
    }

    private fun findOrCreateAccount(name: String, currency: String): Account {
        accountDao.allActive().firstOrNull {
            it.name.equals(name, ignoreCase = true) && it.currency.equals(currency, ignoreCase = true)
        }?.let { return it }
        val account = Account(id = newId(), name = name, currency = currency)
        accountDao.insert(account)
        return account
    }

    private fun findOrCreateCategory(name: String, txType: Int): Category {
        val wanted = when (txType) {
            TxType.INCOME -> CategoryType.INCOME
            TxType.TRANSFER -> CategoryType.TRANSFER
            else -> CategoryType.EXPENSE
        }
        categoryDao.allActive().firstOrNull {
            it.name.equals(name, ignoreCase = true) && it.type == wanted
        }?.let { return it }
        val category = Category(id = newId(), name = name, type = wanted)
        categoryDao.insert(category)
        return category
    }

    private fun parseDate(text: String): Long? {
        val trimmed = text.trim()
        if (trimmed.isEmpty()) return null
        trimmed.toLongOrNull()?.let { if (it > 1_000_000_000_000L) return it }
        val patterns = listOf(
            "yyyy-MM-dd HH:mm:ss", "yyyy-MM-dd'T'HH:mm:ss", "yyyy-MM-dd",
            "dd/MM/yyyy HH:mm:ss", "dd/MM/yyyy", "MM/dd/yyyy", "dd-MM-yyyy",
        )
        for (pattern in patterns) {
            try {
                val format = SimpleDateFormat(pattern, Locale.US)
                format.isLenient = false
                return format.parse(trimmed)?.time
            } catch (_: Exception) { }
        }
        return null
    }

    // ---------- encrypted backup ----------

    private fun buildBackupJson(): String {
        val root = JSONObject()
        root.put("app", "TakaGeloNative")
        root.put("version", 1)

        val accountsJson = JSONArray()
        for (a in accountDao.allActive()) {
            accountsJson.put(JSONObject().apply {
                put("id", a.id); put("name", a.name); put("parentId", a.parentId)
                put("category", a.category); put("type", a.type); put("currency", a.currency)
                put("initialBalanceMinor", a.initialBalanceMinor); put("balanceTime", a.balanceTime)
                put("color", a.color); put("comment", a.comment); put("displayOrder", a.displayOrder)
                put("visible", a.visible)
            })
        }
        root.put("accounts", accountsJson)

        val categoriesJson = JSONArray()
        for (c in categoryDao.allActive()) {
            categoriesJson.put(JSONObject().apply {
                put("id", c.id); put("name", c.name); put("parentId", c.parentId); put("type", c.type)
                put("color", c.color); put("comment", c.comment); put("displayOrder", c.displayOrder)
                put("visible", c.visible)
            })
        }
        root.put("categories", categoriesJson)

        val txJson = JSONArray()
        for (tx in transactionDao.allActive()) {
            txJson.put(JSONObject().apply {
                put("id", tx.id); put("timeSequenceId", tx.timeSequenceId); put("type", tx.type)
                put("categoryId", tx.categoryId); put("time", tx.time)
                put("utcOffsetMinutes", tx.utcOffsetMinutes)
                put("sourceAccountId", tx.sourceAccountId); put("destinationAccountId", tx.destinationAccountId)
                put("sourceAmountMinor", tx.sourceAmountMinor)
                put("destinationAmountMinor", tx.destinationAmountMinor)
                put("hideAmount", tx.hideAmount); put("comment", tx.comment)
                if (tx.latitude != null) put("latitude", tx.latitude)
                if (tx.longitude != null) put("longitude", tx.longitude)
            })
        }
        root.put("transactions", txJson)

        val groupsJson = JSONArray()
        for (g in tagDao.groups()) {
            groupsJson.put(JSONObject().apply { put("id", g.id); put("name", g.name); put("displayOrder", g.displayOrder) })
        }
        root.put("tagGroups", groupsJson)

        val tagsJson = JSONArray()
        for (t in tagDao.tags()) {
            tagsJson.put(JSONObject().apply {
                put("id", t.id); put("name", t.name); put("groupId", t.groupId)
                put("displayOrder", t.displayOrder); put("hidden", t.hidden)
            })
        }
        root.put("tags", tagsJson)

        val txTagsJson = JSONArray()
        for ((txId, tagIds) in tagDao.tagsByTransaction()) {
            for (tagId in tagIds) {
                txTagsJson.put(JSONObject().apply { put("transactionId", txId); put("tagId", tagId) })
            }
        }
        root.put("transactionTags", txTagsJson)

        val templatesJson = JSONArray()
        for (t in templateDao.allActive()) {
            templatesJson.put(JSONObject().apply {
                put("id", t.id); put("name", t.name); put("templateType", t.templateType)
                put("type", t.type); put("categoryId", t.categoryId)
                put("sourceAccountId", t.sourceAccountId); put("destinationAccountId", t.destinationAccountId)
                put("sourceAmountMinor", t.sourceAmountMinor)
                put("destinationAmountMinor", t.destinationAmountMinor)
                put("comment", t.comment)
                t.frequencyType?.let { put("frequencyType", it) }
                t.nextScheduledTime?.let { put("nextScheduledTime", it) }
                t.scheduledEndDate?.let { put("scheduledEndDate", it) }
                put("scheduledStatus", t.scheduledStatus)
            })
        }
        root.put("templates", templatesJson)
        return root.toString()
    }

    private fun restoreBackupJson(jsonText: String) {
        val root = JSONObject(jsonText)
        val db = helper.writableDatabase
        // Replace everything (single-user local app). Pictures stay on device.
        for (table in listOf("transaction_tags", "pictures", "templates", "tags", "tag_groups", "transactions", "categories", "accounts")) {
            db.delete(table, null, null)
        }
        db.delete("meta", "key = 'timeSequenceId'", null)

        fun arr(key: String): JSONArray = root.optJSONArray(key) ?: JSONArray()

        for (i in 0 until arr("accounts").length()) {
            val o = arr("accounts").getJSONObject(i)
            accountDao.insert(Account(
                id = o.getString("id"), name = o.optString("name"), parentId = o.optString("parentId", "0"),
                category = o.optInt("category", 1), type = o.optInt("type", 1),
                currency = o.optString("currency", "BDT"),
                initialBalanceMinor = o.optLong("initialBalanceMinor"),
                balanceTime = o.optLong("balanceTime"),
                color = o.optInt("color"), comment = o.optString("comment"),
                displayOrder = o.optInt("displayOrder"), visible = o.optBoolean("visible", true),
            ))
        }
        for (i in 0 until arr("categories").length()) {
            val o = arr("categories").getJSONObject(i)
            categoryDao.insert(Category(
                id = o.getString("id"), name = o.optString("name"), parentId = o.optString("parentId", "0"),
                type = o.optInt("type", CategoryType.EXPENSE), color = o.optInt("color"),
                comment = o.optString("comment"), displayOrder = o.optInt("displayOrder"),
                visible = o.optBoolean("visible", true),
            ))
        }
        var maxSeq = 0L
        for (i in 0 until arr("transactions").length()) {
            val o = arr("transactions").getJSONObject(i)
            val seq = o.optLong("timeSequenceId")
            if (seq > maxSeq) maxSeq = seq
            transactionDao.insert(Transaction(
                id = o.getString("id"), timeSequenceId = seq, type = o.optInt("type", TxType.EXPENSE),
                categoryId = o.optString("categoryId"), time = o.optLong("time"),
                utcOffsetMinutes = o.optInt("utcOffsetMinutes"),
                sourceAccountId = o.optString("sourceAccountId"),
                destinationAccountId = o.optString("destinationAccountId", "0"),
                sourceAmountMinor = o.optLong("sourceAmountMinor"),
                destinationAmountMinor = o.optLong("destinationAmountMinor"),
                hideAmount = o.optBoolean("hideAmount"),
                comment = o.optString("comment"),
                latitude = if (o.has("latitude")) o.optDouble("latitude") else null,
                longitude = if (o.has("longitude")) o.optDouble("longitude") else null,
            ))
        }
        // Restore the sequence counter so new transactions keep ordering.
        android.content.ContentValues().apply {
            put("key", "timeSequenceId"); put("value", maxSeq.toString())
        }.let { db.insert("meta", null, it) }

        for (i in 0 until arr("tagGroups").length()) {
            val o = arr("tagGroups").getJSONObject(i)
            tagDao.insertGroup(TagGroup(o.getString("id"), o.optString("name"), o.optInt("displayOrder")))
        }
        for (i in 0 until arr("tags").length()) {
            val o = arr("tags").getJSONObject(i)
            tagDao.insertTag(Tag(
                id = o.getString("id"), name = o.optString("name"), groupId = o.optString("groupId"),
                displayOrder = o.optInt("displayOrder"), hidden = o.optBoolean("hidden"),
            ))
        }
        val txTagMap = mutableMapOf<String, MutableSet<String>>()
        for (i in 0 until arr("transactionTags").length()) {
            val o = arr("transactionTags").getJSONObject(i)
            txTagMap.getOrPut(o.getString("transactionId")) { mutableSetOf() } += o.getString("tagId")
        }
        for ((txId, tagIds) in txTagMap) tagDao.setTransactionTags(txId, tagIds)

        for (i in 0 until arr("templates").length()) {
            val o = arr("templates").getJSONObject(i)
            templateDao.insert(Template(
                id = o.getString("id"), name = o.optString("name"),
                templateType = o.optInt("templateType", 1), type = o.optInt("type", TxType.EXPENSE),
                categoryId = o.optString("categoryId"),
                sourceAccountId = o.optString("sourceAccountId"),
                destinationAccountId = o.optString("destinationAccountId", "0"),
                sourceAmountMinor = o.optLong("sourceAmountMinor"),
                destinationAmountMinor = o.optLong("destinationAmountMinor"),
                comment = o.optString("comment"),
                frequencyType = if (o.has("frequencyType")) o.optInt("frequencyType") else null,
                nextScheduledTime = if (o.has("nextScheduledTime")) o.optLong("nextScheduledTime") else null,
                scheduledEndDate = if (o.has("scheduledEndDate")) o.optLong("scheduledEndDate") else null,
                scheduledStatus = o.optInt("scheduledStatus"),
            ))
        }
    }

    private fun toast(message: String) = Toast.makeText(this, message, Toast.LENGTH_SHORT).show()

    companion object {
        private const val REQUEST_EXPORT_CSV = 101
        private const val REQUEST_IMPORT_CSV = 102
        private const val REQUEST_EXPORT_BACKUP = 103
        private const val REQUEST_IMPORT_BACKUP = 104
        private val HEADER_NAMES = setOf(
            "date", "time", "timestamp", "amount", "value", "type",
            "category", "account", "source_account", "destination_account",
            "to_account", "comment", "description", "note", "memo", "currency",
        )
    }
}
