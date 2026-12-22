package com.takagelo.nativeapp.ui.manage

import android.app.Activity
import android.app.AlertDialog
import android.os.Bundle
import android.widget.LinearLayout
import android.widget.Spinner
import android.widget.TextView
import android.widget.Toast
import com.takagelo.nativeapp.data.CategoryDao
import com.takagelo.nativeapp.data.DbHelper
import com.takagelo.nativeapp.data.TransactionDao
import com.takagelo.nativeapp.data.newId
import com.takagelo.nativeapp.domain.model.Category
import com.takagelo.nativeapp.domain.model.CategoryType
import com.takagelo.nativeapp.ui.Ui

/** Categories: add (2-level), hide/show, delete (transactions keep, category clears). */
class CategoriesActivity : Activity() {

    private lateinit var categoryDao: CategoryDao
    private lateinit var transactionDao: TransactionDao
    private lateinit var listContainer: LinearLayout

    override fun onCreate(savedInstanceState: Bundle?) {
        Ui.apply(this)
        super.onCreate(savedInstanceState)
        val helper = DbHelper(this)
        categoryDao = CategoryDao(helper)
        transactionDao = TransactionDao(helper)

        val root = Ui.screenRoot(this)
        root.addView(Ui.title(this, "Categories"))
        root.addView(Ui.label(this, "Name"))
        val nameInput = Ui.field(this, "e.g. Food")
        root.addView(nameInput)
        root.addView(Ui.label(this, "Type"))
        val typeLabels = listOf("Expense", "Income", "Transfer")
        val typeValues = listOf(CategoryType.EXPENSE, CategoryType.INCOME, CategoryType.TRANSFER)
        val typeSpinner = Ui.spinner(this, typeLabels)
        root.addView(typeSpinner)
        root.addView(Ui.label(this, "Parent category"))
        val parentSpinner = Ui.spinner(this, listOf("— none (top level) —"))
        root.addView(parentSpinner)
        typeSpinner.onItemSelectedListener = object : android.widget.AdapterView.OnItemSelectedListener {
            override fun onItemSelected(p: android.widget.AdapterView<*>?, v: android.view.View?, pos: Int, id: Long) {
                rebuildParents(parentSpinner, typeValues[pos])
            }
            override fun onNothingSelected(p: android.widget.AdapterView<*>?) {}
        }

        root.addView(Ui.button(this, "Add category") {
            val name = nameInput.text.toString().trim()
            if (name.isEmpty()) { toast("Enter a name"); return@button }
            val type = typeValues[typeSpinner.selectedItemPosition]
            val parents = categoryDao.allActive().filter { it.type == type && it.parentId == "0" }
            val parentId = when (val pos = parentSpinner.selectedItemPosition) {
                0 -> "0"
                else -> parents.getOrNull(pos - 1)?.id ?: "0"
            }
            categoryDao.insert(
                Category(
                    id = newId(), name = name, parentId = parentId, type = type,
                    displayOrder = (categoryDao.allActive().maxOfOrNull { it.displayOrder } ?: 0) + 1,
                )
            )
            nameInput.setText("")
            toast("Category added")
            rebuild(typeValues[typeSpinner.selectedItemPosition], parentSpinner)
        })

        root.addView(Ui.label(this, "All categories (👁 = hide/show, long-press = delete)"))
        listContainer = LinearLayout(this).apply { orientation = LinearLayout.VERTICAL }
        root.addView(listContainer)
        rebuild(typeValues[typeSpinner.selectedItemPosition], parentSpinner)
    }

    private fun rebuildParents(spinner: Spinner, type: Int) {
        val parents = categoryDao.allActive().filter { it.type == type && it.parentId == "0" }
        spinner.adapter = Ui.spinner(this, listOf("— none (top level) —") + parents.map { it.name }).adapter
        spinner.setSelection(0)
    }

    private fun rebuild(currentType: Int, parentSpinner: Spinner) {
        rebuildParents(parentSpinner, currentType)
        val all = categoryDao.allActive()
        listContainer.removeAllViews()
        val sections = listOf(
            CategoryType.EXPENSE to "Expense",
            CategoryType.INCOME to "Income",
            CategoryType.TRANSFER to "Transfer",
        )
        for ((type, label) in sections) {
            val inSection = all.filter { it.type == type }
            if (inSection.isEmpty()) continue
            listContainer.addView(Ui.label(this, label))
            fun addRows(items: List<Category>, indent: String) {
                for (category in items.sortedWith(compareBy({ it.displayOrder }, { it.name }))) {
                    val row = LinearLayout(this).apply { orientation = LinearLayout.HORIZONTAL }
                    val nameView = TextView(this).apply {
                        text = "$indent${category.name}${if (category.visible) "" else " (hidden)"}"
                        textSize = 16f
                        setPadding(0, Ui.dp(this@CategoriesActivity, 10), 0, Ui.dp(this@CategoriesActivity, 10))
                        layoutParams = LinearLayout.LayoutParams(0, LinearLayout.LayoutParams.WRAP_CONTENT, 1f)
                        setOnLongClickListener {
                            AlertDialog.Builder(this@CategoriesActivity)
                                .setTitle("Delete ${category.name}?")
                                .setMessage("Transactions will keep existing without this category.")
                                .setPositiveButton("Delete") { _, _ ->
                                    transactionDao.detachCategory(category.id)
                                    categoryDao.softDelete(category.id)
                                    toast("Deleted")
                                    rebuild(currentType, parentSpinner)
                                }
                                .setNegativeButton("Cancel", null)
                                .show()
                            true
                        }
                    }
                    row.addView(nameView)
                    row.addView(TextView(this).apply {
                        text = if (category.visible) " 👁 " else " — "
                        textSize = 16f
                        setOnClickListener {
                            categoryDao.update(category.copy(visible = !category.visible))
                            rebuild(currentType, parentSpinner)
                        }
                    })
                    listContainer.addView(row)
                    addRows(inSection.filter { it.parentId == category.id }, "$indent    ")
                }
            }
            addRows(inSection.filter { it.parentId == "0" }, "")
        }
        if (listContainer.childCount == 0) listContainer.addView(Ui.bodyText(this, "No categories yet"))
    }

    private fun toast(message: String) = Toast.makeText(this, message, Toast.LENGTH_SHORT).show()
}
