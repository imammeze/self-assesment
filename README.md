# Self Assesment

Aplikasi web internal untuk self assessment audit internal ISO (ISO 27001, 14001, 45001, 9001, 37001) guna persiapan sebelum audit eksternal.

Dokumentasi rujukan di repositori ini:

- `PRD.md`: kebutuhan produk, aturan skoring, dan keputusan pemilik produk.
- `AGENTS.md`: tumpukan teknologi, struktur folder, dan aturan pengkodean.
- `DESIGN.md`: arah visual tema terang navy (`#033C8B`), logo `public/icon.png`, dan susunan layar per peran.
- `SKILLS.md`: standar kualitas antarmuka, teks, kode, dan data.
- `docs/excel-mapping.md`: pemetaan kolom Excel lama (`MASTER QUESTION`) ke basis data.

## Menjalankan Secara Lokal

Prasyarat: Node.js 22 LTS, `pnpm`, dan PostgreSQL.

1. Salin berkas lingkungan contoh lalu sesuaikan koneksi basis data dan rahasia sesi:

   ```bash
   cp .env.example .env
   ```

2. Pasang dependensi dan bangkitkan klien Prisma:

   ```bash
   pnpm install
   pnpm prisma:generate
   ```

3. Terapkan migrasi dan isi data referensi awal (5 standar ISO, legenda temuan 5/4/3/2/1, pengaturan sistem, dan akun Admin awal):

   ```bash
   pnpm exec prisma migrate dev
   pnpm db:seed
   ```

4. Jalankan server pengembangan:

   ```bash
   pnpm dev
   ```

5. Buka `http://localhost:3000` dan masuk memakai `SEED_ADMIN_EMAIL` dan `SEED_ADMIN_PASSWORD` dari `.env`, lalu segera ubah kata sandi pada menu akun.

## Impor Bank Pertanyaan dari Excel

Untuk pratinjau tanpa menulis ke basis data:

```bash
pnpm import:questions path/ke/Master_Checklist.xlsx ISO-37001
```

Tambahkan `--commit` untuk menulis baris valid ke basis data (atau gunakan menu **Bank Pertanyaan -> Impor Excel** di antarmuka Admin).

## Menjalankan dengan Docker Compose

```bash
docker compose up -d --build
```

Setelah kontainer berjalan, terapkan migrasi dan seed pada kontainer aplikasi:

```bash
docker compose exec app pnpm exec prisma migrate deploy
docker compose exec app pnpm db:seed
```

## Perintah Verifikasi

```bash
pnpm lint
pnpm typecheck
pnpm test
pnpm build
pnpm test:e2e
```
