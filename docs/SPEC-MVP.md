# Menu Translator — Spesifikasi Teknis MVP (Android)

Nama kerja: belum ditetapkan (jangan gunakan "MenuLens", sudah dipakai aplikasi lain).

## 1. Tujuan

Arahkan kamera ke menu restoran asing. Pengguna melihat terjemahan nama makanan dan harga dalam mata uang pilihannya, dengan harga asli tetap tampil.

Tanpa akun, langganan, database pelanggan, atau pembayaran.

## 2. Ruang lingkup

Wajib: foto menu (tahap 1), live camera (tahap 2), pilihan bahasa dan mata uang, konversi semua harga yang dikenali, harga asli tetap tampil, penanda angka meragukan.

Ditunda: foto makanan AI, info alergi AI. Tidak termasuk: pemesanan, pembayaran, akun.

## 3. Stack

| Komponen | Teknologi |
| --- | --- |
| UI | Kotlin, Jetpack Compose |
| Kamera | CameraX (Preview + ImageAnalysis + ImageCapture) |
| OCR | ML Kit Text Recognition v2 (Latin, Japanese, Chinese, Korean) |
| Terjemahan | ML Kit On-device Translation |
| Kurs | API kurs publik + cache lokal (DataStore) |
| Penyimpanan | Lokal di perangkat |

Thai tidak tercakup Text Recognition v2; evaluasi OCR alternatif setelah MVP.

## 4. Arsitektur

```
CameraX frame / foto
  -> TextRecognizer          (blok teks + bounding box)
  -> MenuParser              (pasangkan nama makanan dengan harga)
  -> PriceValidator          (tandai harga meragukan)
  -> Translator + CurrencyConverter
  -> OverlayRenderer         (gambar di dekat teks asli)
```

Modul:

- `camera/` — preview, analisis frame, tangkap foto
- `ocr/` — pembungkus ML Kit, hasil ke model `TextLine(text, box, confidence)`
- `parser/` — `MenuParser`, `PriceParser` (mata uang, pemisah ribuan, simbol ¥ 円 ₩ 元)
- `translate/` — unduh model bahasa, cache terjemahan per string
- `currency/` — `RateRepository` (online lalu cache, simpan waktu pembaruan)
- `ui/` — layar kamera, hasil foto, pengaturan bahasa dan mata uang

## 5. Aturan inti

**Pemasangan nama dan harga.** Satu baris menu = nama + harga pada baris yang sama, atau harga pada baris berikutnya dengan perataan kanan. Pasangkan berdasarkan kedekatan vertikal dan kolom; jika ambigu, jangan konversi.

**Harga meragukan.** Tampilkan harga asli saja, tanpa konversi, jika:

- confidence OCR di bawah ambang batas
- angka berubah antar frame
- digit tidak wajar untuk menu (mis. 1,800 terbaca 18,000, atau lonjakan 10x dari median menu)
- simbol mata uang tidak terdeteksi

**Stabilisasi live.** Proses maksimal 2-3 frame per detik. Perbarui overlay hanya setelah teks stabil pada N frame berurutan. Tombol "Freeze menu" membekukan hasil.

**Kurs.** Label konversi selalu bertanda perkiraan (`~A$12.00`). Tampilkan waktu pembaruan kurs. Tanpa internet, pakai kurs tersimpan terakhir.

## 6. Tahapan

1. Foto menu statis — Jepang ke Inggris ke AUD. Harga tidak boleh tertukar antar makanan.
2. Live camera — overlay, throttling, stabilisasi.
3. Korea, China, pilihan mata uang, kurs offline.
4. Uji dengan 10-20 wisatawan, bandingkan dengan Google Lens.

## 7. Target uji (usulan, belum terbukti)

| Indikator | Target |
| --- | --- |
| Harga terbaca benar | 99% |
| Nama makanan dikenali | 95% |
| Harga cocok dengan makanan | 99% |
| Hasil awal tampil | maks 3 detik |
| Berhasil membaca menu tanpa bantuan | 90% |

Kesalahan harga diprioritaskan: lebih baik menampilkan harga asli daripada konversi keliru.

## 8. Pertanyaan terbuka

- Nama produk final
- Sumber API kurs dan batas pemakaian gratis
- Set menu uji: kumpulkan 30+ foto menu nyata (Jepang dulu) dengan label benar
- Kebijakan privasi: foto diproses di perangkat, tidak diunggah
