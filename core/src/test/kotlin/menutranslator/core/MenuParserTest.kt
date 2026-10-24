package menutranslator.core

import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertNull
import kotlin.test.assertTrue

class PriceParserTest {
    @Test fun yenWithSymbolAndComma() {
        val p = PriceParser.parse("¥1,200", "JPY")!!
        assertEquals(1200, p.amount); assertEquals("JPY", p.currency)
    }

    @Test fun yenWithSuffix() = assertEquals(650, PriceParser.parse("650円", "JPY")!!.amount)

    @Test fun decimalsUseMinorUnits() = assertEquals(1250, PriceParser.parse("12.50", "AUD")!!.amount)

    @Test fun plainWordIsNotPrice() = assertNull(PriceParser.parse("焼き餃子", "JPY"))

    @Test fun mixedTextIsNotPrice() = assertNull(PriceParser.parse("Set A 1200", "JPY"))
}

class MenuParserTest {
    private fun line(t: String, l: Int, top: Int, r: Int) = TextLine(t, l, top, r, top + 40)

    @Test fun pairsNameAndPriceOnSameRow() {
        val lines = listOf(
            line("醤油ラーメン", 10, 100, 300), line("¥1,200", 600, 102, 720),
            line("焼き餃子", 10, 160, 250), line("¥650", 600, 162, 700),
            line("鶏の唐揚げ", 10, 220, 280), line("¥850", 600, 222, 700),
        )
        val items = MenuParser("JPY").parse(lines)
        assertEquals(listOf(1200L, 650L, 850L), items.map { it.price.amount })
        assertEquals("焼き餃子", items[1].name.text)
    }

    @Test fun skipsPriceWithoutNameOnItsRow() {
        val items = MenuParser("JPY").parse(listOf(line("焼き餃子", 10, 100, 250), line("¥650", 600, 300, 700)))
        assertTrue(items.isEmpty())
    }

    @Test fun flagsTenfoldOutlier() {
        val lines = listOf(
            line("A", 10, 100, 100), line("¥800", 600, 100, 700),
            line("B", 10, 160, 100), line("¥900", 600, 160, 700),
            line("C", 10, 220, 100), line("¥1,000", 600, 220, 700),
            line("D", 10, 280, 100), line("¥18,000", 600, 280, 720),
        )
        val items = MenuParser("JPY").parse(lines)
        assertTrue(items.last().doubtful)
        assertEquals(false, items.first().doubtful)
    }
}

class CurrencyConverterTest {
    private val conv = CurrencyConverter(mapOf("JPY" to 0.01), "AUD")
    private fun item(amount: Long, doubtful: Boolean = false) = MenuItem(
        TextLine("x", 0, 0, 1, 1), Price(amount, "JPY", "x"), TextLine("x", 0, 0, 1, 1), doubtful,
    )

    @Test fun convertsYen() = assertEquals("~AUD 12.00", conv.format(item(1200)))
    @Test fun doubtfulHasNoConversion() = assertNull(conv.format(item(18000, doubtful = true)))
    @Test fun unknownRateHasNoConversion() = assertNull(CurrencyConverter(emptyMap(), "AUD").format(item(100)))
}
