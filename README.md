# Menu Translator

Android app (Kotlin, Compose, ML Kit) yang menerjemahkan menu restoran asing dan mengonversi harga. Lihat `docs/SPEC-MVP.md`.

- `core/` — logika murni JVM (parser harga, pemasangan nama-harga, validasi, konversi) dengan unit test
- `app/` — Android: pilih foto, OCR Jepang, terjemahan ke Inggris, tampilan hasil (Tahap 1)

```
./gradlew :core:test
./gradlew :app:assembleDebug   # perlu Android SDK
```

Status: Tahap 1 belum diuji di perangkat. Kurs masih konstanta contoh.
