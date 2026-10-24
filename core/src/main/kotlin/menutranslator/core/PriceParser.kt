package menutranslator.core

/** Mengenali harga seperti "¥1,200", "1200円", "₩9,000", "12.50". Mengembalikan null jika bukan harga. */
object PriceParser {
    private val symbols = mapOf(
        '¥' to "JPY", '円' to "JPY", '￥' to "JPY",
        '₩' to "KRW", '원' to "KRW",
        '元' to "CNY",
        '$' to "USD", '€' to "EUR", '£' to "GBP",
    )

    private val number = Regex("""\d{1,3}(?:[,.]\d{3})+|\d+(?:[.]\d{1,2})?""")

    fun parse(text: String, defaultCurrency: String): Price? {
        val trimmed = text.trim()
        val digits = number.find(trimmed) ?: return null
        // Teks harus pada dasarnya hanya harga: simbol + angka, tanpa kata lain.
        val remainder = trimmed.removeRange(digits.range).filterNot { it.isWhitespace() }
        if (remainder.any { it.isLetter() && it !in symbols }) return null

        val currency = remainder.firstNotNullOfOrNull { symbols[it] } ?: defaultCurrency
        val numeric = digits.value
        val amount = toMinorUnits(numeric, currency) ?: return null
        return Price(amount, currency, trimmed)
    }

    /** JPY/KRW tanpa desimal; mata uang lain disimpan dalam sen. */
    private fun toMinorUnits(numeric: String, currency: String): Long? {
        val noDecimals = currency == "JPY" || currency == "KRW"
        val hasThousands = Regex("""\d{1,3}([,.]\d{3})+""").matches(numeric)
        if (hasThousands) {
            val whole = numeric.replace(",", "").replace(".", "").toLongOrNull() ?: return null
            return if (noDecimals) whole else whole * 100
        }
        return if (noDecimals) {
            numeric.substringBefore('.').toLongOrNull()
        } else {
            val (w, f) = numeric.split('.').let { it[0] to it.getOrElse(1) { "" } }
            (w.toLongOrNull() ?: return null) * 100 + f.padEnd(2, '0').take(2).toLong()
        }
    }
}
