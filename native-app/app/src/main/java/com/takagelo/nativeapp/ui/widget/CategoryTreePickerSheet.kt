package com.takagelo.nativeapp.ui.widget

import android.app.Activity
import android.graphics.Color
import android.widget.LinearLayout
import android.widget.TextView
import com.takagelo.framework.TkList
import com.takagelo.framework.TkSheet
import com.takagelo.framework.TkTheme
import com.takagelo.framework.Ui

/**
 * ২-স্তরের ক্যাটাগরি ট্রি পিকার বটম শিট (TkSheet)।
 *
 * ব্যবহার:
 *   CategoryTreePickerSheet.show(activity, categories, selectedId) { selectedCategoryId ->
 *       // ব্যবহারকারী বেছে নেওয়া ক্যাটাগরির আইডি
 *   }
 *
 * ক্যাটাগরি লিস্টে parentIdiếtে রুট (parentId=="0") এবং সাব-ক্যাটাগরি আলাদা করবে।
 */
object CategoryTreePickerSheet {

    data class CategoryItem(
        val id: String,
        val name: String,
        val parentId: String,
        val level: Int = 0 // 0 = রুট, 1 = সাব-ক্যাটাগরি
    )

    fun show(
        activity: Activity,
        categories: List<CategoryItem>,
        selectedId: String? = null,
        onSelect: (String) -> Unit
    ) {
        val rootCategories = categories.filter { it.parentId == "0" }
        val subCategories = categories.filter { it.parentId != "0" }

        val panel = LinearLayout(activity).apply {
            orientation = LinearLayout.VERTICAL
            setPadding(Ui.dp(activity, 16), Ui.dp(activity, 16), Ui.dp(activity, 16), Ui.dp(activity, 16))
        }

        // শিরোনাম
        panel.addView(TextView(activity).apply {
            text = "ক্যাটাগরি বেছে নিন"
            textSize = 18f
            setTypeface(android.graphics.Typeface.DEFAULT_BOLD)
            setTextColor(TkTheme.textPrimary(activity))
            setPadding(0, 0, 0, Ui.dp(activity, 16))
        })

        var dialog: android.app.Dialog? = null

        // রুট ক্যাটাগরি
        if (rootCategories.isNotEmpty()) {
            panel.addView(TextView(activity).apply {
                text = "মুখ্য বিভাগ"
                textSize = 14f
                setTypeface(android.graphics.Typeface.DEFAULT_BOLD)
                setTextColor(TkTheme.textSecondary(activity))
                setPadding(0, Ui.dp(activity, 8), 0, Ui.dp(activity, 4))
            })
            for (cat in rootCategories) {
                val selected = cat.id == selectedId
                val row = TkList.row(
                    context = activity,
                    title = cat.name,
                    media = TkList.categoryIcon(activity, cat.name, 32),
                    chevron = false,
                    onClick = {
                        dialog?.dismiss()
                        onSelect(cat.id)
                    }
                )
                if (selected) {
                    row.setBackgroundColor(TkTheme.selectedRowBg(activity))
                }
                panel.addView(row)
            }
        }

        // সাব-ক্যাটাগরি
        if (subCategories.isNotEmpty()) {
            panel.addView(TextView(activity).apply {
                text = "উপ-বিভাগ"
                textSize = 14f
                setTypeface(android.graphics.Typeface.DEFAULT_BOLD)
                setTextColor(TkTheme.textSecondary(activity))
                setPadding(0, Ui.dp(activity, 16), 0, Ui.dp(activity, 4))
            })
            for (cat in subCategories) {
                val selected = cat.id == selectedId
                val row = TkList.row(
                    context = activity,
                    title = "  ↳ ${cat.name}",
                    media = TkList.categoryIcon(activity, cat.name, 28),
                    chevron = false,
                    onClick = {
                        dialog?.dismiss()
                        onSelect(cat.id)
                    }
                )
                if (selected) {
                    row.setBackgroundColor(TkTheme.selectedRowBg(activity))
                }
                panel.addView(row)
            }
        }

        // ডিসমিস বাটন
        val dismissBtn = android.widget.Button(activity).apply {
            text = "বন্ধ"
            textSize = 15f
            setTextColor(TkTheme.PRIMARY)
            setBackgroundColor(Color.TRANSPARENT)
            setPadding(Ui.dp(activity, 16), Ui.dp(activity, 8), Ui.dp(activity, 16), Ui.dp(activity, 8))
        }
        panel.addView(dismissBtn)

        dialog = TkSheet.show(activity, panel)

        dismissBtn.setOnClickListener {
            dialog.dismiss()
        }
    }
}