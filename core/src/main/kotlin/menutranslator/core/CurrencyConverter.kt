package menutranslator.core

/** Kurs: jumlah 1 unit mata uang asal dalam mata uang target, mis. JPY->AUD = 0.0102. */
class CurrencyConverter(private val ratesToTarget: Map<String, Double>, val target: String) {

    /** Mengembalikan teks perkiraan, atau null jika kurs tidak tersedia / harga meragukan. */
    fun format(item: MenuItem): String? {
        if (item.doubtful) return null
        val rate = if (item.price.currency == target) 1.0 else ratesToTarget[item.price.currency] ?: return null
        val minorPerUnit = if (item.price.currency == "JPY" || item.price.currency == "KRW") 1.0 else 100.0
        val value = item.price.amount / minorPerUnit * rate
        return "~%s %.2f".format(target, value)
    }
}
