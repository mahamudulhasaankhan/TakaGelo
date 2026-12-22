package com.takagelo.nativeapp.ui.manage

import android.app.Activity
import android.app.AlertDialog
import android.os.Bundle
import android.widget.LinearLayout
import android.widget.Spinner
import android.widget.TextView
import android.widget.Toast
import com.takagelo.nativeapp.data.DbHelper
import com.takagelo.nativeapp.data.TagDao
import com.takagelo.nativeapp.data.newId
import com.takagelo.nativeapp.domain.model.Tag
import com.takagelo.nativeapp.domain.model.TagGroup
import com.takagelo.nativeapp.ui.Ui

/** Tags + tag groups: add, hide/show, delete. */
class TagsActivity : Activity() {

    private lateinit var tagDao: TagDao
    private lateinit var listContainer: LinearLayout
    private lateinit var groupSpinner: Spinner

    override fun onCreate(savedInstanceState: Bundle?) {
        Ui.apply(this)
        super.onCreate(savedInstanceState)
        tagDao = TagDao(DbHelper(this))

        val root = Ui.screenRoot(this)
        root.addView(Ui.title(this, "Tags"))
        root.addView(Ui.label(this, "New tag name"))
        val tagName = Ui.field(this, "e.g. office")
        root.addView(tagName)
        root.addView(Ui.label(this, "Group"))
        groupSpinner = Ui.spinner(this, listOf("— no group —"))
        root.addView(groupSpinner)
        root.addView(Ui.button(this, "Add tag") {
            val name = tagName.text.toString().trim()
            if (name.isEmpty()) { toast("Enter a tag name"); return@button }
            val groups = tagDao.groups()
            val groupId = when (val pos = groupSpinner.selectedItemPosition) {
                0 -> ""
                else -> groups.getOrNull(pos - 1)?.id ?: ""
            }
            tagDao.insertTag(Tag(id = newId(), name = name, groupId = groupId))
            tagName.setText("")
            toast("Tag added")
            rebuild()
        })
        root.addView(Ui.label(this, "New group name"))
        val groupName = Ui.field(this, "e.g. Work")
        root.addView(groupName)
        root.addView(Ui.button(this, "Add group") {
            val name = groupName.text.toString().trim()
            if (name.isEmpty()) { toast("Enter a group name"); return@button }
            tagDao.insertGroup(TagGroup(id = newId(), name = name))
            groupName.setText("")
            toast("Group added")
            rebuild()
        })

        root.addView(Ui.label(this, "All tags (👁 = hide/show, long-press = delete)"))
        listContainer = LinearLayout(this).apply { orientation = LinearLayout.VERTICAL }
        root.addView(listContainer)
        rebuild()
    }

    private fun rebuild() {
        val groups = tagDao.groups()
        groupSpinner.adapter = Ui.spinner(this, listOf("— no group —") + groups.map { it.name }).adapter
        val groupNames = groups.associate { it.id to it.name }
        listContainer.removeAllViews()
        val tags = tagDao.tags()
        if (tags.isEmpty()) {
            listContainer.addView(Ui.bodyText(this, "No tags yet"))
            return
        }
        for (tag in tags) {
            val groupLabel = groupNames[tag.groupId]?.let { " [$it]" } ?: ""
            val row = LinearLayout(this).apply { orientation = LinearLayout.HORIZONTAL }
            val nameView = TextView(this).apply {
                text = "${tag.name}$groupLabel${if (tag.hidden) " (hidden)" else ""}"
                textSize = 16f
                setPadding(0, Ui.dp(this@TagsActivity, 10), 0, Ui.dp(this@TagsActivity, 10))
                layoutParams = LinearLayout.LayoutParams(0, LinearLayout.LayoutParams.WRAP_CONTENT, 1f)
                setOnLongClickListener {
                    AlertDialog.Builder(this@TagsActivity)
                        .setTitle("Delete tag ${tag.name}?")
                        .setPositiveButton("Delete") { _, _ ->
                            tagDao.softDeleteTag(tag.id)
                            toast("Deleted")
                            rebuild()
                        }
                        .setNegativeButton("Cancel", null)
                        .show()
                    true
                }
            }
            row.addView(nameView)
            row.addView(TextView(this).apply {
                text = if (tag.hidden) " — " else " 👁 "
                textSize = 16f
                setOnClickListener {
                    tagDao.updateTag(tag.copy(hidden = !tag.hidden))
                    rebuild()
                }
            })
            listContainer.addView(row)
        }
    }

    private fun toast(message: String) = Toast.makeText(this, message, Toast.LENGTH_SHORT).show()
}
