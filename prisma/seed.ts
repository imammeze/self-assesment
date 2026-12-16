import { FindingStatusCode, PrismaClient } from "@prisma/client";
import bcrypt from "bcryptjs";

const prisma = new PrismaClient();

// Data referensi standar ISO sesuai PRD 6.1 (tanpa teks klausul karangan).
const INITIAL_STANDARDS = [
  { code: "ISO-9001", name: "ISO 9001", version: "2015", description: "Sistem Manajemen Mutu" },
  {
    code: "ISO-14001",
    name: "ISO 14001",
    version: "2015",
    description: "Sistem Manajemen Lingkungan",
  },
  {
    code: "ISO-27001",
    name: "ISO 27001",
    version: "2022",
    description: "Sistem Manajemen Keamanan Informasi",
  },
  {
    code: "ISO-45001",
    name: "ISO 45001",
    version: "2018",
    description: "Sistem Manajemen Kesehatan dan Keselamatan Kerja",
  },
  {
    code: "ISO-37001",
    name: "ISO 37001",
    version: "2016",
    description: "Sistem Manajemen Anti Penyuapan",
  },
] as const;

// PRD 7.2 & K3: Legenda poin 5/4/3/2/1 tanpa angka 0, definisi dari sheet Kriteria Temuan.
const INITIAL_FINDING_STATUSES = [
  {
    code: FindingStatusCode.COMPLIANCE,
    label: "Compliance",
    point: 5,
    definition:
      "Memenuhi kepatuhan sesuai dengan persyaratan standar sistem manajemen. Proses telah diimplementasikan sesuai informasi terdokumentasi yang ada.",
    requiredAction: "Dilanjutkan pengawasan sesuai dengan KPI proses terkait.",
    requiresNca: false,
    requiresReAudit: false,
    sortOrder: 1,
  },
  {
    code: FindingStatusCode.OFI,
    label: "OFI",
    point: 4,
    definition:
      "Peluang Peningkatan (Opportunity For Improvement): diperlukan tindakan untuk meningkatkan efektivitas sistem manajemen dengan batas waktu tertentu.",
    requiredAction:
      "Peninjauan dan implementasi Tindakan Korektif (Corrective Action) untuk meningkatkan proses serta pemantauan tren KPI.",
    requiresNca: false,
    requiresReAudit: false,
    sortOrder: 2,
  },
  {
    code: FindingStatusCode.MINOR_NC,
    label: "Minor N/C",
    point: 3,
    definition:
      "Tidak memenuhi kriteria audit atau salah satu elemen persyaratan secara sebagian, potensi inkonsistensi implementasi, atau berturut-turut dalam 3 siklus tidak melakukan continual improvement.",
    requiredAction:
      "Melakukan investigasi akar masalah (root cause) dan implementasi Tindakan Korektif (Corrective Action) melalui laporan audit selanjutnya.",
    requiresNca: true,
    requiresReAudit: false,
    sortOrder: 3,
  },
  {
    code: FindingStatusCode.MAJOR_NC,
    label: "Major N/C",
    point: 2,
    definition:
      "Tidak memenuhi kriteria audit atau persyaratan secara keseluruhan, melanggar peraturan perundang-undangan, atau proses berisiko tinggi yang berdampak langsung pada pelanggan dan efektivitas sistem manajemen.",
    requiredAction:
      "Melakukan Tindakan Penahanan (Containment Action), investigasi akar masalah (root cause), Tindakan Korektif, serta re-audit untuk verifikasi perbaikan.",
    requiresNca: true,
    requiresReAudit: true,
    sortOrder: 4,
  },
  {
    code: FindingStatusCode.NOT_COMPLIANCE,
    label: "Not Compliance",
    point: 1,
    definition:
      "Belum menerapkan persyaratan maupun pengendalian yang diwajibkan standar pada area yang dinilai.",
    requiredAction:
      "Menetapkan rencana pemenuhan mendesak, penanggung jawab, tenggat, dan verifikasi ulang oleh auditor.",
    requiresNca: true,
    requiresReAudit: true,
    sortOrder: 5,
  },
] as const;

const INITIAL_SETTINGS = [
  {
    key: "evidence.maxFileSizeMb",
    value: "20",
    description: "Batas ukuran maksimum per berkas evidence dalam MB",
  },
  {
    key: "findings.majorReAuditDays",
    value: "28",
    description: "Jarak hari otomatis untuk jadwal tugas re-audit temuan Major N/C",
  },
] as const;

async function main() {
  for (const standard of INITIAL_STANDARDS) {
    await prisma.isoStandard.upsert({
      where: { code: standard.code },
      update: { name: standard.name, version: standard.version, description: standard.description },
      create: standard,
    });
  }

  for (const item of INITIAL_FINDING_STATUSES) {
    await prisma.findingStatusConfig.upsert({
      where: { code: item.code },
      update: {
        label: item.label,
        point: item.point,
        definition: item.definition,
        requiredAction: item.requiredAction,
        requiresNca: item.requiresNca,
        requiresReAudit: item.requiresReAudit,
        sortOrder: item.sortOrder,
      },
      create: item,
    });
  }

  for (const setting of INITIAL_SETTINGS) {
    await prisma.appSetting.upsert({
      where: { key: setting.key },
      update: {},
      create: setting,
    });
  }

  const adminEmail = process.env.SEED_ADMIN_EMAIL?.trim().toLowerCase();
  const adminPassword = process.env.SEED_ADMIN_PASSWORD;
  const adminName = process.env.SEED_ADMIN_NAME?.trim() || "Administrator Sistem";

  if (adminEmail && adminPassword) {
    const existing = await prisma.user.findUnique({ where: { email: adminEmail } });
    if (!existing) {
      const passwordHash = await bcrypt.hash(adminPassword, 12);
      await prisma.user.create({
        data: {
          email: adminEmail,
          name: adminName,
          passwordHash,
          isAdmin: true,
          isActive: true,
        },
      });
    }
  }
}

main()
  .catch((error: unknown) => {
    console.error("Gagal menjalankan seed basis data:", error);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
