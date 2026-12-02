import type { ReactNode } from "react";

import { PublicPageShell } from "@/components/layout/public-page-shell";

export const metadata = { title: "Help Center | PGSMS" };

export default function PublicHelpLayout({ children }: { children: ReactNode }) {
  return (
    <PublicPageShell primaryHref="/login" primaryLabel="Sign in" showHelpLink={false}>
      <main className="flex-1">{children}</main>
    </PublicPageShell>
  );
}
