package menutranslator.core

/** Menandai harga yang kemungkinan salah baca, mis. 1,800 terbaca 18,000. */
object PriceValidator {
    private const val OUTLIER_FACTOR = 8

    fun flag(items: List<MenuItem>): List<MenuItem> {
        if (items.size < 3) return items
        val sorted = items.map { it.price.amount }.sorted()
        val median = sorted[sorted.size / 2]
        return items.map {
            val a = it.price.amount
            val outlier = median > 0 && (a >= median * OUTLIER_FACTOR || a * OUTLIER_FACTOR <= median)
            if (outlier) it.copy(doubtful = true) else it
        }
    }
}
