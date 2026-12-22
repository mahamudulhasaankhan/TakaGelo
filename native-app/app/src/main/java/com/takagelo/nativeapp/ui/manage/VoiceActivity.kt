package com.takagelo.nativeapp.ui.manage

import android.Manifest
import android.app.Activity
import android.content.Intent
import android.content.pm.PackageManager
import android.os.Bundle
import android.speech.RecognizerIntent
import android.speech.SpeechRecognizer
import android.widget.Button
import android.widget.EditText
import android.widget.TextView
import android.widget.Toast
import com.takagelo.nativeapp.data.AccountDao
import com.takagelo.nativeapp.data.CategoryDao
import com.takagelo.nativeapp.data.DbHelper
import com.takagelo.nativeapp.domain.Money
import com.takagelo.nativeapp.domain.VoiceParser
import com.takagelo.nativeapp.domain.model.Account
import com.takagelo.nativeapp.domain.model.Category
import com.takagelo.nativeapp.domain.model.CategoryType
import com.takagelo.nativeapp.domain.model.TxType
import com.takagelo.nativeapp.ui.Ui
import com.takagelo.nativeapp.ui.transactions.TransactionEditActivity
import java.util.Locale

/**
 * Voice input (Phase 3): SpeechRecognizer (bn-BD) -> VoiceParser ->
 * prefilled transaction form. A manual text field is included so parsing can
 * be tried without a microphone or on devices without speech services.
 */
class VoiceActivity : Activity() {

    private lateinit var accountDao: AccountDao
    private lateinit var categoryDao: CategoryDao

    private lateinit var heardView: TextView
    private lateinit var parsedView: TextView
    private lateinit var openButton: Button
    private var parsedText: String = ""

    override fun onCreate(savedInstanceState: Bundle?) {
        Ui.apply(this)
        super.onCreate(savedInstanceState)
        val helper = DbHelper(this)
        accountDao = AccountDao(helper)
        categoryDao = CategoryDao(helper)

        val root = Ui.screenRoot(this)
        root.addView(Ui.title(this, "Voice transaction"))
        root.addView(Ui.bodyText(this, "Say e.g. “bikash theke 500 taka pathalam” or “bazar theke dui sho taka khoroch”."))
        root.addView(Ui.button(this, "🎤 Tap to speak") { startListening() })

        root.addView(Ui.label(this, "Or type it"))
        val manualInput = Ui.field(this, "Type the spoken sentence…")
        root.addView(manualInput)
        root.addView(Ui.button(this, "Parse text") { onText(manualInput.text.toString()) })

        root.addView(Ui.label(this, "Heard"))
        heardView = Ui.bodyText(this, "—")
        root.addView(heardView)
        root.addView(Ui.label(this, "Parsed"))
        parsedView = Ui.bodyText(this, "—")
        root.addView(parsedView)

        openButton = Ui.button(this, "Open transaction form") { openForm() }
        openButton.isEnabled = false
        root.addView(openButton)
    }

    private fun startListening() {
        if (checkSelfPermission(Manifest.permission.RECORD_AUDIO) != PackageManager.PERMISSION_GRANTED) {
            requestPermissions(arrayOf(Manifest.permission.RECORD_AUDIO), REQUEST_AUDIO)
            return
        }
        listen()
    }

    override fun onRequestPermissionsResult(requestCode: Int, permissions: Array<out String>, grantResults: IntArray) {
        super.onRequestPermissionsResult(requestCode, permissions, grantResults)
        if (requestCode == REQUEST_AUDIO) {
            if (grantResults.any { it == PackageManager.PERMISSION_GRANTED }) listen()
            else toast("Microphone permission denied — type the sentence instead")
        }
    }

    private fun listen() {
        if (!SpeechRecognizer.isRecognitionAvailable(this)) {
            toast("Speech recognition is not available on this device — type the sentence")
            return
        }
        val intent = Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH).apply {
            putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM)
            putExtra(RecognizerIntent.EXTRA_LANGUAGE, "bn-BD")
            putExtra(RecognizerIntent.EXTRA_LANGUAGE_PREFERENCE, "bn-BD")
            putExtra(RecognizerIntent.EXTRA_PROMPT, "Speak your transaction…")
            putExtra(RecognizerIntent.EXTRA_PARTIAL_RESULTS, true)
        }
        val recognizer = SpeechRecognizer.createSpeechRecognizer(this)
        recognizer.setRecognitionListener(object : android.speech.RecognitionListener {
            override fun onResults(results: Bundle?) {
                val texts = results?.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION)
                val text = texts?.firstOrNull().orEmpty()
                if (text.isNotBlank()) onText(text) else toast("Did not hear anything")
                recognizer.destroy()
            }
            override fun onError(error: Int) {
                toast("Speech error ($error) — try typing the sentence")
                recognizer.destroy()
            }
            override fun onReadyForSpeech(params: Bundle?) {}
            override fun onBeginningOfSpeech() {}
            override fun onRmsChanged(rmsdB: Float) {}
            override fun onBufferReceived(buffer: ByteArray?) {}
            override fun onEndOfSpeech() {}
            override fun onPartialResults(partialResults: Bundle?) {
                val texts = partialResults?.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION)
                texts?.firstOrNull()?.let { heardView.text = it }
            }
            override fun onEvent(eventType: Int, params: Bundle?) {}
        })
        recognizer.startListening(intent)
    }

    private fun onText(raw: String) {
        val text = raw.trim()
        if (text.isEmpty()) return
        parsedText = text
        heardView.text = text
        val parsed = VoiceParser.parse(text)
        val typeLabel = when (parsed.type) {
            TxType.INCOME -> "Income"
            TxType.TRANSFER -> "Transfer"
            else -> "Expense"
        }
        val amountText = parsed.amountMinor?.let { Money.format(it) } ?: "?"
        val account = resolveAccount(parsed.accountHint)
        val category = resolveCategory(parsed)
        parsedView.text =
            "Type: $typeLabel\nAmount: $amountText\n" +
                "Account: ${account?.name ?: parsed.accountHint ?: "—"}\n" +
                "Category: ${category?.name ?: parsed.categoryHint ?: "—"}"
        parsedAccountId = account?.id
        parsedCategoryId = category?.id
        parsedType = parsed.type
        parsedAmountMinor = parsed.amountMinor
        openButton.isEnabled = true
    }

    private var parsedAccountId: String? = null
    private var parsedCategoryId: String? = null
    private var parsedType: Int = TxType.EXPENSE
    private var parsedAmountMinor: Long? = null

    private fun resolveAccount(hint: String?): Account? {
        if (hint.isNullOrEmpty()) return null
        val accounts = accountDao.allActive().filter { it.visible }
        return accounts.firstOrNull { it.name.lowercase().contains(hint.lowercase()) }
            ?: accounts.firstOrNull { hint.lowercase().contains(it.name.lowercase().split(" ").first()) }
    }

    private fun resolveCategory(parsed: com.takagelo.nativeapp.domain.ParsedVoice): Category? {
        val hint = parsed.categoryHint ?: return null
        val wantedType = when (parsed.type) {
            TxType.INCOME -> CategoryType.INCOME
            TxType.TRANSFER -> CategoryType.TRANSFER
            else -> CategoryType.EXPENSE
        }
        val categories = categoryDao.allActive().filter { it.type == wantedType && it.visible }
        val keywords = when (hint) {
            "food" -> listOf("food")
            "transport" -> listOf("transport")
            "health" -> listOf("health", "medical")
            "shopping" -> listOf("shopping", "cloth")
            "utilities" -> listOf("utilit", "bill", "housing")
            "rent" -> listOf("rent", "housing")
            "salary" -> listOf("salary", "income")
            "education" -> listOf("education", "study")
            else -> listOf(hint)
        }
        return categories.firstOrNull { category ->
            keywords.any { category.name.lowercase().contains(it) }
        }
    }

    private fun openForm() {
        val intent = Intent(this, TransactionEditActivity::class.java).apply {
            putExtra("pre_type", parsedType)
            putExtra("pre_comment", parsedText)
            parsedAmountMinor?.let { putExtra("pre_amount_minor", it) }
            parsedAccountId?.let { putExtra("pre_account_id", it) }
            parsedCategoryId?.let { putExtra("pre_category_id", it) }
        }
        startActivity(intent)
    }

    private fun toast(message: String) = Toast.makeText(this, message, Toast.LENGTH_SHORT).show()

    companion object {
        private const val REQUEST_AUDIO = 45
        @Suppress("unused") private val LOCALE_FALLBACK = Locale("bn", "BD")
    }
}
