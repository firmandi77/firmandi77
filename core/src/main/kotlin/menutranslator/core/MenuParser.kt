package menutranslator.core

/**
 * Memasangkan nama makanan dengan harga berdasarkan posisi.
 * Jika pemasangan ambigu, item dilewati: lebih baik tidak menampilkan konversi
 * daripada menampilkan harga milik makanan lain.
 */
class MenuParser(private val defaultCurrency: String) {

    fun parse(lines: List<TextLine>): List<MenuItem> {
        val priced = lines.mapNotNull { l -> PriceParser.parse(l.text, defaultCurrency)?.let { l to it } }
        val names = lines.filter { PriceParser.parse(it.text, defaultCurrency) == null }

        // Setiap harga mencari nama pada baris yang sejajar di sebelah kirinya.
        val candidates = priced.map { (pl, price) ->
            val sameRow = names.filter { n ->
                n.right <= pl.left + pl.height && overlapsVertically(n, pl)
            }
            Triple(pl, price, sameRow.maxByOrNull { it.right })
        }

        // Satu nama hanya boleh dipakai satu harga.
        val usedBy = candidates.groupBy { it.third }.filterKeys { it != null }
        val items = candidates.mapNotNull { (pl, price, name) ->
            if (name == null || (usedBy[name]?.size ?: 0) != 1) null
            else MenuItem(name, price, pl)
        }
        return PriceValidator.flag(items)
    }

    private fun overlapsVertically(a: TextLine, b: TextLine): Boolean {
        val overlap = minOf(a.bottom, b.bottom) - maxOf(a.top, b.top)
        return overlap > 0 && overlap >= minOf(a.height, b.height) / 2
    }
}
