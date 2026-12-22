package com.takagelo.nativeapp.ui.transactions

import android.app.Activity
import android.app.AlertDialog
import android.graphics.Color
import android.os.Bundle
import android.text.Editable
import android.text.TextWatcher
import android.view.LayoutInflater
import android.view.View
import android.view.ViewGroup
import android.widget.AdapterView
import android.widget.ArrayAdapter
import android.widget.BaseAdapter
import android.widget.Button
import android.widget.CheckBox
import android.widget.EditText
import android.widget.LinearLayout
import android.widget.ListView
import android.widget.Spinner
import android.widget.TextView
import android.widget.Toast
import com.takagelo.nativeapp.R
import com.takagelo.nativeapp.data.AccountDao
import com.takagelo.nativeapp.data.CategoryDao
import com.takagelo.nativeapp.data.DbHelper
import com.takagelo.nativeapp.data.PictureDao
import com.takagelo.nativeapp.data.TagDao
import com.takagelo.nativeapp.data.TransactionDao
import com.takagelo.nativeapp.domain.Money
import com.takagelo.nativeapp.domain.TransactionFilter
import com.takagelo.nativeapp.domain.model.Transaction
import com.takagelo.nativeapp.domain.model.TxType
import com.takagelo.framework.Ui
import java.time.Instant
import java.time.ZoneId
import java.time.format.DateTimeFormatter
import java.util.Locale

/**
 * Transaction list: text search, type/account/amount/tag filters, pictures-only,
 * newest first. Tap = edit. Long-press enters batch select mode
 * (batch category change + batch delete).
 */
class TransactionListActivity : Activity() {

    private lateinit var accountDao: AccountDao
    private lateinit var categoryDao: CategoryDao
    private lateinit var transactionDao: TransactionDao
    private lateinit var pictureDao: PictureDao
    private lateinit var tagDao: TagDao

    private var query: String = ""
    private var typeFilter: Int? = null
    private var accountFilterId: String? = null
    private var minMinor: Long? = null
    private var maxMinor: Long? = null
    private var tagFilterId: String? = null
    private var onlyPictures: Boolean = false
    private var shown: List<Transaction> = emptyList()
    private val selectedIds = mutableSetOf<String>()
    /** Optional date range from Home period rows ("Today"/"This Week"/...). */
    private var dateRange: Pair<Long, Long>? = null

    private val dateFormat: DateTimeFormatter =
        DateTimeFormatter.ofPattern("d MMM yyyy, HH:mm", Locale.ENGLISH)

    override fun onCreate(savedInstanceState: Bundle?) {
        Ui.apply(this)
        super.onCreate(savedInstanceState)
        setContentView(R.layout.activity_transaction_list)
        Ui.installTopBar(this, "Transactions")

        val now = System.currentTimeMillis()
        dateRange = when (intent.getStringExtra("date_type")) {
            "Today" -> com.takagelo.nativeapp.domain.DateRanges.today(now)
            "This Week" -> com.takagelo.nativeapp.domain.DateRanges.thisWeek(now)
            "This Year" -> com.takagelo.nativeapp.domain.DateRanges.thisYear(now)
            "This Month" -> com.takagelo.nativeapp.domain.DateRanges.thisMonth(now)
            else -> null
        }

        val helper = DbHelper(this)
        accountDao = AccountDao(helper)
        categoryDao = CategoryDao(helper)
        transactionDao = TransactionDao(helper)
        pictureDao = PictureDao(helper)
        tagDao = TagDao(helper)

        val listView = findViewById<ListView>(R.id.transactionList)
        listView.adapter = RowAdapter()
        listView.onItemClickListener = AdapterView.OnItemClickListener { _, _, position, _ ->
            val tx = shown.getOrNull(position) ?: return@OnItemClickListener
            if (selectedIds.isNotEmpty()) {
                toggleSelected(tx.id)
            } else {
                startActivity(
                    android.content.Intent(this, TransactionEditActivity::class.java).putExtra("tx_id", tx.id)
                )
            }
        }
        listView.onItemLongClickListener = AdapterView.OnItemLongClickListener { _, _, position, _ ->
            val tx = shown.getOrNull(position) ?: return@OnItemLongClickListener true
            toggleSelected(tx.id)
            true
        }

        findViewById<EditText>(R.id.searchInput).addTextChangedListener(watcher { query = it })
        findViewById<EditText>(R.id.minAmountInput).addTextChangedListener(watcher { minMinor = Money.parse(it) })
        findViewById<EditText>(R.id.maxAmountInput).addTextChangedListener(watcher { maxMinor = Money.parse(it) })

        setupTypeSpinner()
        setupAccountSpinner()
        setupTagSpinner()

        findViewById<CheckBox>(R.id.picturesOnlyBox).setOnCheckedChangeListener { _, checked ->
            onlyPictures = checked
            refresh()
        }

        findViewById<Button>(R.id.addButton).setOnClickListener {
            startActivity(android.content.Intent(this, TransactionEditActivity::class.java))
        }
        findViewById<Button>(R.id.batchDeleteButton).setOnClickListener {
            if (selectedIds.isEmpty()) return@setOnClickListener
            selectedIds.toList().forEach { transactionDao.softDelete(it) }
            toast("Deleted ${selectedIds.size} transactions")
            selectedIds.clear()
            refresh()
        }
        findViewById<Button>(R.id.batchCategoryButton).setOnClickListener { showBatchCategoryDialog() }
        findViewById<Button>(R.id.batchCancelButton).setOnClickListener {
            selectedIds.clear()
            refresh()
        }
    }

    override fun onResume() {
        super.onResume()
        refresh()
    }

    private fun watcher(onChanged: (String) -> Unit) = object : TextWatcher {
        override fun afterTextChanged(s: Editable?) { onChanged(s?.toString() ?: ""); refresh() }
        override fun beforeTextChanged(s: CharSequence?, a: Int, b: Int, c: Int) {}
        override fun onTextChanged(s: CharSequence?, a: Int, b: Int, c: Int) {}
    }

    private fun setupTypeSpinner() {
        val labels = listOf("All types", "Expense", "Income", "Transfer")
        val values: List<Int?> = listOf(null, TxType.EXPENSE, TxType.INCOME, TxType.TRANSFER)
        val spinner = findViewById<Spinner>(R.id.typeFilter)
        spinner.adapter = ArrayAdapter(this, android.R.layout.simple_spinner_item, labels)
            .also { it.setDropDownViewResource(android.R.layout.simple_spinner_dropdown_item) }
        spinner.onItemSelectedListener = object : AdapterView.OnItemSelectedListener {
            override fun onItemSelected(parent: AdapterView<*>?, view: View?, pos: Int, id: Long) {
                typeFilter = values[pos]
                refresh()
            }
            override fun onNothingSelected(parent: AdapterView<*>?) {}
        }
    }

    private fun setupAccountSpinner() {
        val accounts = accountDao.allActive().filter { it.visible }
        val ids: List<String?> = listOf(null) + accounts.map { it.id }
        val labels = listOf("All accounts") + accounts.map { it.name }
        val spinner = findViewById<Spinner>(R.id.accountFilter)
        spinner.adapter = ArrayAdapter(this, android.R.layout.simple_spinner_item, labels)
            .also { it.setDropDownViewResource(android.R.layout.simple_spinner_dropdown_item) }
        spinner.onItemSelectedListener = object : AdapterView.OnItemSelectedListener {
            override fun onItemSelected(parent: AdapterView<*>?, view: View?, pos: Int, id: Long) {
                accountFilterId = ids.getOrNull(pos)
                refresh()
            }
            override fun onNothingSelected(parent: AdapterView<*>?) {}
        }
    }

    private fun setupTagSpinner() {
        val tags = tagDao.tags().filter { !it.hidden }
        val ids: List<String?> = listOf(null) + tags.map { it.id }
        val labels = listOf("All tags") + tags.map { it.name }
        val spinner = findViewById<Spinner>(R.id.tagFilter)
        spinner.adapter = ArrayAdapter(this, android.R.layout.simple_spinner_item, labels)
            .also { it.setDropDownViewResource(android.R.layout.simple_spinner_dropdown_item) }
        spinner.onItemSelectedListener = object : AdapterView.OnItemSelectedListener {
            override fun onItemSelected(parent: AdapterView<*>?, view: View?, pos: Int, id: Long) {
                tagFilterId = ids.getOrNull(pos)
                refresh()
            }
            override fun onNothingSelected(parent: AdapterView<*>?) {}
        }
    }

    private fun toggleSelected(id: String) {
        if (!selectedIds.add(id)) selectedIds.remove(id)
        refresh()
    }

    private fun showBatchCategoryDialog() {
        if (selectedIds.isEmpty()) return
        val categories = categoryDao.allActive().filter { it.visible }
        if (categories.isEmpty()) {
            toast("No categories yet")
            return
        }
        val spinner = Spinner(this).apply {
            adapter = ArrayAdapter(
                this@TransactionListActivity,
                android.R.layout.simple_spinner_item,
                categories.map { it.name },
            ).also { it.setDropDownViewResource(android.R.layout.simple_spinner_dropdown_item) }
        }
        AlertDialog.Builder(this)
            .setTitle("Set category for ${selectedIds.size} transactions")
            .setView(spinner)
            .setPositiveButton("Apply") { _, _ ->
                val category = categories[spinner.selectedItemPosition]
                transactionDao.batchSetCategory(selectedIds, category.id)
                toast("Category updated")
                selectedIds.clear()
                refresh()
            }
            .setNegativeButton("Cancel", null)
            .show()
    }

    private fun refresh() {
        val accounts = accountDao.allActive()
        val categories = categoryDao.allActive()
        val allTx = dateRange?.let { (start, end) ->
            transactionDao.allActive().filter { it.time in start until end }
        } ?: transactionDao.allActive()
        shown = TransactionFilter.filter(
            transactions = allTx,
            accountsById = accounts.associateBy { it.id },
            categoriesById = categories.associateBy { it.id },
            query = query,
            type = typeFilter,
            accountId = accountFilterId,
            minMinor = minMinor,
            maxMinor = maxMinor,
            onlyPictures = onlyPictures,
            pictureTxIds = pictureDao.txIdsWithPictures(),
            tagId = tagFilterId,
            txTags = tagDao.tagsByTransaction(),
        )
        findViewById<TextView>(R.id.emptyText).visibility =
            if (shown.isEmpty()) View.VISIBLE else View.GONE
        val batchBar = findViewById<LinearLayout>(R.id.batchBar)
        batchBar.visibility = if (selectedIds.isEmpty()) View.GONE else View.VISIBLE
        findViewById<TextView>(R.id.batchInfo).text = "${selectedIds.size} selected (long-press to select)"
        findViewById<ListView>(R.id.transactionList).invalidateViews()
    }

    private fun toast(message: String) = Toast.makeText(this, message, Toast.LENGTH_SHORT).show()

    private inner class RowAdapter : BaseAdapter() {
        override fun getCount(): Int = shown.size
        override fun getItem(position: Int): Any = shown[position]
        override fun getItemId(position: Int): Long = shown[position].timeSequenceId

        override fun getView(position: Int, convertView: View?, parent: ViewGroup): View {
            val view = convertView ?: LayoutInflater.from(this@TransactionListActivity)
                .inflate(R.layout.row_transaction, parent, false)
            val tx = shown[position]
            view.setBackgroundColor(if (tx.id in selectedIds) Color.parseColor("#E3F2FD") else Color.TRANSPARENT)

            val accounts = accountDao.allActive().associateBy { it.id }
            val categories = categoryDao.allActive().associateBy { it.id }
            val pictureIds = pictureDao.txIdsWithPictures()
            val hide = Ui.hideAmounts(this@TransactionListActivity)

            val categoryName = categories[tx.categoryId]?.name
            val typeName = when (tx.type) {
                TxType.EXPENSE -> "Expense"
                TxType.INCOME -> "Income"
                TxType.TRANSFER -> "Transfer"
                TxType.MODIFY_BALANCE -> "Balance"
                else -> "Transaction"
            }
            var title = when {
                tx.type == TxType.TRANSFER ->
                    "${accounts[tx.sourceAccountId]?.name ?: "?"} → ${accounts[tx.destinationAccountId]?.name ?: "?"}"
                !categoryName.isNullOrEmpty() -> categoryName
                else -> typeName
            }
            if (tx.id in pictureIds) title += "  📷"
            val time = Instant.ofEpochMilli(tx.time).atZone(ZoneId.systemDefault())
                .format(java.time.format.DateTimeFormatter.ofPattern("HH:mm", Locale.ENGLISH))
            val sourceName = accounts[tx.sourceAccountId]?.name ?: "?"
            val subtitle = if (tx.type == TxType.TRANSFER) {
                "$time · $sourceName → ${accounts[tx.destinationAccountId]?.name ?: "?"}"
            } else {
                "$time · $sourceName"
            }

            view.findViewById<TextView>(R.id.rowTitle).text = title
            view.findViewById<TextView>(R.id.rowSubtitle).text = subtitle
            view.findViewById<TextView>(R.id.rowAvatar).text =
                (categoryName?.firstOrNull() ?: typeName.firstOrNull() ?: '?').uppercaseChar().toString()
            val commentView = view.findViewById<TextView>(R.id.rowComment)
            if (tx.comment.isNotBlank()) {
                commentView.text = tx.comment
                commentView.visibility = View.VISIBLE
            } else {
                commentView.visibility = View.GONE
            }
            val tagNames = tagDao.tagsByTransaction()[tx.id]
                ?.mapNotNull { tagId -> tagDao.tags().firstOrNull { it.id == tagId }?.name }
            val tagsView = view.findViewById<TextView>(R.id.rowTags)
            if (!tagNames.isNullOrEmpty()) {
                tagsView.text = tagNames.joinToString("   ") { "#$it" }
                tagsView.visibility = View.VISIBLE
            } else {
                tagsView.visibility = View.GONE
            }

            val amountView = view.findViewById<TextView>(R.id.rowAmount)
            val currency = accounts[tx.sourceAccountId]?.currency ?: "BDT"
            amountView.text = if (hide) {
                Money.masked(currency)
            } else when (tx.type) {
                TxType.INCOME -> "+${Money.format(tx.sourceAmountMinor, currency)}"
                TxType.EXPENSE -> "-${Money.format(tx.sourceAmountMinor, currency)}"
                else -> Money.format(tx.sourceAmountMinor, currency)
            }
            amountView.setTextColor(
                when (tx.type) {
                    TxType.INCOME -> Color.parseColor("#2E7D32")
                    TxType.EXPENSE -> Color.parseColor("#C62828")
                    else -> Color.BLACK
                }
            )
            return view
        }
    }
}
