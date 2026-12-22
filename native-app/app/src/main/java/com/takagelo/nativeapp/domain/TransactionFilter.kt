package com.takagelo.nativeapp.domain

import com.takagelo.nativeapp.domain.model.Account
import com.takagelo.nativeapp.domain.model.Category
import com.takagelo.nativeapp.domain.model.Transaction

/** Pure filtering for the transaction list (unit-testable, mirrors the web app). */
object TransactionFilter {

    /**
     * Filters by [type] (null = all), an exact [accountId] (source or
     * destination, null = all), an amount range in minor units, pictures-only,
     * a single [tagId], and a free-text [query] matched against comment,
     * category name, source account name and destination account name.
     * Result is newest first (timeSequenceId descending).
     */
    fun filter(
        transactions: List<Transaction>,
        accountsById: Map<String, Account>,
        categoriesById: Map<String, Category>,
        query: String,
        type: Int?,
        accountId: String? = null,
        minMinor: Long? = null,
        maxMinor: Long? = null,
        onlyPictures: Boolean = false,
        pictureTxIds: Set<String> = emptySet(),
        tagId: String? = null,
        txTags: Map<String, Set<String>> = emptyMap(),
    ): List<Transaction> {
        val q = query.trim().lowercase()
        return transactions
            .filter { it.deletedAt == 0L }
            .filter { type == null || it.type == type }
            .filter {
                accountId == null || it.sourceAccountId == accountId || it.destinationAccountId == accountId
            }
            .filter { minMinor == null || it.sourceAmountMinor >= minMinor }
            .filter { maxMinor == null || it.sourceAmountMinor <= maxMinor }
            .filter { !onlyPictures || it.id in pictureTxIds }
            .filter { tagId == null || txTags[it.id]?.contains(tagId) == true }
            .filter { tx ->
                if (q.isEmpty()) true else {
                    val haystacks = listOfNotNull(
                        tx.comment.takeIf { it.isNotEmpty() },
                        categoriesById[tx.categoryId]?.name,
                        accountsById[tx.sourceAccountId]?.name,
                        accountsById[tx.destinationAccountId]?.name,
                    )
                    haystacks.any { it.lowercase().contains(q) }
                }
            }
            .sortedByDescending { it.timeSequenceId }
    }
}
