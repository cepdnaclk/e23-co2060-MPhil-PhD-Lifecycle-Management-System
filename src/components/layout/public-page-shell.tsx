import type { ReactNode } from "react";

import { PublicPageNavigation } from "@/components/layout/public-page-navigation";
import { SimpleSiteFooter } from "@/components/layout/simple-site-footer";

export function PublicPageShell({
  children,
  primaryHref,
  primaryLabel,
  showHelpLink,
}: {
  children: ReactNode;
  primaryHref: string;
  primaryLabel: string;
  showHelpLink?: boolean;
}) {
  return (
    <div className="flex min-h-svh flex-col bg-background">
      <PublicPageNavigation primaryHref={primaryHref} primaryLabel={primaryLabel} showHelpLink={showHelpLink} />
      {children}
      <SimpleSiteFooter className="mt-auto" />
    </div>
  );
}
