package menutranslator.core

/** Satu baris teks hasil OCR, dengan kotak pembatas dalam piksel gambar. */
data class TextLine(
    val text: String,
    val left: Int,
    val top: Int,
    val right: Int,
    val bottom: Int,
) {
    val centerY: Int get() = (top + bottom) / 2
    val height: Int get() = bottom - top
}

/** Harga dalam satuan terkecil yang dipakai menu (mis. yen utuh), tanpa Double. */
data class Price(val amount: Long, val currency: String, val raw: String)

data class MenuItem(
    val name: TextLine,
    val price: Price,
    val priceLine: TextLine,
    val doubtful: Boolean = false,
)
