# Pemetaan Kolom Excel ke Tabel Basis Data

Dokumen ini memetakan berkas Excel lama (`Master_Checklist_Self_Assessment_ISO_37001_2016_for_2026_updated_2025.xlsx`) dan templat impor baru ke tabel `Self Assesment`.

## 1. Lembar `MASTER QUESTION` (Impor Bank Pertanyaan)

Aturan penghitungan: baris dihitung sebagai pertanyaan bila kolom `Question` (kolom pertanyaan) terisi teks tidak kosong, bukan berdasarkan kolom nomor urut (PRD 12.1, K3).

| Kolom Excel (Alias yang Dikenali) | Tabel & Kolom Target | Aturan Impor |
|---|---|---|
| `Category`, `Kategori`, `Aspect` (atau `Clause` pada format `MASTER QUESTION` lama yang memiliki kolom `Column2` + `Child`) | `categories.name` | Dicocokkan per standar ISO aktif; dibuat baru bila belum ada. Wajib terisi. |
| `Clause`, `Klausul`, `No Klausul` (atau `Child` pada format `MASTER QUESTION` lama) | `clauses.code`, `clauses.title` | Wajib terisi. Pada kolom `Child` lama (misal `4.1 Memahami Organisasi`), kode dan judul dipecah otomatis. |
| `Clause Title`, `Judul Klausul`, `Sub Clause`, `Sub-Clause` | `clauses.title` | Bila kosong, memakai kode klausul sebagai judul sementara. |
| `Question`, `Pertanyaan` | `questions.text` | Wajib terisi. Baris tanpa teks di kolom ini dilewati. |
| `Department`, `Departemen`, `Divisi`, `Unit`, `Target` (atau `Column2` pada format `MASTER QUESTION` lama) | `question_target_units` / `questions.all_units` | Kode unit organisasi (Divisi/Departemen) dipisah koma atau titik koma (misal `TOP, HCM`). Nilai `ALL` atau `SEMUA` menyetel `all_units = true`. Kode yang belum terdaftar di Struktur Organisasi tidak pernah dialihkan ke `all_units = true`. |
| `Weight`, `Bobot` | `questions.weight` | Angka positif; bawaan `1` bila kosong. |
| `Evidence Guidance`, `Panduan Evidence`, `Control Point`, `Evidence` | `questions.evidence_guidance` | Opsional. Ditampilkan sebagai catatan panduan di dekat area evidence. |
| `Allow N/A`, `Boleh N/A` | `questions.allow_na` | Nilai `ya`, `yes`, `true`, `1` menyetel `true`; selain itu `false`. |
| `Option 1`..`Option 5` / `Opsi 1`..`Opsi 5` / `Response` + `Score` vertikal | `question_options.label`, `question_options.score` | Mendukung kolom horizontal maupun baris vertikal `Response` dan `Score` pada `MASTER QUESTION` lama. Bila kosong, 5 opsi bawaan (`10, 40, 60, 80, 100`) diisi. |

## 2. Penanganan Baris Tidak Lengkap

Pada Excel lama ditemukan baris pertanyaan yang terisi di kolom `Question` tetapi `Category` atau `Clause` kosong (contoh: baris 1699 milik `PLO` pada klausul `8.5.1`). Importer tidak menebak atau membuang baris tersebut secara diam-diam:

1. Tahap pratinjau menandai setiap baris tidak lengkap dengan nomor baris asli dan daftar kolom yang kurang.
2. Admin dapat memilih memperbaiki berkas lalu mengunggah ulang, atau mengimpor hanya baris yang valid sambil melihat daftar baris yang dilewati.

## 3. Pemetaan Kode Kompetensi Auditor (PRD K11)

| Kode di Excel Lama | Kode Standar di Sistem |
|---|---|
| `91`, `91K`, `9001` | `ISO-9001` |
| `27K`, `27001` | `ISO-27001` |
| `14K`, `14001` | `ISO-14001` |
| `45K`, `45001` | `ISO-45001` |
| `37K`, `37001` | `ISO-37001` |
| `ALL` | Seluruh 5 standar ISO aktif |

## 4. Lembar Departemen pada Ekspor Laporan

Setiap lembar ekspor per assessment departemen memuat:

1. Blok kepala dokumen: Periode, Standar, Direktorat, Divisi, Departemen, Auditor, Auditee, Jadwal, Lokasi, dan sumber skor (`Nilai tervalidasi auditor` / `Nilai self auditee`).
2. Tabel butir pertanyaan: Klausul, Kategori, Pertanyaan, Jawaban Auditee, Kondisi Saat Ini, Nilai Self, Nilai Validasi Auditor, Bobot, Status Temuan, Poin Temuan, Rencana Mitigasi, Tanggal NCA, Tenggat, Daftar Evidence.
3. Ringkasan skor per kategori (rata-rata tertimbang) dan skor keseluruhan standar (rata-rata skor kategori yang memiliki pertanyaan terisi).
