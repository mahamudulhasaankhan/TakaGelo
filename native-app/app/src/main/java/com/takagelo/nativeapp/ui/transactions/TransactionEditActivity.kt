package com.takagelo.nativeapp.ui.transactions

import android.Manifest
import android.app.Activity
import android.app.DatePickerDialog
import android.app.TimePickerDialog
import android.content.Intent
import android.content.pm.PackageManager
import android.graphics.BitmapFactory
import android.location.LocationManager
import android.net.Uri
import android.os.Bundle
import android.view.View
import android.widget.ArrayAdapter
import android.widget.Button
import android.widget.CheckBox
import android.widget.EditText
import android.widget.ImageView
import android.widget.LinearLayout
import android.widget.RadioGroup
import android.widget.Spinner
import android.widget.TextView
import android.widget.Toast
import com.takagelo.nativeapp.R
import com.takagelo.nativeapp.data.AccountDao
import com.takagelo.nativeapp.data.CategoryDao
import com.takagelo.nativeapp.data.DbHelper
import com.takagelo.nativeapp.data.PictureDao
import com.takagelo.nativeapp.data.TagDao
import com.takagelo.nativeapp.data.TemplateDao
import com.takagelo.nativeapp.data.TransactionDao
import com.takagelo.nativeapp.data.newId
import com.takagelo.nativeapp.domain.Money
import com.takagelo.nativeapp.domain.model.CategoryType
import com.takagelo.nativeapp.domain.model.Picture
import com.takagelo.nativeapp.domain.model.ScheduleFreq
import com.takagelo.nativeapp.domain.model.Template
import com.takagelo.nativeapp.domain.model.TemplateType
import com.takagelo.nativeapp.domain.model.Transaction
import com.takagelo.nativeapp.domain.model.TxType
import com.takagelo.framework.Ui
import com.takagelo.nativeapp.ui.widget.AmountKeypad
import com.takagelo.nativeapp.ui.widget.CategoryTreePickerSheet
import com.takagelo.nativeapp.ui.widget.MapLocationPicker
import java.io.File
import java.time.Instant
import java.time.ZoneId
import java.time.format.DateTimeFormatter
import java.util.Calendar
import java.util.Locale

/**
 * Add / edit a transaction. No extras = add; "tx_id" = edit (+ delete);
 * "template_id" = prefill from a template. Also handles tags, pictures,
 * location and saving the form as a template/schedule (Phase 2).
 */
class TransactionEditActivity : Activity() {

    private lateinit var accountDao: AccountDao
    private lateinit var categoryDao: CategoryDao
    private lateinit var transactionDao: TransactionDao
    private lateinit var tagDao: TagDao
    private lateinit var pictureDao: PictureDao
    private lateinit var templateDao: TemplateDao

    private var editingId: String? = null
    private var selectedTime: Long = System.currentTimeMillis()
    private var categoryIds: List<String> = emptyList()
    private var accountIds: List<String> = emptyList()
    private var latitude: Double? = null
    private var longitude: Double? = null

    private val tagCheckboxes = linkedMapOf<String, CheckBox>()
    private val pendingPicturePaths = mutableListOf<String>()
    private var existingPicturePaths: List<String> = emptyList()

    private val dateFormat: DateTimeFormatter =
        DateTimeFormatter.ofPattern("d MMM yyyy, HH:mm", Locale.ENGLISH)

    override fun onCreate(savedInstanceState: Bundle?) {
        Ui.apply(this)
        super.onCreate(savedInstanceState)
        setContentView(R.layout.activity_transaction_edit)
        Ui.installTopBar(
            this,
            if (intent.getStringExtra("tx_id") != null) "Edit transaction" else "Add transaction",
        )

        val helper = DbHelper(this)
        accountDao = AccountDao(helper)
        categoryDao = CategoryDao(helper)
        transactionDao = TransactionDao(helper)
        tagDao = TagDao(helper)
        pictureDao = PictureDao(helper)
        templateDao = TemplateDao(helper)

        editingId = intent.getStringExtra("tx_id")
        val existing = editingId?.let { transactionDao.getById(it) }
        val template = intent.getStringExtra("template_id")?.let { id ->
            templateDao.allActive().firstOrNull { it.id == id }
        }
        if (existing != null) {
            findViewById<TextView>(R.id.screenTitle).text = "Edit transaction"
            findViewById<Button>(R.id.deleteButton).visibility = View.VISIBLE
            selectedTime = existing.time
            latitude = existing.latitude
            longitude = existing.longitude
            existingPicturePaths = pictureDao.listByTransaction(existing.id).map { it.filePath }
        }

        setupAccountSpinners()
        setupTypeGroup(
            existing?.type ?: template?.type
                ?: intent.getIntExtra("pre_type", TxType.EXPENSE)
        )
        setupTagCheckboxes(existing?.id)
        setupDateButton()
        setupLocationButtons()
        setupPictureButtons()
        setupTemplateButtons()

        updatePictureInfo()

        val prefillAmount = existing?.sourceAmountMinor ?: template?.sourceAmountMinor
            ?: intent.getLongExtra("pre_amount_minor", -1L).takeIf { it >= 0 }
        if (prefillAmount != null) {
            (findViewById<AmountKeypad>(R.id.amountInput)).setText(formatMinorForInput(prefillAmount))
        }
        val prefillDest = existing?.destinationAmountMinor ?: template?.destinationAmountMinor
        if (prefillDest != null && prefillDest != prefillAmount) {
            findViewById<EditText>(R.id.destAmountInput).setText(formatMinorForInput(prefillDest))
        }
        findViewById<EditText>(R.id.commentInput).setText(
            existing?.comment ?: template?.comment ?: intent.getStringExtra("pre_comment") ?: ""
        )
        selectSpinnerById(R.id.categorySpinner, categoryIds,
            existing?.categoryId ?: template?.categoryId ?: intent.getStringExtra("pre_category_id") ?: "")
        selectSpinnerById(R.id.sourceSpinner, accountIds,
            existing?.sourceAccountId ?: template?.sourceAccountId ?: intent.getStringExtra("pre_account_id") ?: "")
        selectSpinnerById(R.id.destSpinner, accountIds, existing?.destinationAccountId ?: template?.destinationAccountId ?: "")

        findViewById<Button>(R.id.saveButton).setOnClickListener { save(existing) }
        findViewById<Button>(R.id.deleteButton).setOnClickListener {
            editingId?.let { transactionDao.softDelete(it) }
            toast("Deleted")
            finish()
        }
    }

    // ---------- type / category / accounts ----------

    private fun currentType(): Int = when (findViewById<RadioGroup>(R.id.typeGroup).checkedRadioButtonId) {
        R.id.typeIncome -> TxType.INCOME
        R.id.typeTransfer -> TxType.TRANSFER
        else -> TxType.EXPENSE
    }

    private fun setupTypeGroup(initialType: Int) {
        val group = findViewById<RadioGroup>(R.id.typeGroup)
        group.check(
            when (initialType) {
                TxType.INCOME -> R.id.typeIncome
                TxType.TRANSFER -> R.id.typeTransfer
                else -> R.id.typeExpense
            }
        )
        group.setOnCheckedChangeListener { _, _ ->
            refreshCategorySpinner()
            onTypeChanged()
        }
        refreshCategorySpinner()
        onTypeChanged()
    }

    private fun onTypeChanged() {
        val isTransfer = currentType() == TxType.TRANSFER
        findViewById<LinearLayout>(R.id.destSection).visibility =
            if (isTransfer) View.VISIBLE else View.GONE
    }

    private fun refreshCategorySpinner() {
        val wanted = when (currentType()) {
            TxType.INCOME -> CategoryType.INCOME
            TxType.TRANSFER -> CategoryType.TRANSFER
            else -> CategoryType.EXPENSE
        }
        val cats = categoryDao.allActive().filter { it.type == wanted && it.visible }
            .sortedWith(compareBy({ it.parentId }, { it.displayOrder }, { it.name }))
        categoryIds = listOf("") + cats.map { it.id }
        val labels = listOf("— none —") + cats.map { it.name }
        val spinner = findViewById<Spinner>(R.id.categorySpinner)
        spinner.adapter = ArrayAdapter(this, android.R.layout.simple_spinner_item, labels)
            .also { it.setDropDownViewResource(android.R.layout.simple_spinner_dropdown_item) }
        spinner.setSelection(0)
        // Long-press opens the 2-level CategoryTreePickerSheet
        spinner.setOnLongClickListener {
            val items = cats.map {
                CategoryTreePickerSheet.CategoryItem(
                    id = it.id,
                    name = it.name,
                    parentId = it.parentId,
                    level = if (it.parentId == "0") 0 else 1,
                )
            }
            val currentId = categoryIds.getOrNull(spinner.selectedItemPosition)
            CategoryTreePickerSheet.show(this, items, currentId) { pickedId ->
                val idx = categoryIds.indexOf(pickedId)
                if (idx >= 0) spinner.setSelection(idx)
            }
            true
        }
    }

    private fun setupAccountSpinners() {
        val accounts = accountDao.allActive().filter { it.visible }
        accountIds = accounts.map { it.id }
        val labels = accounts.map { it.name }
        for (spinnerId in listOf(R.id.sourceSpinner, R.id.destSpinner)) {
            val spinner = findViewById<Spinner>(spinnerId)
            spinner.adapter = ArrayAdapter(this, android.R.layout.simple_spinner_item, labels)
                .also { it.setDropDownViewResource(android.R.layout.simple_spinner_dropdown_item) }
        }
        if (accounts.isNotEmpty()) {
            findViewById<Spinner>(R.id.sourceSpinner).setSelection(0)
            findViewById<Spinner>(R.id.destSpinner).setSelection(if (accounts.size > 1) 1 else 0)
        }
    }

    // ---------- tags ----------

    private fun setupTagCheckboxes(existingTxId: String?) {
        val container = findViewById<LinearLayout>(R.id.tagList)
        val selected = existingTxId?.let { tagDao.tagsForTransaction(it) } ?: emptySet()
        for (tag in tagDao.tags().filter { !it.hidden }) {
            val box = CheckBox(this).apply {
                text = tag.name
                isChecked = tag.id in selected
            }
            tagCheckboxes[tag.id] = box
            container.addView(box)
        }
        if (tagCheckboxes.isEmpty()) {
            container.addView(TextView(this).apply { text = "No tags yet (add them from Tags)" })
        }
    }

    private fun selectedTagIds(): List<String> =
        tagCheckboxes.filter { it.value.isChecked }.keys.toList()

    // ---------- date ----------

    private fun setupDateButton() {
        updateDateButtonLabel()
        findViewById<Button>(R.id.dateButton).setOnClickListener {
            val cal = Calendar.getInstance().apply { timeInMillis = selectedTime }
            DatePickerDialog(
                this,
                { _, year, month, day ->
                    TimePickerDialog(
                        this,
                        { _, hour, minute ->
                            val picked = Calendar.getInstance().apply {
                                set(year, month, day, hour, minute, 0)
                                set(Calendar.MILLISECOND, 0)
                            }
                            selectedTime = picked.timeInMillis
                            updateDateButtonLabel()
                        },
                        cal.get(Calendar.HOUR_OF_DAY), cal.get(Calendar.MINUTE), true,
                    ).show()
                },
                cal.get(Calendar.YEAR), cal.get(Calendar.MONTH), cal.get(Calendar.DAY_OF_MONTH),
            ).show()
        }
    }

    private fun updateDateButtonLabel() {
        val label = Instant.ofEpochMilli(selectedTime).atZone(ZoneId.systemDefault()).format(dateFormat)
        findViewById<Button>(R.id.dateButton).text = label
    }

    // ---------- location ----------

    private fun setupLocationButtons() {
        updateLocationLabel()
        findViewById<Button>(R.id.locationButton).setOnClickListener {
            MapLocationPicker.show(this) { lat, lon ->
                latitude = lat
                longitude = lon
                updateLocationLabel()
            }
        }
        findViewById<Button>(R.id.locationButton).setOnLongClickListener {
            val granted = checkSelfPermission(Manifest.permission.ACCESS_FINE_LOCATION) == PackageManager.PERMISSION_GRANTED ||
                checkSelfPermission(Manifest.permission.ACCESS_COARSE_LOCATION) == PackageManager.PERMISSION_GRANTED
            if (!granted) {
                requestPermissions(
                    arrayOf(Manifest.permission.ACCESS_FINE_LOCATION, Manifest.permission.ACCESS_COARSE_LOCATION),
                    REQUEST_LOCATION,
                )
            } else {
                fetchLocation()
            }
            true
        }
        findViewById<Button>(R.id.clearLocationButton).setOnClickListener {
            latitude = null
            longitude = null
            updateLocationLabel()
        }
    }

    override fun onRequestPermissionsResult(requestCode: Int, permissions: Array<out String>, grantResults: IntArray) {
        super.onRequestPermissionsResult(requestCode, permissions, grantResults)
        if (requestCode == REQUEST_LOCATION) {
            if (grantResults.any { it == PackageManager.PERMISSION_GRANTED }) fetchLocation()
            else toast("Location permission denied")
        }
    }

    private fun fetchLocation() {
        try {
            val manager = getSystemService(LocationManager::class.java)
            val location = listOf(LocationManager.GPS_PROVIDER, LocationManager.NETWORK_PROVIDER)
                .firstNotNullOfOrNull { provider ->
                    try { manager?.getLastKnownLocation(provider) } catch (_: SecurityException) { null }
                }
            if (location == null) {
                toast("Location not available yet — try again outdoors")
                return
            }
            latitude = location.latitude
            longitude = location.longitude
            updateLocationLabel()
        } catch (_: Exception) {
            toast("Could not get location")
        }
    }

    private fun updateLocationLabel() {
        val text = if (latitude != null && longitude != null) {
            String.format(Locale.US, "Location: %.5f, %.5f", latitude, longitude)
        } else {
            "Location: none"
        }
        findViewById<TextView>(R.id.locationLabel).text = text
        findViewById<Button>(R.id.clearLocationButton).visibility =
            if (latitude == null) View.GONE else View.VISIBLE
    }

    // ---------- pictures ----------

    private fun setupPictureButtons() {
        findViewById<Button>(R.id.attachPictureButton).setOnClickListener {
            val intent = Intent(Intent.ACTION_PICK).apply { type = "image/*" }
            startActivityForResult(intent, REQUEST_PICTURE)
        }
        findViewById<Button>(R.id.removePicturesButton).setOnClickListener {
            for (path in existingPicturePaths) File(path).delete()
            for (path in pendingPicturePaths) File(path).delete()
            existingPicturePaths = emptyList()
            pendingPicturePaths.clear()
            editingId?.let { pictureDao.deleteByTransaction(it) }
            updatePictureInfo()
        }
    }

    @Deprecated("Phase 2 simple picker; migrate to ActivityResultContract later")
    override fun onActivityResult(requestCode: Int, resultCode: Int, data: Intent?) {
        super.onActivityResult(requestCode, resultCode, data)
        if (requestCode != REQUEST_PICTURE || resultCode != RESULT_OK) return
        val uri: Uri = data?.data ?: return
        try {
            val dir = File(filesDir, "pictures").apply { mkdirs() }
            val file = File(dir, "${newId()}.jpg")
            contentResolver.openInputStream(uri)?.use { input ->
                file.outputStream().use { output -> input.copyTo(output) }
            }
            val path = file.absolutePath
            val txId = editingId
            if (txId != null) {
                pictureDao.insert(Picture(newId(), txId, path))
                existingPicturePaths = pictureDao.listByTransaction(txId).map { it.filePath }
            } else {
                pendingPicturePaths += path
            }
            updatePictureInfo()
        } catch (_: Exception) {
            toast("Could not attach picture")
        }
    }

    private fun updatePictureInfo() {
        val all = existingPicturePaths + pendingPicturePaths
        findViewById<TextView>(R.id.pictureInfo).text =
            if (all.isEmpty()) "Pictures: none" else "Pictures: ${all.size}"
        findViewById<Button>(R.id.removePicturesButton).visibility =
            if (all.isEmpty()) View.GONE else View.VISIBLE
        val preview = findViewById<ImageView>(R.id.picturePreview)
        val first = all.firstOrNull()
        if (first == null) {
            preview.visibility = View.GONE
        } else {
            preview.visibility = View.VISIBLE
            preview.setImageBitmap(decodeSampled(first))
        }
    }

    private fun decodeSampled(path: String): android.graphics.Bitmap? {
        val bounds = BitmapFactory.Options().apply { inJustDecodeBounds = true }
        BitmapFactory.decodeFile(path, bounds)
        var sample = 1
        while (bounds.outWidth / sample > 1024 || bounds.outHeight / sample > 1024) sample *= 2
        val options = BitmapFactory.Options().apply { inSampleSize = sample }
        return BitmapFactory.decodeFile(path, options)
    }

    // ---------- templates ----------

    private fun setupTemplateButtons() {
        val freqLabels = listOf("Daily", "Weekly", "Monthly", "Yearly")
        val freqSpinner = findViewById<Spinner>(R.id.frequencySpinner)
        freqSpinner.adapter = ArrayAdapter(this, android.R.layout.simple_spinner_item, freqLabels)
            .also { it.setDropDownViewResource(android.R.layout.simple_spinner_dropdown_item) }
        findViewById<Button>(R.id.saveTemplateButton).setOnClickListener { saveAsTemplate(false, freqSpinner) }
        findViewById<Button>(R.id.saveScheduleButton).setOnClickListener { saveAsTemplate(true, freqSpinner) }
    }

    private fun saveAsTemplate(isSchedule: Boolean, freqSpinner: Spinner) {
        val form = readForm() ?: return
        if (isSchedule && selectedTime <= System.currentTimeMillis()) {
            toast("Schedule date must be in the future — pick a future date/time")
            return
        }
        val freq = listOf(ScheduleFreq.DAILY, ScheduleFreq.WEEKLY, ScheduleFreq.MONTHLY, ScheduleFreq.YEARLY)
            .getOrElse(freqSpinner.selectedItemPosition) { ScheduleFreq.MONTHLY }
        val baseName = categoryDao.allActive().firstOrNull { it.id == form.categoryId }?.name
            ?: form.comment.takeIf { it.isNotBlank() }
            ?: "Transaction"
        templateDao.insert(
            Template(
                id = newId(),
                name = baseName,
                templateType = if (isSchedule) TemplateType.SCHEDULE else TemplateType.NORMAL,
                type = form.type,
                categoryId = form.categoryId,
                sourceAccountId = form.sourceId,
                destinationAccountId = form.destId,
                sourceAmountMinor = form.amountMinor,
                destinationAmountMinor = form.destAmount,
                comment = form.comment,
                frequencyType = if (isSchedule) freq else null,
                nextScheduledTime = if (isSchedule) selectedTime else null,
                timeZone = ZoneId.systemDefault().id,
                utcOffsetMinutes = form.offsetMinutes,
            )
        )
        toast(if (isSchedule) "Schedule saved" else "Template saved")
        finish()
    }

    // ---------- save ----------

    private data class FormData(
        val type: Int, val amountMinor: Long, val categoryId: String,
        val sourceId: String, val destId: String, val destAmount: Long,
        val comment: String, val offsetMinutes: Int,
    )

    private fun readForm(): FormData? {
        val amountText = findViewById<AmountKeypad>(R.id.amountInput).getText()
        val amountMinor = Money.parse(amountText)
        if (amountMinor == null || amountMinor <= 0) {
            toast("Enter a valid amount greater than 0")
            return null
        }
        val type = currentType()
        val categoryId = categoryIds.getOrElse(
            findViewById<Spinner>(R.id.categorySpinner).selectedItemPosition
        ) { "" }
        if (type != TxType.TRANSFER && categoryId.isEmpty()) {
            toast("Select a category")
            return null
        }
        val sourceId = accountIds.getOrElse(
            findViewById<Spinner>(R.id.sourceSpinner).selectedItemPosition
        ) { "" }
        if (sourceId.isEmpty()) {
            toast("Select an account")
            return null
        }
        var destId = "0"
        var destAmount = 0L
        if (type == TxType.TRANSFER) {
            destId = accountIds.getOrElse(
                findViewById<Spinner>(R.id.destSpinner).selectedItemPosition
            ) { "" }
            if (destId.isEmpty() || destId == sourceId) {
                toast("Transfer needs a different destination account")
                return null
            }
            val destText = findViewById<EditText>(R.id.destAmountInput).text.toString().trim()
            destAmount = if (destText.isEmpty()) amountMinor else Money.parse(destText) ?: run {
                toast("Enter a valid destination amount")
                return null
            }
            if (destAmount <= 0) {
                toast("Enter a valid destination amount")
                return null
            }
        }
        val comment = findViewById<EditText>(R.id.commentInput).text.toString().trim()
        val offsetMinutes = ZoneId.systemDefault().rules
            .getOffset(Instant.ofEpochMilli(selectedTime)).totalSeconds / 60
        return FormData(type, amountMinor, categoryId, sourceId, destId, destAmount, comment, offsetMinutes)
    }

    private fun save(existing: Transaction?) {
        val form = readForm() ?: return
        val txId: String
        if (existing == null) {
            txId = newId()
            transactionDao.insert(
                Transaction(
                    id = txId,
                    timeSequenceId = transactionDao.nextTimeSequenceId(),
                    type = form.type,
                    categoryId = form.categoryId,
                    time = selectedTime,
                    utcOffsetMinutes = form.offsetMinutes,
                    sourceAccountId = form.sourceId,
                    destinationAccountId = form.destId,
                    sourceAmountMinor = form.amountMinor,
                    destinationAmountMinor = form.destAmount,
                    comment = form.comment,
                    latitude = latitude,
                    longitude = longitude,
                )
            )
            for (path in pendingPicturePaths) {
                pictureDao.insert(Picture(newId(), txId, path))
            }
        } else {
            txId = existing.id
            transactionDao.update(
                existing.copy(
                    type = form.type,
                    categoryId = form.categoryId,
                    time = selectedTime,
                    utcOffsetMinutes = form.offsetMinutes,
                    sourceAccountId = form.sourceId,
                    destinationAccountId = form.destId,
                    sourceAmountMinor = form.amountMinor,
                    destinationAmountMinor = form.destAmount,
                    comment = form.comment,
                    latitude = latitude,
                    longitude = longitude,
                )
            )
            for (path in pendingPicturePaths) {
                pictureDao.insert(Picture(newId(), txId, path))
            }
        }
        tagDao.setTransactionTags(txId, selectedTagIds())
        toast("Saved")
        finish()
    }

    private fun selectSpinnerById(spinnerId: Int, ids: List<String>, targetId: String) {
        val index = ids.indexOf(targetId)
        if (index >= 0) findViewById<Spinner>(spinnerId).setSelection(index)
    }

    private fun formatMinorForInput(minor: Long): String {
        val sign = if (minor < 0) "-" else ""
        val abs = kotlin.math.abs(minor)
        val whole = abs / 100
        val frac = (abs % 100).toString().padStart(2, '0')
        return if (frac == "00") "$sign$whole" else "$sign$whole.$frac"
    }

    private fun toast(message: String) {
        Toast.makeText(this, message, Toast.LENGTH_SHORT).show()
    }

    companion object {
        private const val REQUEST_LOCATION = 43
        private const val REQUEST_PICTURE = 44
    }
}
