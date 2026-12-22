package com.takagelo.nativeapp.domain.model

/** Transaction types. Values mirror the web app (src/core/transaction.ts). */
object TxType {
    const val MODIFY_BALANCE = 1
    const val INCOME = 2
    const val EXPENSE = 3
    const val TRANSFER = 4
}

/** Account categories. Values mirror src/core/account.ts. */
object AccountKind {
    const val CASH = 1
    const val CHECKING = 2
    const val CREDIT_CARD = 3
    const val VIRTUAL = 4
    const val DEBT = 5
    const val RECEIVABLES = 6
    const val INVESTMENT = 7
    const val SAVINGS = 8
    const val CERTIFICATE_OF_DEPOSIT = 9
}

/** Category types. */
object CategoryType {
    const val EXPENSE = 1
    const val INCOME = 2
    const val TRANSFER = 3
}

/**
 * An account money lives in. [initialBalanceMinor] is the balance at
 * [balanceTime]; the current balance is computed, never stored.
 * All money is integer minor units (poisha): 250 = 2.50 taka.
 */
data class Account(
    val id: String,
    val name: String,
    val parentId: String = "0",
    val category: Int = AccountKind.CASH,
    val type: Int = 1, // 1 single, 2 multi-sub-account
    val currency: String = "BDT",
    val initialBalanceMinor: Long = 0,
    val balanceTime: Long = 0,
    val color: Int = 0,
    val comment: String = "",
    val displayOrder: Int = 0,
    val visible: Boolean = true,
    val creditCardStatementDate: Int? = null,
    val creditCardLimitMinor: Long? = null,
    val lastReconciledTime: Long? = null,
    val updatedAt: Long = 0,
    val deletedAt: Long = 0,
)

data class Category(
    val id: String,
    val name: String,
    val parentId: String = "0",
    val type: Int = CategoryType.EXPENSE,
    val color: Int = 0,
    val comment: String = "",
    val displayOrder: Int = 0,
    val visible: Boolean = true,
    val updatedAt: Long = 0,
    val deletedAt: Long = 0,
)

data class Transaction(
    val id: String,
    val timeSequenceId: Long,
    val type: Int,
    val categoryId: String = "",
    val time: Long,
    val utcOffsetMinutes: Int = 0,
    val sourceAccountId: String,
    val destinationAccountId: String = "0",
    val sourceAmountMinor: Long,
    val destinationAmountMinor: Long = 0,
    val hideAmount: Boolean = false,
    val comment: String = "",
    val latitude: Double? = null,
    val longitude: Double? = null,
    val updatedAt: Long = 0,
    val deletedAt: Long = 0,
)

data class TagGroup(
    val id: String,
    val name: String,
    val displayOrder: Int = 0,
    val updatedAt: Long = 0,
    val deletedAt: Long = 0,
)

data class Tag(
    val id: String,
    val name: String,
    val groupId: String = "",
    val displayOrder: Int = 0,
    val hidden: Boolean = false,
    val updatedAt: Long = 0,
    val deletedAt: Long = 0,
)

data class Picture(
    val id: String,
    val transactionId: String,
    val filePath: String,
    val updatedAt: Long = 0,
    val deletedAt: Long = 0,
)

/** Template kinds. Values mirror src/core/template.ts. */
object TemplateType {
    const val NORMAL = 1
    const val SCHEDULE = 2
}

/** Schedule frequencies. */
object ScheduleFreq {
    const val DAILY = 1
    const val WEEKLY = 2
    const val MONTHLY = 3
    const val YEARLY = 4
}

data class Template(
    val id: String,
    val name: String,
    val templateType: Int = TemplateType.NORMAL,
    val type: Int = TxType.EXPENSE,
    val categoryId: String = "",
    val sourceAccountId: String,
    val destinationAccountId: String = "0",
    val sourceAmountMinor: Long,
    val destinationAmountMinor: Long = 0,
    val comment: String = "",
    val frequencyType: Int? = null,
    val nextScheduledTime: Long? = null,
    val scheduledEndDate: Long? = null,
    val scheduledStatus: Int = 0, // 0 active, 1 paused, 2 finished
    val timeZone: String? = null,
    val utcOffsetMinutes: Int = 0,
    val displayOrder: Int = 0,
    val hidden: Boolean = false,
    val updatedAt: Long = 0,
    val deletedAt: Long = 0,
)
