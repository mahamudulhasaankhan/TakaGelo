package com.takagelo.nativeapp.data

import android.content.ContentValues
import android.database.sqlite.SQLiteDatabase
import com.takagelo.nativeapp.domain.model.Account
import com.takagelo.nativeapp.domain.model.Category
import com.takagelo.nativeapp.domain.model.Picture
import com.takagelo.nativeapp.domain.model.Tag
import com.takagelo.nativeapp.domain.model.TagGroup
import com.takagelo.nativeapp.domain.model.Template
import com.takagelo.nativeapp.domain.model.Transaction
import java.util.UUID

fun newId(): String = UUID.randomUUID().toString()

class AccountDao(private val helper: DbHelper) {

    private fun toValues(a: Account, now: Long) = ContentValues().apply {
        put("id", a.id); put("name", a.name); put("parentId", a.parentId)
        put("category", a.category); put("type", a.type); put("currency", a.currency)
        put("initialBalanceMinor", a.initialBalanceMinor); put("balanceTime", a.balanceTime)
        put("color", a.color); put("comment", a.comment); put("displayOrder", a.displayOrder)
        put("visible", if (a.visible) 1 else 0)
        put("creditCardStatementDate", a.creditCardStatementDate)
        put("creditCardLimitMinor", a.creditCardLimitMinor)
        put("lastReconciledTime", a.lastReconciledTime)
        put("_updatedAt", now); put("_deletedAt", a.deletedAt)
    }

    fun insert(account: Account) {
        helper.writableDatabase.insert("accounts", null, toValues(account, System.currentTimeMillis()))
    }

    fun update(account: Account) {
        helper.writableDatabase.update(
            "accounts", toValues(account, System.currentTimeMillis()), "id = ?", arrayOf(account.id),
        )
    }

    fun softDelete(id: String) {
        val now = System.currentTimeMillis()
        val v = ContentValues().apply { put("_deletedAt", now); put("_updatedAt", now) }
        helper.writableDatabase.update("accounts", v, "id = ?", arrayOf(id))
    }

    fun updateReconciled(id: String, time: Long) {
        val v = ContentValues().apply {
            put("lastReconciledTime", time); put("_updatedAt", System.currentTimeMillis())
        }
        helper.writableDatabase.update("accounts", v, "id = ?", arrayOf(id))
    }

    fun allActive(): List<Account> {
        val result = mutableListOf<Account>()
        helper.readableDatabase.query(
            "accounts", null, "_deletedAt = 0", null, null, null, "displayOrder ASC, name ASC",
        ).use { c ->
            while (c.moveToNext()) {
                result += Account(
                    id = c.getString(0), name = c.getString(1), parentId = c.getString(2),
                    category = c.getInt(3), type = c.getInt(4), currency = c.getString(5),
                    initialBalanceMinor = c.getLong(6), balanceTime = c.getLong(7),
                    color = c.getInt(8), comment = c.getString(9), displayOrder = c.getInt(10),
                    visible = c.getInt(11) == 1,
                    creditCardStatementDate = if (c.isNull(12)) null else c.getInt(12),
                    creditCardLimitMinor = if (c.isNull(13)) null else c.getLong(13),
                    lastReconciledTime = if (c.isNull(14)) null else c.getLong(14),
                    updatedAt = c.getLong(15), deletedAt = c.getLong(16),
                )
            }
        }
        return result
    }

    fun countActive(): Int = allActive().size
}

class CategoryDao(private val helper: DbHelper) {

    private fun toValues(c: Category, now: Long) = ContentValues().apply {
        put("id", c.id); put("name", c.name); put("parentId", c.parentId); put("type", c.type)
        put("color", c.color); put("comment", c.comment); put("displayOrder", c.displayOrder)
        put("visible", if (c.visible) 1 else 0); put("_updatedAt", now); put("_deletedAt", c.deletedAt)
    }

    fun insert(category: Category) {
        helper.writableDatabase.insert("categories", null, toValues(category, System.currentTimeMillis()))
    }

    fun update(category: Category) {
        helper.writableDatabase.update(
            "categories", toValues(category, System.currentTimeMillis()), "id = ?", arrayOf(category.id),
        )
    }

    fun softDelete(id: String) {
        val now = System.currentTimeMillis()
        val v = ContentValues().apply { put("_deletedAt", now); put("_updatedAt", now) }
        helper.writableDatabase.update("categories", v, "id = ?", arrayOf(id))
    }

    fun allActive(): List<Category> {
        val result = mutableListOf<Category>()
        helper.readableDatabase.query(
            "categories", null, "_deletedAt = 0", null, null, null, "displayOrder ASC, name ASC",
        ).use { c ->
            while (c.moveToNext()) {
                result += Category(
                    id = c.getString(0), name = c.getString(1), parentId = c.getString(2),
                    type = c.getInt(3), color = c.getInt(4), comment = c.getString(5),
                    displayOrder = c.getInt(6), visible = c.getInt(7) == 1,
                    updatedAt = c.getLong(8), deletedAt = c.getLong(9),
                )
            }
        }
        return result
    }
}

class TransactionDao(private val helper: DbHelper) {

    private val columns = arrayOf(
        "id", "timeSequenceId", "type", "categoryId", "time", "utcOffsetMinutes",
        "sourceAccountId", "destinationAccountId", "sourceAmountMinor",
        "destinationAmountMinor", "hideAmount", "comment", "latitude", "longitude",
        "_updatedAt", "_deletedAt",
    )

    private fun toValues(tx: Transaction, now: Long) = ContentValues().apply {
        put("id", tx.id); put("timeSequenceId", tx.timeSequenceId); put("type", tx.type)
        put("categoryId", tx.categoryId); put("time", tx.time)
        put("utcOffsetMinutes", tx.utcOffsetMinutes); put("sourceAccountId", tx.sourceAccountId)
        put("destinationAccountId", tx.destinationAccountId)
        put("sourceAmountMinor", tx.sourceAmountMinor)
        put("destinationAmountMinor", tx.destinationAmountMinor)
        put("hideAmount", if (tx.hideAmount) 1 else 0); put("comment", tx.comment)
        if (tx.latitude != null) put("latitude", tx.latitude) else putNull("latitude")
        if (tx.longitude != null) put("longitude", tx.longitude) else putNull("longitude")
        put("_updatedAt", now); put("_deletedAt", tx.deletedAt)
    }

    fun nextTimeSequenceId(): Long {
        val db = helper.writableDatabase
        var next = 1L
        db.rawQuery("SELECT value FROM meta WHERE key = 'timeSequenceId'", null).use { c ->
            if (c.moveToFirst()) next = (c.getString(0)?.toLongOrNull() ?: 0L) + 1
        }
        val v = ContentValues().apply { put("key", "timeSequenceId"); put("value", next.toString()) }
        db.insertWithOnConflict("meta", null, v, SQLiteDatabase.CONFLICT_REPLACE)
        return next
    }

    fun insert(tx: Transaction) {
        helper.writableDatabase.insert("transactions", null, toValues(tx, System.currentTimeMillis()))
    }

    fun update(tx: Transaction) {
        helper.writableDatabase.update(
            "transactions", toValues(tx.copy(deletedAt = 0), System.currentTimeMillis()),
            "id = ?", arrayOf(tx.id),
        )
    }

    /** Soft delete: tombstone so a future sync can propagate the deletion. */
    fun softDelete(id: String) {
        val now = System.currentTimeMillis()
        val v = ContentValues().apply { put("_deletedAt", now); put("_updatedAt", now) }
        helper.writableDatabase.update("transactions", v, "id = ?", arrayOf(id))
    }

    /** Category deleted: transactions keep existing, category becomes empty (mirrors web app). */
    fun detachCategory(categoryId: String) {
        val now = System.currentTimeMillis()
        val v = ContentValues().apply { put("categoryId", ""); put("_updatedAt", now) }
        helper.writableDatabase.update("transactions", v, "categoryId = ?", arrayOf(categoryId))
    }

    fun batchSetCategory(ids: Collection<String>, categoryId: String) {
        val now = System.currentTimeMillis()
        val v = ContentValues().apply { put("categoryId", categoryId); put("_updatedAt", now) }
        for (id in ids) {
            helper.writableDatabase.update("transactions", v, "id = ?", arrayOf(id))
        }
    }

    fun getById(id: String): Transaction? = allActive().firstOrNull { it.id == id }

    fun allActive(): List<Transaction> {
        val result = mutableListOf<Transaction>()
        helper.readableDatabase.query(
            "transactions", columns, "_deletedAt = 0", null, null, null, "timeSequenceId ASC",
        ).use { c ->
            while (c.moveToNext()) {
                result += Transaction(
                    id = c.getString(0), timeSequenceId = c.getLong(1), type = c.getInt(2),
                    categoryId = c.getString(3), time = c.getLong(4), utcOffsetMinutes = c.getInt(5),
                    sourceAccountId = c.getString(6), destinationAccountId = c.getString(7),
                    sourceAmountMinor = c.getLong(8), destinationAmountMinor = c.getLong(9),
                    hideAmount = c.getInt(10) == 1, comment = c.getString(11),
                    latitude = if (c.isNull(12)) null else c.getDouble(12),
                    longitude = if (c.isNull(13)) null else c.getDouble(13),
                    updatedAt = c.getLong(14), deletedAt = c.getLong(15),
                )
            }
        }
        return result
    }
}

class TagDao(private val helper: DbHelper) {

    fun insertGroup(group: TagGroup) {
        val v = ContentValues().apply {
            put("id", group.id); put("name", group.name); put("displayOrder", group.displayOrder)
            put("_updatedAt", System.currentTimeMillis()); put("_deletedAt", group.deletedAt)
        }
        helper.writableDatabase.insert("tag_groups", null, v)
    }

    fun groups(): List<TagGroup> {
        val result = mutableListOf<TagGroup>()
        helper.readableDatabase.query(
            "tag_groups", null, "_deletedAt = 0", null, null, null, "displayOrder ASC, name ASC",
        ).use { c ->
            while (c.moveToNext()) {
                result += TagGroup(c.getString(0), c.getString(1), c.getInt(2), c.getLong(3), c.getLong(4))
            }
        }
        return result
    }

    fun insertTag(tag: Tag) {
        val v = ContentValues().apply {
            put("id", tag.id); put("name", tag.name); put("groupId", tag.groupId)
            put("displayOrder", tag.displayOrder); put("hidden", if (tag.hidden) 1 else 0)
            put("_updatedAt", System.currentTimeMillis()); put("_deletedAt", tag.deletedAt)
        }
        helper.writableDatabase.insert("tags", null, v)
    }

    fun updateTag(tag: Tag) {
        val v = ContentValues().apply {
            put("name", tag.name); put("groupId", tag.groupId)
            put("displayOrder", tag.displayOrder); put("hidden", if (tag.hidden) 1 else 0)
            put("_updatedAt", System.currentTimeMillis())
        }
        helper.writableDatabase.update("tags", v, "id = ?", arrayOf(tag.id))
    }

    fun softDeleteTag(id: String) {
        val now = System.currentTimeMillis()
        val v = ContentValues().apply { put("_deletedAt", now); put("_updatedAt", now) }
        val db = helper.writableDatabase
        db.update("tags", v, "id = ?", arrayOf(id))
        db.delete("transaction_tags", "tagId = ?", arrayOf(id))
    }

    fun tags(): List<Tag> {
        val result = mutableListOf<Tag>()
        helper.readableDatabase.query(
            "tags", null, "_deletedAt = 0", null, null, null, "displayOrder ASC, name ASC",
        ).use { c ->
            while (c.moveToNext()) {
                result += Tag(
                    id = c.getString(0), name = c.getString(1), groupId = c.getString(2),
                    displayOrder = c.getInt(3), hidden = c.getInt(4) == 1,
                    updatedAt = c.getLong(5), deletedAt = c.getLong(6),
                )
            }
        }
        return result
    }

    fun setTransactionTags(transactionId: String, tagIds: Collection<String>) {
        val db = helper.writableDatabase
        db.delete("transaction_tags", "transactionId = ?", arrayOf(transactionId))
        for (tagId in tagIds) {
            val v = ContentValues().apply { put("transactionId", transactionId); put("tagId", tagId) }
            db.insert("transaction_tags", null, v)
        }
    }

    fun tagsForTransaction(transactionId: String): Set<String> {
        val result = mutableSetOf<String>()
        helper.readableDatabase.query(
            "transaction_tags", arrayOf("tagId"), "transactionId = ?", arrayOf(transactionId),
            null, null, null,
        ).use { c -> while (c.moveToNext()) result += c.getString(0) }
        return result
    }

    fun tagsByTransaction(): Map<String, Set<String>> {
        val result = mutableMapOf<String, MutableSet<String>>()
        helper.readableDatabase.query(
            "transaction_tags", null, null, null, null, null, null,
        ).use { c ->
            while (c.moveToNext()) {
                result.getOrPut(c.getString(0)) { mutableSetOf() } += c.getString(1)
            }
        }
        return result
    }
}

class TemplateDao(private val helper: DbHelper) {

    private fun toValues(t: Template, now: Long) = ContentValues().apply {
        put("id", t.id); put("name", t.name); put("templateType", t.templateType)
        put("type", t.type); put("categoryId", t.categoryId)
        put("sourceAccountId", t.sourceAccountId); put("destinationAccountId", t.destinationAccountId)
        put("sourceAmountMinor", t.sourceAmountMinor)
        put("destinationAmountMinor", t.destinationAmountMinor)
        put("comment", t.comment); put("frequencyType", t.frequencyType)
        put("nextScheduledTime", t.nextScheduledTime); put("scheduledEndDate", t.scheduledEndDate)
        put("scheduledStatus", t.scheduledStatus); put("timeZone", t.timeZone)
        put("utcOffsetMinutes", t.utcOffsetMinutes); put("displayOrder", t.displayOrder)
        put("hidden", if (t.hidden) 1 else 0); put("_updatedAt", now); put("_deletedAt", t.deletedAt)
    }

    fun insert(t: Template) {
        helper.writableDatabase.insert("templates", null, toValues(t, System.currentTimeMillis()))
    }

    fun update(t: Template) {
        helper.writableDatabase.update(
            "templates", toValues(t, System.currentTimeMillis()), "id = ?", arrayOf(t.id),
        )
    }

    fun softDelete(id: String) {
        val now = System.currentTimeMillis()
        val v = ContentValues().apply { put("_deletedAt", now); put("_updatedAt", now) }
        helper.writableDatabase.update("templates", v, "id = ?", arrayOf(id))
    }

    fun allActive(): List<Template> {
        val result = mutableListOf<Template>()
        helper.readableDatabase.query(
            "templates", null, "_deletedAt = 0", null, null, null, "displayOrder ASC, name ASC",
        ).use { c ->
            while (c.moveToNext()) {
                result += Template(
                    id = c.getString(0), name = c.getString(1), templateType = c.getInt(2),
                    type = c.getInt(3), categoryId = c.getString(4), sourceAccountId = c.getString(5),
                    destinationAccountId = c.getString(6), sourceAmountMinor = c.getLong(7),
                    destinationAmountMinor = c.getLong(8), comment = c.getString(9),
                    frequencyType = if (c.isNull(10)) null else c.getInt(10),
                    nextScheduledTime = if (c.isNull(11)) null else c.getLong(11),
                    scheduledEndDate = if (c.isNull(12)) null else c.getLong(12),
                    scheduledStatus = c.getInt(13),
                    timeZone = if (c.isNull(14)) null else c.getString(14),
                    utcOffsetMinutes = c.getInt(15), displayOrder = c.getInt(16),
                    hidden = c.getInt(17) == 1, updatedAt = c.getLong(18), deletedAt = c.getLong(19),
                )
            }
        }
        return result
    }
}

class PictureDao(private val helper: DbHelper) {

    fun insert(picture: Picture) {
        val v = ContentValues().apply {
            put("id", picture.id); put("transactionId", picture.transactionId)
            put("filePath", picture.filePath)
            put("_updatedAt", System.currentTimeMillis()); put("_deletedAt", picture.deletedAt)
        }
        helper.writableDatabase.insert("pictures", null, v)
    }

    fun listByTransaction(transactionId: String): List<Picture> {
        val result = mutableListOf<Picture>()
        helper.readableDatabase.query(
            "pictures", null, "transactionId = ? AND _deletedAt = 0",
            arrayOf(transactionId), null, null, "_updatedAt ASC",
        ).use { c ->
            while (c.moveToNext()) {
                result += Picture(c.getString(0), c.getString(1), c.getString(2), c.getLong(3), c.getLong(4))
            }
        }
        return result
    }

    fun txIdsWithPictures(): Set<String> {
        val result = mutableSetOf<String>()
        helper.readableDatabase.query(
            "pictures", arrayOf("DISTINCT transactionId"), "_deletedAt = 0",
            null, null, null, null,
        ).use { c -> while (c.moveToNext()) result += c.getString(0) }
        return result
    }

    fun deleteByTransaction(transactionId: String) {
        val now = System.currentTimeMillis()
        val v = ContentValues().apply { put("_deletedAt", now); put("_updatedAt", now) }
        helper.writableDatabase.update(
            "pictures", v, "transactionId = ?", arrayOf(transactionId),
        )
    }
}
