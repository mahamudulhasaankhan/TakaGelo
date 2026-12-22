package com.takagelo.nativeapp.data

import android.content.Context
import android.database.sqlite.SQLiteDatabase
import android.database.sqlite.SQLiteOpenHelper

/**
 * SQLite schema. v1: accounts/categories/transactions/meta.
 * v2 (Phase 2): tags, tag_groups, transaction_tags, templates, pictures,
 * transaction latitude/longitude. Every table carries _updatedAt/_deletedAt
 * (tombstone deletes) for future backup/sync.
 */
class DbHelper(context: Context) :
    SQLiteOpenHelper(context, DATABASE_NAME, null, SCHEMA_VERSION) {

    override fun onCreate(db: SQLiteDatabase) {
        createV1Tables(db)
        createV2Tables(db)
    }

    override fun onUpgrade(db: SQLiteDatabase, oldVersion: Int, newVersion: Int) {
        if (oldVersion < 2) {
            db.execSQL("ALTER TABLE transactions ADD COLUMN latitude REAL")
            db.execSQL("ALTER TABLE transactions ADD COLUMN longitude REAL")
            createV2Tables(db)
        }
    }

    private fun createV1Tables(db: SQLiteDatabase) {
        db.execSQL(
            """
            CREATE TABLE accounts (
              id TEXT PRIMARY KEY,
              name TEXT NOT NULL,
              parentId TEXT NOT NULL DEFAULT '0',
              category INTEGER NOT NULL DEFAULT 1,
              type INTEGER NOT NULL DEFAULT 1,
              currency TEXT NOT NULL DEFAULT 'BDT',
              initialBalanceMinor INTEGER NOT NULL DEFAULT 0,
              balanceTime INTEGER NOT NULL DEFAULT 0,
              color INTEGER NOT NULL DEFAULT 0,
              comment TEXT NOT NULL DEFAULT '',
              displayOrder INTEGER NOT NULL DEFAULT 0,
              visible INTEGER NOT NULL DEFAULT 1,
              creditCardStatementDate INTEGER,
              creditCardLimitMinor INTEGER,
              lastReconciledTime INTEGER,
              _updatedAt INTEGER NOT NULL DEFAULT 0,
              _deletedAt INTEGER NOT NULL DEFAULT 0
            )
            """.trimIndent()
        )
        db.execSQL(
            """
            CREATE TABLE categories (
              id TEXT PRIMARY KEY,
              name TEXT NOT NULL,
              parentId TEXT NOT NULL DEFAULT '0',
              type INTEGER NOT NULL,
              color INTEGER NOT NULL DEFAULT 0,
              comment TEXT NOT NULL DEFAULT '',
              displayOrder INTEGER NOT NULL DEFAULT 0,
              visible INTEGER NOT NULL DEFAULT 1,
              _updatedAt INTEGER NOT NULL DEFAULT 0,
              _deletedAt INTEGER NOT NULL DEFAULT 0
            )
            """.trimIndent()
        )
        db.execSQL(
            """
            CREATE TABLE transactions (
              id TEXT PRIMARY KEY,
              timeSequenceId INTEGER NOT NULL,
              type INTEGER NOT NULL,
              categoryId TEXT NOT NULL DEFAULT '',
              time INTEGER NOT NULL,
              utcOffsetMinutes INTEGER NOT NULL DEFAULT 0,
              sourceAccountId TEXT NOT NULL,
              destinationAccountId TEXT NOT NULL DEFAULT '0',
              sourceAmountMinor INTEGER NOT NULL DEFAULT 0,
              destinationAmountMinor INTEGER NOT NULL DEFAULT 0,
              hideAmount INTEGER NOT NULL DEFAULT 0,
              comment TEXT NOT NULL DEFAULT '',
              latitude REAL,
              longitude REAL,
              _updatedAt INTEGER NOT NULL DEFAULT 0,
              _deletedAt INTEGER NOT NULL DEFAULT 0
            )
            """.trimIndent()
        )
        db.execSQL("CREATE INDEX idx_tx_time ON transactions(time)")
        db.execSQL("CREATE INDEX idx_tx_source ON transactions(sourceAccountId)")
        db.execSQL("CREATE INDEX idx_tx_category ON transactions(categoryId)")
        db.execSQL("CREATE INDEX idx_tx_type ON transactions(type)")
        db.execSQL("CREATE TABLE meta (key TEXT PRIMARY KEY, value TEXT NOT NULL)")
    }

    private fun createV2Tables(db: SQLiteDatabase) {
        db.execSQL(
            """
            CREATE TABLE IF NOT EXISTS tag_groups (
              id TEXT PRIMARY KEY, name TEXT NOT NULL,
              displayOrder INTEGER NOT NULL DEFAULT 0,
              _updatedAt INTEGER NOT NULL DEFAULT 0, _deletedAt INTEGER NOT NULL DEFAULT 0
            )
            """.trimIndent()
        )
        db.execSQL(
            """
            CREATE TABLE IF NOT EXISTS tags (
              id TEXT PRIMARY KEY, name TEXT NOT NULL,
              groupId TEXT NOT NULL DEFAULT '',
              displayOrder INTEGER NOT NULL DEFAULT 0, hidden INTEGER NOT NULL DEFAULT 0,
              _updatedAt INTEGER NOT NULL DEFAULT 0, _deletedAt INTEGER NOT NULL DEFAULT 0
            )
            """.trimIndent()
        )
        db.execSQL(
            """
            CREATE TABLE IF NOT EXISTS transaction_tags (
              transactionId TEXT NOT NULL, tagId TEXT NOT NULL,
              PRIMARY KEY (transactionId, tagId)
            )
            """.trimIndent()
        )
        db.execSQL(
            """
            CREATE TABLE IF NOT EXISTS templates (
              id TEXT PRIMARY KEY, name TEXT NOT NULL,
              templateType INTEGER NOT NULL DEFAULT 1,
              type INTEGER NOT NULL, categoryId TEXT NOT NULL DEFAULT '',
              sourceAccountId TEXT NOT NULL, destinationAccountId TEXT NOT NULL DEFAULT '0',
              sourceAmountMinor INTEGER NOT NULL DEFAULT 0,
              destinationAmountMinor INTEGER NOT NULL DEFAULT 0,
              comment TEXT NOT NULL DEFAULT '',
              frequencyType INTEGER, nextScheduledTime INTEGER, scheduledEndDate INTEGER,
              scheduledStatus INTEGER NOT NULL DEFAULT 0,
              timeZone TEXT, utcOffsetMinutes INTEGER NOT NULL DEFAULT 0,
              displayOrder INTEGER NOT NULL DEFAULT 0, hidden INTEGER NOT NULL DEFAULT 0,
              _updatedAt INTEGER NOT NULL DEFAULT 0, _deletedAt INTEGER NOT NULL DEFAULT 0
            )
            """.trimIndent()
        )
        db.execSQL(
            """
            CREATE TABLE IF NOT EXISTS pictures (
              id TEXT PRIMARY KEY, transactionId TEXT NOT NULL, filePath TEXT NOT NULL,
              _updatedAt INTEGER NOT NULL DEFAULT 0, _deletedAt INTEGER NOT NULL DEFAULT 0
            )
            """.trimIndent()
        )
    }

    companion object {
        const val DATABASE_NAME = "takagelo.db"
        const val SCHEMA_VERSION = 2
    }
}
