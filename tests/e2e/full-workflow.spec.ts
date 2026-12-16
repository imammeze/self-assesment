import path from "node:path";
import { expect, test } from "@playwright/test";

const SCREENSHOT_DIR = process.env.E2E_SCREENSHOT_DIR;
async function maybeSnap(
  page: import("@playwright/test").Page,
  filename: string
) {
  if (SCREENSHOT_DIR) {
    await page.screenshot({
      path: path.join(SCREENSHOT_DIR, filename),
      fullPage: true,
      caret: "initial",
    });
  }
}

const ADMIN_EMAIL = process.env.SEED_ADMIN_EMAIL ?? "admin@organisasi.local";
const ADMIN_PASSWORD = process.env.SEED_ADMIN_PASSWORD ?? "GantiPasswordAdmin123!";

async function login(
  page: import("@playwright/test").Page,
  email: string,
  password: string
) {
  await page.goto("/login");
  await page.getByLabel("Email organisasi").fill(email);
  await page.getByLabel("Kata sandi").fill(password);
  await page.getByRole("button", { name: "Masuk" }).click();
}

async function logout(page: import("@playwright/test").Page) {
  await page.getByRole("button", { name: /^Menu akun / }).click();
  await page.getByRole("menuitem", { name: "Keluar" }).click();
  await page.waitForURL(/\/login/);
}

test.describe("Alur lengkap Self Assesment (Admin, Auditee, Auditor) & RBAC negatif", () => {
  test("validasi login kosong/salah dan proteksi rute privat + API tanpa sesi", async ({
    page,
    request,
  }) => {
    const consoleErrors: string[] = [];
    page.on("console", (msg) => {
      if (msg.type() === "error") {
        const loc = msg.location().url;
        consoleErrors.push(loc ? `${msg.text()} (${loc})` : msg.text());
      }
    });
    page.on("pageerror", (err) => consoleErrors.push(err.message));

    await page.goto("/login");
    await expect(
      page.getByRole("heading", { name: "Self Assesment" })
    ).toBeVisible();
    await maybeSnap(page, "verify-login.png");

    // Form kosong
    await page.getByRole("button", { name: "Masuk" }).click();
    await expect(page.locator('main [role="alert"]').first()).toBeVisible();

    // Kredensial salah (pakai email unik per run agar tidak terkena rate limit dari run sebelumnya)
    await page
      .getByLabel("Email organisasi")
      .fill(`tidak-ada-${Date.now()}@organisasi.local`);
    await page.getByLabel("Kata sandi").fill("SalahTotal123!");
    await page.getByRole("button", { name: "Masuk" }).click();
    await expect(page.locator('main [role="alert"]').first()).toContainText(
      "tidak cocok"
    );

    // Akses tanpa sesi dialihkan ke /login
    await page.goto("/dashboard");
    await expect(page).toHaveURL(/\/login/);

    await page.goto("/admin/questions");
    await expect(page).toHaveURL(/\/login/);

    // Endpoint privat menolak tanpa sesi
    const evidenceResp = await request.get("/api/evidence/nonexistent-id");
    expect(evidenceResp.status()).toBe(401);

    const matrixResp = await request.get("/api/reports/matrix");
    expect(matrixResp.status()).toBe(403);

    expect(consoleErrors).toEqual([]);
  });

  test("alur end-to-end Admin -> Auditee -> Auditor -> Temuan -> Dashboard & RBAC negatif + 375px", async ({
    page,
  }) => {
    const suffix = String(Date.now()).slice(-4);
    const dirCode = `DU${suffix}`;
    const divCode = `DV${suffix}`;
    const deptTopCode = `TP${suffix}`;
    const deptHcmCode = `HC${suffix}`;
    const periodName = `Uji E2E ${suffix}`;
    const auditeeEmail = `auditee.${suffix}@organisasi.local`;
    const auditeeOtherEmail = `auditee.b.${suffix}@organisasi.local`;
    const auditorEmail = `auditor.${suffix}@organisasi.local`;
    const testPass = "UjiRahasia123!";

    const consoleErrors: string[] = [];
    page.on("console", (msg) => {
      if (msg.type() === "error") {
        const loc = msg.location().url;
        consoleErrors.push(loc ? `${msg.text()} (${loc})` : msg.text());
      }
    });
    page.on("pageerror", (err) => consoleErrors.push(err.message));

    // 1. ADMIN SETUP
    await login(page, ADMIN_EMAIL, ADMIN_PASSWORD);
    await page.waitForURL(/\/(dashboard|account\/password)/);

    // Organisasi: Direktorat -> Divisi -> 2 Departemen (via Dialog tabel terpadu)
    await page.goto("/admin/organization");

    await page.getByRole("button", { name: "Tambah unit" }).click();
    const orgDialog = page.getByRole("dialog");
    await orgDialog.locator("#unit-type").selectOption("DIRECTORATE");
    await orgDialog.locator("#unit-code").fill(dirCode);
    await orgDialog.locator("#unit-name").fill(`Direktorat Uji ${suffix}`);
    await orgDialog.getByRole("button", { name: "Simpan unit" }).click();
    await expect(page.getByRole("status")).toContainText(dirCode);

    await page.getByRole("button", { name: "Tambah unit" }).click();
    await orgDialog.locator("#unit-type").selectOption("DIVISION");
    await orgDialog
      .locator("#unit-parent-dir")
      .selectOption({ label: `${dirCode} - Direktorat Uji ${suffix}` });
    await orgDialog.locator("#unit-code").fill(divCode);
    await orgDialog.locator("#unit-name").fill(`Divisi Uji ${suffix}`);
    await orgDialog.getByRole("button", { name: "Simpan unit" }).click();
    await expect(page.getByRole("status")).toContainText(divCode);

    await page.getByRole("button", { name: "Tambah unit" }).click();
    await orgDialog.locator("#unit-type").selectOption("DEPARTMENT");
    await orgDialog
      .locator("#unit-parent-div")
      .selectOption({ label: `${dirCode} / ${divCode} - Divisi Uji ${suffix}` });
    await orgDialog.locator("#unit-code").fill(deptTopCode);
    await orgDialog.locator("#unit-name").fill(`Departemen Top ${suffix}`);
    await orgDialog.getByRole("button", { name: "Simpan unit" }).click();
    await expect(page.getByRole("status")).toContainText(deptTopCode);

    await page.getByRole("button", { name: "Tambah unit" }).click();
    await orgDialog.locator("#unit-type").selectOption("DEPARTMENT");
    await orgDialog
      .locator("#unit-parent-div")
      .selectOption({ label: `${dirCode} / ${divCode} - Divisi Uji ${suffix}` });
    await orgDialog.locator("#unit-code").fill(deptHcmCode);
    await orgDialog.locator("#unit-name").fill(`Departemen HCM ${suffix}`);
    await orgDialog.getByRole("button", { name: "Simpan unit" }).click();
    await expect(page.getByRole("status")).toContainText(deptHcmCode);

    // Standar & Klausul (ISO-37001)
    await page.goto("/admin/standards");
    await page.getByRole("button", { name: /ISO-37001/i }).click();
    const catCode = `C${suffix}`;
    const clauseCode = `4.${suffix}`;

    await page.locator("#cat-code").fill(catCode);
    await page.locator("#cat-name").fill(`Konteks Uji ${suffix}`);
    await page.getByRole("button", { name: "Simpan kategori" }).click();
    await expect(page.getByRole("status")).toContainText(catCode);

    await page.locator("#clause-cat").selectOption({ label: `${catCode} - Konteks Uji ${suffix}` });
    await page.locator("#clause-code").fill(clauseCode);
    await page.locator("#clause-title").fill(`Memahami konteks ${suffix}`);
    await page.getByRole("button", { name: "Simpan klausul" }).click();
    await expect(page.getByRole("status")).toContainText(clauseCode);

    // Bank Pertanyaan: buat 1 pertanyaan target semua departemen
    await page.goto("/admin/questions");
    await page.getByRole("button", { name: "Tambah pertanyaan" }).click();
    const qDialog = page.getByRole("dialog");
    await qDialog.locator("#q-std").selectOption({ label: "ISO-37001 - ISO 37001" });
    await qDialog.locator("#q-cat").selectOption({ label: `${catCode} - Konteks Uji ${suffix}` });
    await qDialog.locator("#q-clause").selectOption({ label: `${clauseCode} - Memahami konteks ${suffix}` });
    await qDialog
      .locator("#q-text")
      .fill(`Apakah identifikasi isu anti penyuapan sudah terdokumentasi (${suffix})?`);
    await qDialog.getByRole("button", { name: "Simpan pertanyaan" }).click();
    await expect(page.getByRole("status")).toContainText("berhasil ditambahkan");

    // Akun: Auditee A (TOP), Auditee B (HCM), dan Auditor (Kompetensi ISO-37001 + Auditee HCM -> peran ganda)
    await page.goto("/admin/users");

    await page.getByRole("button", { name: "Tambah akun" }).click();
    let uDialog = page.getByRole("dialog");
    await uDialog.locator("#u-name").fill(`Auditee A ${suffix}`);
    await uDialog.locator("#u-email").fill(auditeeEmail);
    await uDialog.locator("#u-pass").fill(testPass);
    await uDialog.getByLabel(new RegExp(deptTopCode)).check();
    await uDialog.getByRole("button", { name: "Buat akun" }).click();
    await expect(page.getByRole("status")).toContainText(auditeeEmail);

    await page.getByRole("button", { name: "Tambah akun" }).click();
    uDialog = page.getByRole("dialog");
    await uDialog.locator("#u-name").fill(`Auditee B ${suffix}`);
    await uDialog.locator("#u-email").fill(auditeeOtherEmail);
    await uDialog.locator("#u-pass").fill(testPass);
    await uDialog.getByLabel(new RegExp(deptHcmCode)).check();
    await uDialog.getByRole("button", { name: "Buat akun" }).click();
    await expect(page.getByRole("status")).toContainText(auditeeOtherEmail);

    await page.getByRole("button", { name: "Tambah akun" }).click();
    uDialog = page.getByRole("dialog");
    await uDialog.locator("#u-name").fill(`Auditor Uji ${suffix}`);
    await uDialog.locator("#u-email").fill(auditorEmail);
    await uDialog.locator("#u-pass").fill(testPass);
    await uDialog.getByLabel(new RegExp(deptHcmCode)).check();
    await uDialog.getByLabel(/ISO-37001/).check();
    await uDialog.getByRole("button", { name: "Buat akun" }).click();
    await expect(page.getByRole("status")).toContainText(auditorEmail);

    // Periode: buat, buka & snapshot, tugaskan Auditor ke TOP (dan cek anti self-audit pada HCM)
    await page.goto("/admin/periods");
    await page.getByRole("button", { name: "Buat periode baru" }).click();
    const pDialog = page.getByRole("dialog");
    await pDialog.locator("#p-name").fill(periodName);
    await pDialog.locator("#p-year").fill("2026");
    await pDialog.locator("#p-start").fill("2026-01-01");
    await pDialog.locator("#p-end").fill("2026-12-31");
    // Uncheck non-37001 if checked, ensure ISO-37001 checked
    const checkboxes = pDialog.locator('input[type="checkbox"]');
    const cbCount = await checkboxes.count();
    for (let i = 0; i < cbCount; i += 1) {
      const cb = checkboxes.nth(i);
      const labelText = await cb.locator("..").innerText();
      if (labelText.includes("ISO-37001")) {
        await cb.check();
      } else {
        await cb.uncheck();
      }
    }
    await pDialog.getByRole("button", { name: "Simpan periode" }).click();
    await expect(page.getByRole("status")).toContainText(periodName);

    const periodSection = page.locator("section", { hasText: periodName });
    await periodSection
      .getByRole("button", { name: "Buka & Snapshot Pertanyaan" })
      .click();
    await expect(page.getByRole("status")).toContainText("dibuka");

    // Tugaskan Auditor ke departemen TOP
    const topRow = periodSection.locator("tr", { hasText: deptTopCode });
    await topRow.getByRole("button", { name: "Atur auditor & jadwal" }).click();
    let assignDialog = page.getByRole("dialog");
    await assignDialog
      .locator("#asg-aud1")
      .selectOption({ label: `Auditor Uji ${suffix} (${auditorEmail})` });
    await assignDialog.locator("#asg-date").fill("2026-06-15");
    await assignDialog.getByRole("button", { name: "Simpan penugasan" }).click();
    await expect(page.getByRole("status")).toContainText(deptTopCode);

    // Uji K9: pada HCM, Auditor Uji (yang terdaftar sebagai Auditee HCM) TIDAK boleh muncul di dropdown auditor
    const hcmRow = periodSection.locator("tr", { hasText: deptHcmCode });
    await hcmRow.getByRole("button", { name: "Atur auditor & jadwal" }).click();
    assignDialog = page.getByRole("dialog");
    const audOptionsText = await assignDialog.locator("#asg-aud1").innerText();
    expect(audOptionsText).not.toContain(auditorEmail);
    await assignDialog.getByRole("button", { name: "Batal" }).click();

    // Simpan URL assessment TOP untuk uji RBAC negatif nanti
    const topAssessmentHref = await topRow
      .getByRole("link", { name: "Buka lembar" })
      .getAttribute("href");
    expect(topAssessmentHref).toBeTruthy();

    await logout(page);

    // 2. AUDITEE A (TOP): isi jawaban, cek nilai disembunyikan (K8), blokir kirim tanpa evidence, kirim
    await login(page, auditeeEmail, testPass);
    await page.waitForURL(/\/(dashboard|account\/password)/);
    await page.goto("/dashboard");
    await expect(
      page.getByRole("heading", { name: "Lembar Kerja Self Assessment" })
    ).toBeVisible();

    await page.goto(topAssessmentHref!);
    // Pastikan nilai angka opsi tidak muncul sebagai skor ke auditee
    const bodyText = await page.locator("main").innerText();
    expect(bodyText).not.toContain("Nilai self:");
    await maybeSnap(page, "verify-auditee-workpaper.png");

    // Blokir kirim sebelum jawaban & evidence lengkap
    await page.getByRole("button", { name: "Kirim ke auditor" }).first().click();
    await expect(page.locator('main [role="alert"]').first()).toContainText(
      "Pengiriman diblokir"
    );

    // Jawab seluruh pertanyaan yang ada di lembar ini dan tambah tautan evidence
    const articles = page.locator("article");
    const artCount = await articles.count();
    expect(artCount).toBeGreaterThan(0);

    for (let i = 0; i < artCount; i += 1) {
      const art = articles.nth(i);
      await art.locator('input[name^="opt-"]').nth(2).check();
      await art.locator('input[name^="self-find-"]').first().check();
      await art.getByRole("button", { name: "Tambah tautan" }).click();
      await art
        .locator('input[type="url"]')
        .fill(`https://intranet.local/evidence-${suffix}-${i}`);
      await art
        .getByPlaceholder("Keterangan dokumen di tautan (wajib)")
        .fill(`Bukti penerapan klausul uji ${i + 1}`);
      await art.getByRole("button", { name: "Simpan tautan" }).click();
      await expect(art).toContainText(`Bukti penerapan klausul uji ${i + 1}`);
    }

    await page.getByRole("button", { name: "Kirim ke auditor" }).first().click();
    await expect(page.getByRole("status")).toContainText("berhasil dikirim");

    // RBAC Negatif: Auditee tidak boleh buka /admin/users
    await page.goto("/admin/users");
    await expect(page).toHaveURL(/\/dashboard/);

    await logout(page);

    // 3. RBAC NEGATIF: Auditee B (HCM) mencoba buka langsung URL assessment TOP -> diblokir!
    await login(page, auditeeOtherEmail, testPass);
    await page.waitForURL(/\/(dashboard|account\/password)/);
    await page.goto(topAssessmentHref!);
    await expect(page.locator('main [role="alert"]').first()).toContainText(
      "di luar lingkup akses"
    );
    await logout(page);

    // 4. AUDITOR: tinjau TOP, lihat nilai self, tetapkan temuan Minor N/C (3), selesaikan tinjauan
    await login(page, auditorEmail, testPass);
    await page.waitForURL(/\/(dashboard|account\/password)/);
    await page.goto("/review");
    await expect(page.locator("table")).toContainText(deptTopCode);
    await page.goto(topAssessmentHref!);

    const revArticles = page.locator("article");
    const revCount = await revArticles.count();
    expect(revCount).toBeGreaterThan(0);
    await expect(revArticles.first()).toContainText("Nilai self:");
    await maybeSnap(page, "verify-auditor-review.png");

    for (let i = 0; i < revCount; i += 1) {
      const art = revArticles.nth(i);
      const findingSelect = art.locator("select").last();
      if (i === 0) {
        await findingSelect.selectOption("MINOR_NC");
        await art
          .getByLabel(/Deskripsi temuan/)
          .fill(`Temuan uji E2E ${suffix} perlu penyelarasan dokumentasi`);
        await art.getByLabel(/Tanggal NCA/).fill("2026-06-15");
        await art.getByLabel(/Tenggat perbaikan/).fill("2026-06-30");
      } else {
        await findingSelect.selectOption("COMPLIANCE");
      }
      await art.getByRole("button", { name: "Simpan keputusan butir" }).click();
      await expect(art).toContainText("Tinjauan tersimpan");
    }

    await page.getByRole("button", { name: "Selesaikan tinjauan" }).click();
    await expect(page.getByRole("status")).toContainText("Tinjauan selesai");

    // Cek temuan muncul di /findings
    await page.goto("/findings");
    await expect(page.locator("table")).toContainText("Minor N/C");
    await logout(page);

    // 5. ADMIN DASHBOARD HEAT MAP, AUDIT LOG, & MOBILE 375px OVERFLOW CHECK
    await login(page, ADMIN_EMAIL, ADMIN_PASSWORD);
    await page.waitForURL(/\/(dashboard|account\/password)/);
    await page.goto("/dashboard");
    await expect(
      page.getByRole("heading", { name: /Dashboard Kepatuhan ISO/i })
    ).toBeVisible();
    await expect(page.locator("main")).toContainText(deptTopCode);
    await expect(page.locator("main")).toContainText("5 Sel Skor Terendah");
    await maybeSnap(page, "verify-admin-dashboard-heatmap.png");

    await page.goto("/admin/audit-log");
    await expect(page.locator("table")).toContainText("ASSESSMENT_COMPLETED");

    // Mobile 375px check tanpa overflow horizontal
    await page.setViewportSize({ width: 375, height: 812 });
    for (const route of ["/dashboard", "/findings", "/admin/periods"]) {
      await page.goto(route);
      if (route === "/dashboard") {
        await maybeSnap(page, "verify-mobile-375.png");
      }
      const hasOverflow = await page.evaluate(
        () =>
          document.documentElement.scrollWidth >
          document.documentElement.clientWidth + 1
      );
      expect(hasOverflow, `Horizontal overflow terdeteksi di ${route}`).toBe(
        false
      );
    }

    expect(consoleErrors).toEqual([]);
  });
});
