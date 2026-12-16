import type { ReactNode } from "react";
import { requireAuth } from "@/lib/rbac";
import { AppShell } from "@/components/layout/AppShell";

export default async function AppLayout({ children }: { children: ReactNode }) {
  const user = await requireAuth();

  return (
    <AppShell
      user={{
        id: user.id,
        name: user.name,
        email: user.email,
        availableRoles: user.availableRoles,
        activeRole: user.activeRole,
        mustChangePassword: user.mustChangePassword,
      }}
    >
      {children}
    </AppShell>
  );
}
