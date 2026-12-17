"use client";

import Image from "next/image";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useRef, useState, useTransition, type ReactNode } from "react";
import { APP_NAME, ROLE_LABELS, type ActiveRoleKey } from "@/lib/labels";
import { logoutAction, switchActiveRoleAction } from "@/modules/auth";
import { Button } from "@/components/ui/Button";
import { Dialog } from "@/components/ui/Dialog";
import { ScrollToTopButton } from "@/components/ui/ScrollToTopButton";
import { ChevronDownIcon, CloseIcon, MenuIcon } from "@/components/ui/icons";

export interface AppShellUser {
  id: string;
  name: string;
  email: string;
  availableRoles: ActiveRoleKey[];
  activeRole: ActiveRoleKey;
  mustChangePassword: boolean;
}

interface NavItem {
  href: string;
  label: string;
}

interface NavGroup {
  title: string;
  items: NavItem[];
}

const ADMIN_SIDEBAR_GROUPS: NavGroup[] = [
  {
    title: "Pemantauan",
    items: [
      { href: "/dashboard", label: "Dashboard" },
      { href: "/findings", label: "Temuan" },
    ],
  },
  {
    title: "Pelaksanaan Audit",
    items: [{ href: "/admin/periods", label: "Periode & Penugasan" }],
  },
  {
    title: "Master Data",
    items: [
      { href: "/admin/standards", label: "Standar & Klausul" },
      { href: "/admin/questions", label: "Bank Pertanyaan" },
      { href: "/admin/finding-criteria", label: "Kriteria Temuan" },
      { href: "/admin/organization", label: "Organisasi" },
    ],
  },
  {
    title: "Akses & Sistem",
    items: [
      { href: "/admin/users", label: "Akun & Peran" },
      { href: "/admin/settings", label: "Pengaturan Audit" },
      { href: "/admin/audit-log", label: "Audit Log" },
    ],
  },
];

const AUDITOR_SIDEBAR_GROUPS: NavGroup[] = [
  {
    title: "Pemantauan",
    items: [
      { href: "/dashboard", label: "Dashboard" },
      { href: "/findings", label: "Temuan" },
    ],
  },
  {
    title: "Pelaksanaan Audit",
    items: [{ href: "/review", label: "Pelaksanaan Audit" }],
  },
];

const AUDITEE_TOP_ITEMS: NavItem[] = [
  { href: "/dashboard", label: "Dashboard" },
  { href: "/findings", label: "Temuan" },
];

function isPathActive(pathname: string, href: string): boolean {
  if (href === "/dashboard") {
    return pathname === "/dashboard";
  }
  return pathname === href || pathname.startsWith(`${href}/`);
}

export function AppShell({
  user,
  children,
}: {
  user: AppShellUser;
  children: ReactNode;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [accountMenuOpen, setAccountMenuOpen] = useState(false);
  const [logoutDialogOpen, setLogoutDialogOpen] = useState(false);
  const accountMenuRef = useRef<HTMLDivElement>(null);
  const [isPending, startTransition] = useTransition();

  useEffect(() => {
    if (!accountMenuOpen) return;

    function handlePointerDown(event: MouseEvent) {
      if (
        accountMenuRef.current &&
        !accountMenuRef.current.contains(event.target as Node)
      ) {
        setAccountMenuOpen(false);
      }
    }

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        setAccountMenuOpen(false);
      }
    }

    document.addEventListener("mousedown", handlePointerDown);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("mousedown", handlePointerDown);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [accountMenuOpen]);

  const isAdminView = user.activeRole === "ADMIN";
  const usesSidebar =
    user.activeRole === "ADMIN" || user.activeRole === "AUDITOR";
  const sidebarGroups = isAdminView
    ? ADMIN_SIDEBAR_GROUPS
    : AUDITOR_SIDEBAR_GROUPS;
  const topNavItems = usesSidebar ? [] : AUDITEE_TOP_ITEMS;

  function handleRoleChange(nextRole: ActiveRoleKey) {
    startTransition(async () => {
      const result = await switchActiveRoleAction({ role: nextRole });
      if (result.ok) {
        setMobileMenuOpen(false);
        router.push("/dashboard");
        router.refresh();
      }
    });
  }

  function handleConfirmLogout() {
    startTransition(async () => {
      await logoutAction();
    });
  }

  return (
    <div className="min-h-screen bg-paper text-ink flex flex-col">
      <a
        href="#konten-utama"
        className="sr-only focus:not-sr-only focus:fixed focus:left-3 focus:top-3 focus:z-50 focus:rounded-control focus:bg-accent focus:px-3 focus:py-2 focus:text-white"
      >
        Lompat ke konten utama
      </a>

      <header className="sticky top-0 z-30 border-b border-line bg-surface">
        <div className="flex h-14 w-full items-center justify-between gap-3 px-6 sm:px-8">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen((prev) => !prev)}
              aria-label={mobileMenuOpen ? "Tutup menu navigasi" : "Buka menu navigasi"}
              aria-expanded={mobileMenuOpen}
              className="inline-flex h-10 w-10 items-center justify-center rounded-control border border-line text-ink hover:bg-paper lg:hidden"
            >
              {mobileMenuOpen ? <CloseIcon size={18} /> : <MenuIcon size={18} />}
            </button>

            <Link
              href="/dashboard"
              className="flex items-center gap-2.5 shrink-0 focus-visible:outline-accent"
            >
              <Image
                src="/icon.png"
                alt="Logo MTM"
                width={30}
                height={30}
                className="h-[30px] w-[30px] object-contain"
                priority
              />
              <span className="text-[16px] font-semibold tracking-tight text-ink whitespace-nowrap">
                {APP_NAME}
              </span>
            </Link>

            {!usesSidebar ? (
              <nav
                aria-label="Navigasi utama"
                className="hidden lg:flex items-center gap-1 ml-4"
              >
                {topNavItems.map((item) => {
                  const active = isPathActive(pathname, item.href);
                  return (
                    <Link
                      key={item.href}
                      href={item.href}
                      aria-current={active ? "page" : undefined}
                      className={[
                        "rounded-control px-3 py-1.5 text-[14px] font-semibold transition-colors duration-100",
                        active
                          ? "bg-heat-0 text-accent"
                          : "text-ink-soft hover:bg-paper hover:text-ink",
                      ].join(" ")}
                    >
                      {item.label}
                    </Link>
                  );
                })}
              </nav>
            ) : null}
          </div>

          <div className="flex items-center gap-2 sm:gap-3">
            {user.availableRoles.length > 1 ? (
              <label className="hidden sm:flex items-center gap-1.5 text-[13px] text-ink-soft">
                <span>Peran:</span>
                <select
                  aria-label="Pilih peran aktif"
                  value={user.activeRole}
                  disabled={isPending}
                  onChange={(e) =>
                    handleRoleChange(e.target.value as ActiveRoleKey)
                  }
                  className="rounded-input border border-line bg-surface px-3 py-1 text-[13px] font-semibold text-ink focus:border-accent focus:outline-none"
                >
                  {user.availableRoles.map((role) => (
                    <option key={role} value={role}>
                      {ROLE_LABELS[role]}
                    </option>
                  ))}
                </select>
              </label>
            ) : (
              <span className="hidden sm:inline-block rounded-control border border-line px-2 py-0.5 text-[12px] font-semibold text-ink-soft">
                {ROLE_LABELS[user.activeRole]}
              </span>
            )}

            <div ref={accountMenuRef} className="relative">
              <button
                type="button"
                aria-haspopup="menu"
                aria-expanded={accountMenuOpen}
                aria-label={`Menu akun ${user.name}`}
                onClick={() => setAccountMenuOpen((prev) => !prev)}
                className="inline-flex min-h-[36px] items-center gap-2 rounded-button border border-line bg-surface px-3.5 py-1 text-left text-[13px] font-semibold text-ink hover:bg-paper hover:border-line-strong transition-colors duration-100 cursor-pointer"
              >
                <span className="max-w-[130px] sm:max-w-[190px] truncate">
                  {user.name}
                </span>
                <ChevronDownIcon
                  size={15}
                  className={`shrink-0 text-ink-soft transition-transform duration-100 ${
                    accountMenuOpen ? "rotate-180" : ""
                  }`}
                />
              </button>

              {accountMenuOpen ? (
                <div
                  role="menu"
                  aria-label="Menu akun pengguna"
                  className="absolute right-0 mt-1.5 w-64 rounded-panel border border-line-strong bg-surface shadow-md z-40 overflow-hidden"
                >
                  <div className="border-b border-line bg-paper/60 px-3 py-2.5">
                    <p className="text-[13px] font-semibold text-ink truncate">
                      {user.name}
                    </p>
                    <p className="text-[12px] text-ink-soft truncate">
                      {user.email}
                    </p>
                    <p className="mt-1 text-[11px] font-semibold text-ink-soft sm:hidden">
                      Peran: {ROLE_LABELS[user.activeRole]}
                    </p>
                  </div>
                  <div className="p-1.5 space-y-0.5">
                    {isAdminView ? (
                      <Link
                        href="/account/password"
                        role="menuitem"
                        onClick={() => setAccountMenuOpen(false)}
                        className="block rounded-control px-2.5 py-2 text-[13px] font-semibold text-ink hover:bg-paper"
                      >
                        Ubah kata sandi
                      </Link>
                    ) : null}
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setAccountMenuOpen(false);
                        setLogoutDialogOpen(true);
                      }}
                      className="block w-full rounded-control px-2.5 py-2 text-left text-[13px] font-semibold text-danger hover:bg-status-major-bg/50 cursor-pointer"
                    >
                      Keluar
                    </button>
                  </div>
                </div>
              ) : null}
            </div>
          </div>
        </div>
      </header>

      {isAdminView &&
      user.mustChangePassword &&
      pathname !== "/account/password" ? (
        <div className="border-b border-status-minor-fg/30 bg-status-minor-bg px-4 py-2 text-[13px] text-status-minor-fg">
          <div className="flex w-full flex-wrap items-center justify-between gap-2">
            <span>
              Anda masih menggunakan kata sandi awal. Ganti kata sandi demi keamanan akun.
            </span>
            <Link
              href="/account/password"
              className="font-semibold underline hover:text-ink"
            >
              Ganti kata sandi sekarang
            </Link>
          </div>
        </div>
      ) : null}

      {mobileMenuOpen ? (
        <div className="border-b border-line bg-surface px-4 py-3 lg:hidden">
          <div className="mb-3 flex items-center justify-between border-b border-line pb-2">
            <div>
              <p className="text-[14px] font-semibold text-ink">{user.name}</p>
              <p className="text-[12px] text-ink-soft">{user.email}</p>
            </div>
            {user.availableRoles.length > 1 ? (
              <select
                aria-label="Pilih peran aktif"
                value={user.activeRole}
                disabled={isPending}
                onChange={(e) =>
                  handleRoleChange(e.target.value as ActiveRoleKey)
                }
                className="rounded-input border border-line bg-surface px-3 py-1.5 text-[14px] font-semibold text-ink focus:border-accent focus:outline-none"
              >
                {user.availableRoles.map((role) => (
                  <option key={role} value={role}>
                    {ROLE_LABELS[role]}
                  </option>
                ))}
              </select>
            ) : null}
          </div>
          <nav aria-label="Navigasi seluler" className="flex flex-col gap-3">
            {usesSidebar
              ? sidebarGroups.map((group, idx) => (
                  <div
                    key={group.title}
                    className={idx > 0 ? "border-t border-line pt-2.5" : ""}
                  >
                    <p className="px-3 pb-1 text-[12px] font-semibold text-ink-soft">
                      {group.title}
                    </p>
                    <div className="flex flex-col gap-0.5">
                      {group.items.map((item) => {
                        const active = isPathActive(pathname, item.href);
                        return (
                          <Link
                            key={item.href}
                            href={item.href}
                            onClick={() => setMobileMenuOpen(false)}
                            aria-current={active ? "page" : undefined}
                            className={[
                              "rounded-control px-3 py-2 text-[15px] font-semibold",
                              active
                                ? "bg-heat-0 text-accent"
                                : "text-ink hover:bg-paper",
                            ].join(" ")}
                          >
                            {item.label}
                          </Link>
                        );
                      })}
                    </div>
                  </div>
                ))
              : topNavItems.map((item) => {
                  const active = isPathActive(pathname, item.href);
                  return (
                    <Link
                      key={item.href}
                      href={item.href}
                      onClick={() => setMobileMenuOpen(false)}
                      aria-current={active ? "page" : undefined}
                      className={[
                        "rounded-control px-3 py-2.5 text-[15px] font-semibold",
                        active
                          ? "bg-heat-0 text-accent"
                          : "text-ink hover:bg-paper",
                      ].join(" ")}
                    >
                      {item.label}
                    </Link>
                  );
                })}
            {isAdminView ? (
              <Link
                href="/account/password"
                onClick={() => setMobileMenuOpen(false)}
                className="border-t border-line pt-2.5 rounded-control px-3 py-2 text-[15px] text-ink-soft hover:bg-paper hover:text-ink"
              >
                Ubah Kata Sandi
              </Link>
            ) : null}
          </nav>
        </div>
      ) : null}

      <div className="flex w-full flex-1">
        {usesSidebar ? (
          <aside
            aria-label={isAdminView ? "Menu Admin" : "Menu Auditor"}
            className="hidden lg:block w-60 shrink-0 border-r border-line bg-surface px-3 py-5 sticky top-14 self-start h-[calc(100vh-3.5rem)] overflow-y-auto"
          >
            <nav
              aria-label={isAdminView ? "Navigasi Admin" : "Navigasi Auditor"}
              className="space-y-4"
            >
              {sidebarGroups.map((group, idx) => (
                <div
                  key={group.title}
                  className={idx > 0 ? "border-t border-line pt-3" : ""}
                >
                  <p className="px-3 pb-1.5 text-[12px] font-semibold text-ink-soft">
                    {group.title}
                  </p>
                  <div className="flex flex-col gap-0.5">
                    {group.items.map((item) => {
                      const active = isPathActive(pathname, item.href);
                      return (
                        <Link
                          key={item.href}
                          href={item.href}
                          aria-current={active ? "page" : undefined}
                          className={[
                            "rounded-control px-3 py-2 text-[14px] font-semibold transition-colors duration-100 border-l-[3px]",
                            active
                              ? "border-accent bg-heat-0 text-accent"
                              : "border-transparent text-ink-soft hover:bg-paper hover:text-ink",
                          ].join(" ")}
                        >
                          {item.label}
                        </Link>
                      );
                    })}
                  </div>
                </div>
              ))}
            </nav>
          </aside>
        ) : null}

        <main
          id="konten-utama"
          className="min-w-0 flex-1 px-6 py-5 sm:px-8 lg:px-10"
        >
          <div className={usesSidebar ? "mx-auto w-full max-w-[1240px]" : ""}>
            {children}
          </div>
        </main>
      </div>

      <Dialog
        open={logoutDialogOpen}
        onOpenChange={(open) => {
          if (!isPending) setLogoutDialogOpen(open);
        }}
        title="Konfirmasi Keluar"
        description="Pastikan perubahan yang belum disimpan sudah disimpan sebelum keluar."
        maxWidthClass="max-w-md"
      >
        <div className="space-y-4">
          <p className="text-[14px] text-ink">
            Apakah Anda yakin ingin keluar dari akun{" "}
            <strong className="text-ink">{user.name}</strong> ({user.email})?
          </p>
          <div className="flex justify-end gap-2 pt-1">
            <Button
              type="button"
              variant="secondary"
              disabled={isPending}
              onClick={() => setLogoutDialogOpen(false)}
            >
              Batal
            </Button>
            <Button
              type="button"
              variant="danger"
              disabled={isPending}
              onClick={handleConfirmLogout}
            >
              {isPending ? "Keluar..." : "Ya, keluar"}
            </Button>
          </div>
        </div>
      </Dialog>

      <ScrollToTopButton />
    </div>
  );
}
