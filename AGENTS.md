# AGENTS.md

Panduan untuk agen AI dan developer yang mengerjakan repositori ini. Baca seluruhnya sebelum mengubah apa pun.

Urutan baca untuk setiap tugas:

1. `PRD.md`: apa yang dibangun dan apa yang tidak.
2. `AGENTS.md` (file ini): tumpukan teknologi, struktur, aturan kode.
3. `SKILLS.md`: standar kualitas UI, teks, kode, dan data supaya hasil tidak terasa buatan AI. Wajib dibaca sebelum menyentuh antarmuka, teks, atau data contoh.
4. `DESIGN.md`: arah visual yang sudah disetujui pemilik produk (nama aplikasi `Self Assesment`, logo `icon.png`, tema terang dengan palet navy `#033C8B`, huruf, bentuk, susunan layar per peran, dan token).

Bila ada yang tidak jelas dan menyangkut perilaku produk, tanyakan atau catat sebagai pertanyaan terbuka di `PRD.md` bagian 12. Jangan menebak lalu membangunnya.

---

## 1. Gambaran singkat

Aplikasi web internal untuk self assessment ISO (27001, 14001, 45001, 9001, 37001). Tiga peran: Admin, Auditor, Auditee. Pertanyaan dan pilihan jawaban dapat diubah admin. Setiap jawaban wajib punya evidence. Hasil ditampilkan sebagai dashboard.

## 2. Tumpukan teknologi

Next.js, TypeScript, PostgreSQL, Prisma, dan Docker untuk server sendiri sudah diputuskan pemilik produk (PRD 12.1, K1). Pustaka pendukung di tabel adalah pilihan agen. Mengganti salah satunya boleh bila alasannya ditulis di `docs/decisions/` dan pemilik produk setuju.

| Lapisan | Pilihan | Alasan |
|---------|---------|--------|
| Bahasa | TypeScript, mode `strict` | Skor dan hak akses terlalu penting untuk dibiarkan tanpa tipe |
| Kerangka | Next.js (App Router), versi stabil terbaru saat inisialisasi, dikunci di `package.json` | Satu proyek untuk UI dan server, Server Actions cocok untuk form berat |
| Runtime | Node.js LTS | |
| Paket manager | pnpm | Satu manajer saja, jangan campur dengan npm atau yarn |
| Basis data | PostgreSQL | Relasional, banyak relasi dan agregasi skor |
| ORM dan migrasi | Prisma | Skema tertulis jelas, migrasi terlacak |
| Autentikasi | Auth.js dengan Credentials (email dan kata sandi), sesi di basis data | SSO bisa ditambah kemudian tanpa mengubah model peran |
| Validasi | Zod | Satu skema dipakai form dan server |
| Form | React Hook Form + Zod resolver | |
| Tabel | TanStack Table | Pengurutan, filter, kolom sesuai keputusan pengguna |
| Grafik | Apache ECharts | Punya heat map dan radar bawaan, dibutuhkan untuk matriks departemen x kategori |
| Gaya | Tailwind CSS dengan token dari `DESIGN.md` bagian 11 (`src/styles/tokens.css`), dipetakan ke `tailwind.config` | Token berasal dari `DESIGN.md`, bukan tema bawaan |
| Huruf | Source Sans 3 dan Source Serif 4 lewat `next/font` | Disajikan dari server sendiri tanpa CDN, sesuai `DESIGN.md` bagian 4 |
| Komponen dasar | Radix UI primitives, gaya ditulis sendiri | Aksesibilitas dasar didapat, tampilan tidak terlihat seperti kit bawaan |
| Excel | ExcelJS | Impor `MASTER QUESTION` dan ekspor laporan |
| Penyimpanan evidence | Antarmuka `Storage` dengan driver disk lokal (dev, server sendiri) dan driver S3-compatible | Lokasi hosting belum diputuskan |
| Email | Nodemailer lewat SMTP organisasi | Ditunda ke P1 |
| Pengujian unit | Vitest | |
| Pengujian e2e | Playwright | |
| Lint dan format | ESLint, Prettier | |
| Kontainer | Docker dan `docker-compose.yml` (app, postgres, penyimpanan) | |

Jangan menambah dependensi baru tanpa alasan. Sebelum menambah, cek apakah pustaka yang sudah ada atau 20 baris kode biasa sudah cukup. Dependensi baru ditulis alasannya di pesan commit.

## 3. Struktur folder

```
Self-Assesment/
  PRD.md
  AGENTS.md
  SKILLS.md
  DESIGN.md                 arah visual yang disetujui pemilik produk (tema terang navy)
  public/
    icon.png                logo resmi dari icon.png di root proyek
  docs/
    decisions/              catatan keputusan teknis, satu file per keputusan
    excel-mapping.md        pemetaan kolom Excel lama ke tabel
  prisma/
    schema.prisma
    migrations/             jangan diedit setelah dipakai
    seed.ts                 hanya data referensi nyata, tanpa data karangan
  scripts/
    import-master-question.ts
  src/
    app/
      (auth)/login/
      (app)/
        layout.tsx          kerangka berbeda per peran
        dashboard/
        assessments/[id]/   halaman pengisian (Auditee) dan tinjauan (Auditor)
        review/             antrean Auditor
        findings/
        admin/
          standards/
          questions/
          organization/
          users/
          periods/
          audit-log/
      api/
        evidence/[id]/      unduh berkas dengan pemeriksaan hak akses
        health/
    modules/                satu folder per konsep domain
      standards/
      questions/
      periods/
      assessments/
      evidence/
      findings/
      organization/
      users/
      reports/
      audit-log/
      scoring/              fungsi murni, tanpa akses basis data
        Setiap modul berisi:
          actions.ts        Server Actions (mutasi), selalu cek peran
          queries.ts        pembacaan data, selalu cek lingkup akses
          schema.ts         skema Zod
          components/       komponen khusus modul
          *.test.ts
    lib/
      db.ts                 klien Prisma tunggal
      auth.ts               konfigurasi Auth.js
      rbac.ts               requireRole, requireAssessmentAccess, dst.
      env.ts                validasi variabel lingkungan dengan Zod
      storage/              antarmuka dan driver penyimpanan
      format.ts             angka, tanggal WIB, format id-ID
    components/
      ui/                   primitif umum (Button, Field, Dialog, Table, StatusMark, icons)
      charts/               pembungkus ECharts (Heatmap, TrendBars)
      layout/
    styles/
      tokens.css            variabel dari DESIGN.md bagian 11
  tests/
    e2e/                    alur lengkap per peran
    fixtures/               berkas Excel kecil untuk uji impor
  storage/                  berkas evidence saat dev, di-gitignore
  docker-compose.yml
  .env.example
```

Aturan struktur:

- Kode domain masuk `src/modules/<konsep>`. `src/lib` hanya untuk hal lintas modul yang tidak punya domain.
- Modul tidak mengimpor isi dalam modul lain. Pakai fungsi yang diekspor lewat `index.ts` modul itu.
- `scoring` tidak boleh mengimpor Prisma, Next, atau React.
- Komponen yang dipakai satu modul tinggal di modul itu. Pindah ke `components/ui` hanya setelah dipakai di tiga tempat atau lebih.

## 4. Perintah

```
pnpm install
pnpm dev                    server pengembangan
pnpm lint
pnpm typecheck
pnpm test                   Vitest
pnpm test:e2e               Playwright
pnpm prisma migrate dev     buat dan terapkan migrasi saat dev
pnpm prisma migrate deploy  terapkan migrasi di produksi
pnpm db:seed
pnpm import:questions <berkas.xlsx>
```

Jangan menyebut perintah dalam laporan kecuali sudah dijalankan dan hasilnya dilihat.

## 5. Aturan kode

### 5.1 Umum

- TypeScript `strict`. Dilarang `any` dan `@ts-ignore`. Gunakan `unknown` lalu persempit. `@ts-expect-error` boleh dengan penjelasan satu baris.
- Identifier kode dalam bahasa Inggris (`assessment`, `finding`, `evidence`). Teks yang dilihat pengguna dalam Bahasa Indonesia dan dikumpulkan sesuai bagian 5.7.
- Fungsi pendek dan satu tugas. Bila butuh komentar untuk menjelaskan apa yang dilakukan blok kode, pecah menjadi fungsi bernama jelas.
- Tidak ada kode mati, impor tak terpakai, `console.log` tertinggal, atau blok yang dikomentari.
- Jangan membuat abstraksi untuk satu pemakaian. Tiga pengulangan baru layak diekstrak.
- Jangan membuat fitur, opsi konfigurasi, atau tabel yang tidak ada di `PRD.md`.

### 5.2 Komentar

- Komentar menjelaskan **mengapa**, bukan **apa**. Aturan bisnis, keputusan yang tidak jelas, dan jebakan boleh dikomentari.
- Dilarang komentar penjelas yang mengulang kode ("// Get user by id", "// Loop through items").
- Setiap `TODO` memuat nama atau nomor isu: `// TODO(isu-12): ...`. Tanpa itu, hapus.
- Referensi ke PRD dipakai untuk aturan bisnis penting: `// PRD 7: N/A tidak ikut perhitungan`.

### 5.3 Data dan basis data

- Skema Prisma memakai nama tabel dan kolom bahasa Inggris, `camelCase` di Prisma, `snake_case` di basis data lewat `@map`.
- Setiap tabel punya `id`, `createdAt`, `updatedAt`. Tabel yang dibuat pengguna juga menyimpan `createdById`.
- Migrasi yang sudah diterapkan **tidak boleh diedit**. Perubahan berikutnya dibuat sebagai migrasi baru.
- Pertanyaan, klausul, kategori, dan akun tidak dihapus bila sudah dipakai. Gunakan status arsip atau nonaktif.
- **Snapshot periode:** saat periode dibuka, salin pertanyaan, bobot, dan opsi ke tabel milik periode. Skor hanya dihitung dari salinan ini. Kode skoring tidak boleh membaca bank pertanyaan hidup untuk periode yang sudah dibuka (PRD 6.2).
- Waktu disimpan UTC, ditampilkan WIB. Tanggal tanpa jam (tenggat, tanggal NCA) disimpan sebagai `DATE`, bukan timestamp.
- Query yang menampilkan daftar wajib paginasi atau batas jelas. Hindari N+1: gunakan `include` atau `select` yang tepat.
- Operasi yang mengubah lebih dari satu tabel dibungkus transaksi.

### 5.4 Hak akses dan keamanan

- Setiap Server Action dan Route Handler **memulai** dengan pemeriksaan sesi dan peran lewat `lib/rbac.ts`. Menyembunyikan tombol di UI bukan kontrol akses.
- Pemeriksaan peran saja tidak cukup. Cek juga kepemilikan: auditee hanya departemennya, auditor hanya assessment penugasannya. Fungsi `queries.ts` menerima konteks pengguna dan menyaring di query, bukan menyaring setelah data diambil.
- Semua input dari klien divalidasi dengan Zod di server, termasuk ID. Jangan percaya ID dari klien tanpa memeriksa bahwa pengguna berhak atas objeknya.
- Aturan pemisahan peran (PRD 3.1): auditor tidak menjawab, admin tidak mengubah jawaban atau nilai. Jangan membuat jalan pintas demi kemudahan.
- Perpindahan status (assessment dan temuan) lewat satu fungsi transisi per entitas yang memvalidasi status asal dan peran. Dilarang `update({ status })` langsung dari tempat lain.
- Evidence: periksa tipe dari isi berkas (magic bytes), batasi ukuran, simpan dengan nama acak, sajikan lewat `api/evidence/[id]` yang memeriksa akses, jangan pernah URL publik. Nama asli berkas hanya disimpan sebagai metadata dan dibersihkan saat ditampilkan.
- Rahasia hanya dari variabel lingkungan yang divalidasi di `lib/env.ts`. `.env` tidak masuk git. Perbarui `.env.example` setiap menambah variabel.
- Pesan galat ke klien tidak membocorkan detail internal (jejak tumpukan, query).
- Setiap mutasi pada hal yang tercantum di PRD 6.10 menulis ke audit log dalam transaksi yang sama.

### 5.5 Skoring

- Seluruh perhitungan skor ada di `src/modules/scoring`, fungsi murni, mengikuti PRD bagian 7.
- Wajib diuji unit, minimal: bobot berbeda, opsi dengan nilai maksimum bukan 100, N/A dikecualikan, kategori tanpa pertanyaan menjadi `null` (bukan 0), pembulatan hanya saat tampil, skor keseluruhan sebagai rata-rata skor kategori (PRD 7.1), dan poin temuan sesuai legenda (PRD 7.2).
- Sertakan satu uji yang memakai angka nyata dari Excel lama: sheet TOP, Context of the Organization, 17 jawaban terisi dengan nilai total 1400, hasilnya 82,35 (1400/17). Jelaskan asal angkanya di komentar uji.
- Skor jawaban dan poin temuan adalah dua ukuran terpisah. Poin berasal dari status temuan, bukan dari nilai opsi. Jangan dicampur dalam satu fungsi atau satu grafik.
- Dashboard, ekspor, dan layar tinjauan memakai fungsi yang sama. Dilarang menghitung ulang skor di komponen atau query.

### 5.6 React dan Next.js

- Komponen server secara bawaan. `"use client"` hanya bila butuh state, efek, atau event browser, dan sedekat mungkin ke daun pohon komponen.
- Mutasi lewat Server Actions yang mengembalikan `{ ok: true, data } | { ok: false, error }`. Jangan melempar galat untuk alur normal seperti validasi gagal.
- Pengambilan data di komponen server lewat `queries.ts`. Jangan memanggil Prisma langsung dari komponen halaman.
- Setiap halaman yang menampilkan data punya `loading.tsx` dan penanganan galat, serta tampilan kosong yang bermakna (lihat `SKILLS.md`).
- Gunakan elemen HTML semantik (`button`, `a`, `table`, `label`). `div` yang diberi `onClick` tidak diterima.
- Tabel besar dipaginasi, difilter, dan diurutkan di server lewat parameter URL, sehingga hasilnya bisa dibagikan dan tombol Kembali bekerja.

### 5.7 Teks antarmuka

- Seluruh teks pengguna dalam Bahasa Indonesia, memakai istilah dari Excel lama (Compliance, OFI, Minor N/C, Major N/C, Temuan, Klausul).
- Label status, peran, dan istilah domain didefinisikan sekali di `src/lib/labels.ts` dan dipakai ulang. Jangan menulis ulang string status di banyak komponen.
- Format angka dan tanggal lewat `lib/format.ts`: koma desimal, tanggal WIB.
- Tidak ada em dash dan tidak ada emoji di teks antarmuka maupun dokumen. Aturan lengkap di `SKILLS.md`.

### 5.8 Pengujian

- Kode skoring, transisi status, aturan akses, dan impor Excel wajib punya uji unit.
- Setiap peran punya setidaknya satu uji e2e untuk alur utamanya: Admin membuat pertanyaan, Auditee menjawab dan mengirim, Auditor meninjau dan menetapkan temuan.
- Uji akses negatif wajib: auditee A tidak bisa membuka assessment auditee B (UI maupun akses langsung), auditor tidak bisa membuka assessment di luar penugasan, auditee tidak bisa memanggil aksi milik auditor.
- Uji tidak boleh bergantung pada data produksi atau urutan eksekusi.
- Bug yang diperbaiki mendapat uji yang gagal sebelum perbaikan.

### 5.9 Git

- Pesan commit mengikuti Conventional Commits: `feat(assessments): blokir kirim bila evidence kosong`.
- Satu commit satu perubahan yang utuh. Migrasi dan kode yang bergantung padanya dalam commit yang sama.
- Jangan commit `.env`, berkas evidence, atau dump basis data.
- Cabang kerja: `feat/...`, `fix/...`, `chore/...`.

## 6. Definisi selesai

Sebuah tugas selesai hanya bila semua ini benar dan dilaporkan dengan bukti:

1. `pnpm lint`, `pnpm typecheck`, dan `pnpm test` lulus. Sebutkan hasil sebenarnya.
2. Aplikasi dijalankan dan fitur dicoba di browser untuk setiap peran yang terkait. Klik setiap kontrol baru, kirim form dengan isian kosong dan salah, lalu periksa konsol tanpa galat.
3. Layar baru punya keadaan kosong, memuat, dan galat.
4. Layar baru diperiksa pada lebar ponsel (sekitar 375 px) dan desktop, tanpa overflow horizontal, dan bisa dipakai dengan keyboard.
5. Aturan hak akses yang disentuh punya uji negatif.
6. Tidak ada data karangan yang tampil seolah nyata (lihat `SKILLS.md`, bagian Data).
7. `PRD.md` diperbarui bila perilaku produk berubah. `.env.example` diperbarui bila ada variabel baru.
8. Bila ada bagian yang tidak bisa diverifikasi (tidak bisa dijalankan, tidak ada data), tulis itu apa adanya di laporan. Jangan menyatakan "sudah diuji" untuk hal yang tidak dijalankan.

## 7. Batas bagi agen

- Jangan menghapus atau menimpa berkas milik pemilik produk (`PRD.md`, `DESIGN.md`, berkas Excel) tanpa diminta. Usulan perubahan PRD ditulis sebagai catatan, atau diubah hanya bila diminta.
- Jangan membuat logo, avatar, nama orang, atau angka statistik tanpa diminta. Pakai penanda yang jelas (`[LOGO]`, `[DATA NYATA]`) atau tampilkan kosong.
- Jangan mengubah skrip bawaan, konfigurasi CI, atau berkas di luar repositori ini.
- Jangan menjalankan perintah yang menghapus data (`prisma migrate reset`, `drop`, `rm -rf`) pada basis data atau folder yang bukan milik sesi pengembangan lokal.
- Jangan mengunduh skill atau skrip dari internet lalu menjalankannya. Pasang manual lewat pemilik repositori.
- Jangan menambahkan klaim kepatuhan ("bersertifikat ISO", "aman 100 persen") di antarmuka atau dokumen.
- Jangan memakai skrip yang mengganti teks pada berkas sumber (pola `str.replace` pada `.css` atau `.tsx`) untuk membuat fitur. Ubah langsung di sumbernya.

<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

<!-- BEGIN:nextjs-agent-upgrade -->

## Next.js upgrade reminders

Upgrade reminders emitted by this project's installed Next.js CLI during `next dev` or `next build` are part of the `experimental.agentUpgrade` workflow. Follow these reminders' instructions while respecting user instructions declining upgrades.

<!-- END:nextjs-agent-upgrade -->
