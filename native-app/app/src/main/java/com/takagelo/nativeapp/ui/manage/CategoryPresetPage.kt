package com.takagelo.nativeapp.ui.manage

import android.app.Activity
import android.os.Bundle
import android.widget.CheckBox
import android.widget.LinearLayout
import android.widget.Toast
import com.takagelo.nativeapp.data.CategoryDao
import com.takagelo.nativeapp.data.DbHelper
import com.takagelo.nativeapp.data.newId
import com.takagelo.nativeapp.domain.model.CategoryType
import com.takagelo.nativeapp.domain.model.Category
import com.takagelo.framework.Ui

/**
 * CategoryPresetPage — চেকবক্স দিয়ে বাল্ক প্রিসেট ক্যাটাগরি যোগ করুন।
 */
class CategoryPresetPage : Activity() {

    private val presets = listOf(
        PresetItem("Food", CategoryType.EXPENSE, "Groceries, meals"),
        PresetItem("Transport", CategoryType.EXPENSE, "CNG, bus, ride-share"),
        PresetItem("Shopping", CategoryType.EXPENSE, "Clothes, electronics"),
        PresetItem("Health", CategoryType.EXPENSE, "Doctor, medicine"),
        PresetItem("Utilities", CategoryType.EXPENSE, "Electricity, water, gas"),
        PresetItem("Rent", CategoryType.EXPENSE, "House rent"),
        PresetItem("Salary", CategoryType.INCOME, "Monthly salary"),
        PresetItem("Other Income", CategoryType.INCOME, "Freelance, gifts"),
        PresetItem("Transfer", CategoryType.TRANSFER, "Between accounts"),
    )

    override fun onCreate(savedInstanceState: Bundle?) {
        Ui.apply(this)
        super.onCreate(savedInstanceState)
        Ui.installTopBar(this, "Add preset categories")

        val root = Ui.screenRoot(this)
        root.addView(Ui.bodyText(this, "Select the categories you want to create, then tap 'Add selected'."))

        val container = LinearLayout(this).apply { orientation = LinearLayout.VERTICAL }
        root.addView(container)

        val checkedBoxes = mutableListOf<CheckBox>()
        for (p in presets) {
            val cb = CheckBox(this).apply {
                text = p.name
                textSize = 16f
                setPadding(0, Ui.dp(this@CategoryPresetPage, 8), 0, Ui.dp(this@CategoryPresetPage, 8))
            }
            container.addView(cb)
            checkedBoxes.add(cb)
        }

        root.addView(Ui.button(this, "Add selected") {
            val helper = DbHelper(this@CategoryPresetPage)
            val dao = CategoryDao(helper)
            val now = System.currentTimeMillis()
            var count = 0
            val existing = dao.allActive().map { it.name.lowercase() }.toSet()
            for ((i, cb) in checkedBoxes.withIndex()) {
                if (cb.isChecked) {
                    val name = presets[i].name
                    if (existing.contains(name.lowercase())) continue
                    dao.insert(
                        Category(
                            id = newId(), name = name, parentId = "0",
                            type = presets[i].kind,
                            displayOrder = i,
                        )
                    )
                    count++
                }
            }
            if (count == 0) {
                toast("No categories selected")
            } else {
                toast("$count category(s) added")
                finish()
            }
        })

        root.addView(Ui.button(this, "Cancel") { finish() })
    }

    private fun toast(message: String) = Toast.makeText(this, message, Toast.LENGTH_SHORT).show()

    private data class PresetItem(val name: String, val kind: Int, val desc: String)
}