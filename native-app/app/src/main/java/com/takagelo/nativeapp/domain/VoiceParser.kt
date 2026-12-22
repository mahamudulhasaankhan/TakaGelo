package com.takagelo.nativeapp.domain

import com.takagelo.nativeapp.domain.model.TxType

/** Result of parsing a spoken/text Bengali-Banglish-English transaction. */
data class ParsedVoice(
    val type: Int,
    /** Amount in minor units, null when no amount was found. */
    val amountMinor: Long?,
    val accountHint: String?,
    val categoryHint: String?,
    val comment: String,
)

/**
 * 100% offline voice-to-transaction parser, ported from the web app
 * (src/lib/local/voiceParser.ts). Extracts type, amount, account hint and
 * category hint from spoken text. Pure Kotlin — unit-tested.
 */
object VoiceParser {

    private val BANGLA_DIGITS = mapOf(
        '০' to '0', '১' to '1', '২' to '2', '৩' to '3', '৪' to '4',
        '৫' to '5', '৬' to '6', '৭' to '7', '৮' to '8', '৯' to '9',
    )

    private val NUMBER_WORDS = mapOf(
        "ek" to 1L, "eksho" to 100L, "ekso" to 100L,
        "dui" to 2L, "duisho" to 200L, "dusho" to 200L,
        "tin" to 3L, "tinsho" to 300L,
        "char" to 4L, "charsho" to 400L,
        "pach" to 5L, "pachsho" to 500L,
        "choy" to 6L, "choy sho" to 600L,
        "sat" to 7L, "sats ho" to 700L,
        "at" to 8L, "noy" to 9L,
        "dos" to 10L, "egaro" to 11L, "baro" to 12L, "tero" to 13L,
        "chouddo" to 14L, "ponero" to 15L, "sholo" to 16L, "shotero" to 17L,
        "atharo" to 18L, "unish" to 19L, "kuri" to 20L,
        "pachchish" to 25L, "trish" to 30L, "chollish" to 40L,
        "ponchash" to 50L, "shaat" to 60L, "sottor" to 70L, "aashi" to 80L,
        "nobboi" to 90L, "eksho" to 100L,
        "dedsho" to 150L,
    )

    private val BANGLA_NUMBER_WORDS = mapOf(
        "এক" to 1L, "দুই" to 2L, "তিন" to 3L, "চার" to 4L, "পাঁচ" to 5L,
        "ছয়" to 6L, "ছয়" to 6L, "সাত" to 7L, "আট" to 8L, "নয়" to 9L, "নয়" to 9L,
        "দশ" to 10L, "এগারো" to 11L, "বারো" to 12L, "তেরো" to 13L, "চৌদ্দ" to 14L,
        "পনেরো" to 15L, "পনের" to 15L, "ষোলো" to 16L, "ষোল" to 16L,
        "সতেরো" to 17L, "সতের" to 17L, "আঠারো" to 18L, "আঠার" to 18L,
        "উনিশ" to 19L, "বিশ" to 20L, "কুড়ি" to 20L, "কুড়ি" to 20L,
        "পঁচিশ" to 25L, "ত্রিশ" to 30L, "পঁয়ত্রিশ" to 35L, "চল্লিশ" to 40L,
        "পঁয়তাল্লিশ" to 45L, "পঞ্চাশ" to 50L, "ষাট" to 60L, "সত্তর" to 70L,
        "আশি" to 80L, "নব্বই" to 90L,
        "একশো" to 100L, "একশ" to 100L, "দুইশো" to 200L, "দুশো" to 200L,
        "তিনশো" to 300L, "চারশো" to 400L, "পাঁচশো" to 500L,
        "ছয়শো" to 600L, "ছয়শো" to 600L, "সাতশো" to 700L, "আটশো" to 800L,
        "নয়শো" to 900L, "নয়শো" to 900L, "হাজার" to 1000L,
        "দেড়শো" to 150L, "দেড়শো" to 150L,
    )

    private val MULTIPLIERS = mapOf(
        "sho" to 100L, "shoto" to 100L, "hundred" to 100L, "শো" to 100L, "শত" to 100L, "শ" to 100L,
        "hajar" to 1000L, "hazara" to 1000L, "thousand" to 1000L, "হাজার" to 1000L,
        "lakh" to 100000L, "lakkha" to 100000L, "lakh taka" to 100000L, "লাখ" to 100000L, "লক্ষ" to 100000L,
    )

    private val INCOME_KEYWORDS = listOf(
        "pelam", "peyechi", "paici", "paisi", "payechi", "beton", "salary", "bonus",
        "income", "received", "receive", "earned", "credited", "labh", "lav",
        "pathalo", "diyeche", "dise", "ferot pelam",
        "পেলাম", "পেয়েছি", "পেয়েছি", "পাইছি", "পেলে", "আয়", "আয়",
        "বেতন", "স্যালারি", "বোনাস", "লাভ", "পাঠালো", "দিছে", "ফেরত পেলাম", "রিসিভ", "ক্রেডিট",
    )

    private val TRANSFER_KEYWORDS = listOf(
        "transfer", "cash out", "cash in", "send money", "pathalam", "pathiyechi", "pathiye jao",
        "ট্রান্সফার", "স্থানান্তর", "ক্যাশ আউট", "ক্যাশ ইন", "সেন্ড মানি", "পাঠালাম", "পাঠিয়েছি", "পাঠিয়েছি",
    )

    private val ACCOUNT_HINTS: List<Pair<String, List<String>>> = listOf(
        "bkash" to listOf("bkash", "বিকাশ"),
        "nagad" to listOf("nagad", "নগদ"),
        "rocket" to listOf("rocket", "রকেট"),
        "upay" to listOf("upay", "উপায়", "উপায়"),
        "bank" to listOf("bank", "dbbl", "city bank", "islami bank", "ব্যাংক", "ব্যাংকে"),
        "card" to listOf("card", "credit card", "debit card", "কার্ড"),
        "cash" to listOf("cash", "ক্যাশ"),
    )

    private val CATEGORY_HINTS: List<Pair<String, List<String>>> = listOf(
        "food" to listOf("food", "khabar", "cha", "coffee", "lunch", "dinner", "breakfast", "bhat", "bazar khawa", "খাবার", "চা", "কফি", "নাস্তা", "লাঞ্চ", "ডিনার", "বিরিয়ানি", "ভাত", "খেলাম", "খেয়েছি", "খেয়েছি"),
        "transport" to listOf("transport", "rickshaw", "bus", "cng", "uber", "pathao", "vara", "fare", "fuel", "rickshaw", "রিকশা", "বাস", "সিএনজি", "ভাড়া", "ভাড়া", "তেল", "পেট্রোল", "গাড়ি", "ট্রেন"),
        "health" to listOf("health", "medicine", "doctor", "hospital", "pharmacy", "oshudh", "ঔষধ", "ওষুধ", "ডাক্তার", "হাসপাতাল", "ফার্মেসি"),
        "shopping" to listOf("shopping", "bazar", "clothes", "shoes", "market", "kenlam", "kinechi", "বাজার", "শপিং", "কিনলাম", "কিনেছি", "জামা", "কাপড়", "জুতা", "মার্কেট"),
        "utilities" to listOf("bill", "internet", "wifi", "recharge", "electricity", "gas", "water", "বিদ্যুৎ", "কারেন্ট", "পানি", "গ্যাস", "ইন্টারনেট", "রিচার্জ", "বিল"),
        "rent" to listOf("rent", "basha vara", "বাসা ভাড়া", "বাসা ভাড়া", "রুম ভাড়া", "ভাড়া দিলাম"),
        "salary" to listOf("salary", "beton", "bonus", "বেতন", "স্যালারি", "বোনাস"),
        "education" to listOf("education", "book", "tuition", "course", "school", "college", "বই", "খাতা", "কলম", "টিউশন", "ফি", "কোর্স"),
    )

    fun normalizeDigits(text: String): String =
        text.map { BANGLA_DIGITS[it] ?: it }.joinToString("")

    fun parse(rawText: String): ParsedVoice {
        val text = normalizeDigits(rawText).trim()
        val lower = text.lowercase()
        val type = when {
            TRANSFER_KEYWORDS.any { lower.contains(it.lowercase()) } -> TxType.TRANSFER
            INCOME_KEYWORDS.any { lower.contains(it.lowercase()) } -> TxType.INCOME
            else -> TxType.EXPENSE
        }
        val amountMinor = extractAmountMinor(text)
        val accountHint = ACCOUNT_HINTS.firstOrNull { (_, words) -> words.any { lower.contains(it.lowercase()) } }?.first
        val categoryHint = CATEGORY_HINTS.firstOrNull { (_, words) -> words.any { lower.contains(it.lowercase()) } }?.first
        return ParsedVoice(type, amountMinor, accountHint, categoryHint, text)
    }

    /** First number in the text (digits, or number words with multipliers), as minor units. */
    fun extractAmountMinor(text: String): Long? {
        val normalized = normalizeDigits(text)
        // 1) Digit sequences like 500, 1,250.50, 2.5
        val digitMatch = Regex("""\d{1,3}(?:,\d{3})+(?:\.\d{1,2})?|\d+(?:\.\d{1,2})?""").find(normalized)
        if (digitMatch != null) {
            Money.parse(digitMatch.value)?.let { return it }
        }
        // 2) Word numbers (bangla script or roman), with optional multiplier words.
        val tokens = normalized.lowercase().split(Regex("""\s+""")).filter { it.isNotEmpty() }
          .map { it.trim('.', ',', '?', '!', '"') }
        var i = 0
        while (i < tokens.size) {
            val wordValue = BANGLA_NUMBER_WORDS[tokens[i]] ?: NUMBER_WORDS[tokens[i]]
            if (wordValue != null) {
                var total = wordValue
                var j = i + 1
                // Multiplier right after the number word (sho/hazar/lakh...), chains allowed.
                while (j < tokens.size) {
                    val mult = MULTIPLIERS[tokens[j]]
                    if (mult == null) break
                    total *= mult
                    j++
                }
                // A bare multiplier word itself (e.g. "sho taka" following a digit) is handled above.
                return total * 100
            }
            // Bare multiplier with implicit 1 (e.g. "lakh taka").
            MULTIPLIERS[tokens[i]]?.let { return it * 100 }
            i++
        }
        return null
    }
}
