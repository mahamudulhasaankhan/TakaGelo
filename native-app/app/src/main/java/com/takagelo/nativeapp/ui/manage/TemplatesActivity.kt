package com.takagelo.nativeapp.ui.manage

import android.app.Activity
import android.app.AlertDialog
import android.content.Intent
import android.os.Bundle
import android.widget.LinearLayout
import android.widget.TextView
import android.widget.Toast
import com.takagelo.nativeapp.data.AccountDao
import com.takagelo.nativeapp.data.DbHelper
import com.takagelo.nativeapp.data.TemplateDao
import com.takagelo.nativeapp.data.TransactionDao
import com.takagelo.nativeapp.data.newId
import com.takagelo.nativeapp.domain.Money
import com.takagelo.nativeapp.domain.ScheduleCalculator
import com.takagelo.nativeapp.domain.model.Template
import com.takagelo.nativeapp.domain.model.TemplateType
import com.takagelo.nativeapp.domain.model.Transaction
import com.takagelo.nativeapp.domain.model.TxType
import com.takagelo.nativeapp.ui.Ui
import com.takagelo.nativeapp.ui.transactions.TransactionEditActivity
import java.time.Instant
import java.time.ZoneId
import java.time.format.DateTimeFormatter
import java.util.Locale

/**
 * Templates & schedules. On open, due schedule occurrences are created as
 * real transactions (missed ones included, capped). Tap a template to use it;
 * long-press to delete. Templates are created from the transaction edit screen.
 */
class TemplatesActivity : Activity() {

    private lateinit var templateDao: TemplateDao
    private lateinit var transactionDao: TransactionDao
    private lateinit var accountDao: AccountDao
    private lateinit var listContainer: LinearLayout

    private val dateFormat: DateTimeFormatter =
        DateTimeFormatter.ofPattern("d MMM yyyy, HH:mm", Locale.ENGLISH)

    override fun onCreate(savedInstanceState: Bundle?) {
        Ui.apply(this)
        super.onCreate(savedInstanceState)
        val helper = DbHelper(this)
        templateDao = TemplateDao(helper)
        transactionDao = TransactionDao(helper)
        accountDao = AccountDao(helper)

        processDueSchedules()

        val root = Ui.screenRoot(this)
        root.addView(Ui.title(this, "Templates & schedules"))
        root.addView(Ui.bodyText(
            this,
            "Create them from Add transaction → Save as template / Save as schedule " +
                "(pick a future date for schedules). Tap an item to use it.",
        ))
        listContainer = LinearLayout(this).apply { orientation = LinearLayout.VERTICAL }
        root.addView(listContainer)
        rebuild()
    }

    override fun onResume() {
        super.onResume()
        if (::listContainer.isInitialized) {
            processDueSchedules()
            rebuild()
        }
    }

    private fun processDueSchedules() {
        val now = System.currentTimeMillis()
        for (template in templateDao.allActive()) {
            if (template.templateType != TemplateType.SCHEDULE) continue
            if (template.scheduledStatus != 0) continue
            val freq = template.frequencyType ?: continue
            var next = template.nextScheduledTime ?: continue
            var guard = 0
            while (next <= now && guard < 100) {
                if (template.scheduledEndDate != null && next > template.scheduledEndDate) {
                    templateDao.update(template.copy(scheduledStatus = 2, nextScheduledTime = next))
                    break
                }
                transactionDao.insert(
                    Transaction(
                        id = newId(),
                        timeSequenceId = transactionDao.nextTimeSequenceId(),
                        type = template.type,
                        categoryId = template.categoryId,
                        time = next,
                        utcOffsetMinutes = template.utcOffsetMinutes,
                        sourceAccountId = template.sourceAccountId,
                        destinationAccountId = template.destinationAccountId,
                        sourceAmountMinor = template.sourceAmountMinor,
                        destinationAmountMinor = template.destinationAmountMinor,
                        comment = template.comment,
                    )
                )
                next = ScheduleCalculator.nextAfter(freq, next)
                guard++
                templateDao.update(template.copy(nextScheduledTime = next))
            }
        }
    }

    private fun rebuild() {
        val templates = templateDao.allActive()
        val currencyOf = accountDao.allActive().associate { it.id to it.currency }
        listContainer.removeAllViews()
        if (templates.isEmpty()) {
            listContainer.addView(Ui.bodyText(this, "No templates yet"))
            return
        }
        for (template in templates) {
            val kind = if (template.templateType == TemplateType.SCHEDULE) "Schedule" else "Template"
            val typeLabel = when (template.type) {
                TxType.INCOME -> "Income"
                TxType.TRANSFER -> "Transfer"
                else -> "Expense"
            }
            val amount = Money.format(template.sourceAmountMinor, currencyOf[template.sourceAccountId] ?: "BDT")
            var detail = "$kind · $typeLabel · $amount"
            if (template.comment.isNotBlank()) detail += "\n${template.comment}"
            if (template.templateType == TemplateType.SCHEDULE) {
                val nextText = template.nextScheduledTime?.let {
                    Instant.ofEpochMilli(it).atZone(ZoneId.systemDefault()).format(dateFormat)
                } ?: "—"
                val status = when (template.scheduledStatus) {
                    1 -> " (paused)"
                    2 -> " (finished)"
                    else -> ""
                }
                detail += "\nNext: $nextText$status"
            }
            val row = TextView(this).apply {
                text = "${template.name}\n$detail"
                textSize = 16f
                setPadding(0, Ui.dp(this@TemplatesActivity, 12), 0, Ui.dp(this@TemplatesActivity, 12))
                setOnClickListener {
                    startActivity(
                        Intent(this@TemplatesActivity, TransactionEditActivity::class.java)
                            .putExtra("template_id", template.id)
                    )
                }
                setOnLongClickListener {
                    AlertDialog.Builder(this@TemplatesActivity)
                        .setTitle("Delete ${template.name}?")
                        .setPositiveButton("Delete") { _, _ ->
                            templateDao.softDelete(template.id)
                            toast("Deleted")
                            rebuild()
                        }
                        .setNegativeButton("Cancel", null)
                        .show()
                    true
                }
            }
            listContainer.addView(row)
        }
    }

    private fun toast(message: String) = Toast.makeText(this, message, Toast.LENGTH_SHORT).show()
}
