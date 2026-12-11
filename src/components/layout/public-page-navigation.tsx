import Image from "next/image";
import Link from "next/link";
import { ArrowLeft, ArrowRight } from "lucide-react";

import { BrandRibbons } from "@/components/layout/brand-ribbons";
import { FloatingHeaderControl, ScrollAwareHeader } from "@/components/layout/scroll-aware-header";
import { MotionToggle } from "@/components/motion/motion-toggle";
import { ThemeToggle } from "@/components/theme/theme-toggle";
import { PUBLIC_HELP_PATH } from "@/lib/help/contract";
import logoImage from "../../../images/logo.png";

import styles from "./public-page-navigation.module.css";

type PublicPageNavigationProps = {
  ariaLabel?: string;
  backHref?: string;
  backLabel?: string;
  primaryHref: string;
  primaryLabel: string;
  showHelpLink?: boolean;
};

export function PublicPageNavigation({
  ariaLabel = "Public page navigation",
  backHref = "/",
  backLabel = "Back",
  primaryHref,
  primaryLabel,
  showHelpLink = true,
}: PublicPageNavigationProps) {
  return (
    <ScrollAwareHeader className={styles.siteHeader}>
      <nav className={styles.navbar} aria-label={ariaLabel}>
        <Link className={styles.brand} href="/" aria-label="PGSMS home">
          <Image src={logoImage} alt="" width={42} height={42} sizes="(max-width: 40rem) 2.25rem, 2.6rem" loading="eager" />
          <span>
            <strong>PGSMS</strong>
            <small>Computer Engineering</small>
          </span>
        </Link>

        <div className={styles.navigationActions}>
          <FloatingHeaderControl>
            <ThemeToggle />
          </FloatingHeaderControl>
          <FloatingHeaderControl order={1}>
            <MotionToggle />
          </FloatingHeaderControl>
          {showHelpLink && <Link className={styles.helpLink} href={PUBLIC_HELP_PATH}>Help</Link>}
          <Link className={styles.backLink} href={backHref}>
            <ArrowLeft aria-hidden="true" />
            {backLabel}
          </Link>
          <Link className={styles.primaryLink} href={primaryHref}>
            {primaryLabel}
            <ArrowRight aria-hidden="true" />
          </Link>
        </div>
      </nav>
      <BrandRibbons placement="header" />
    </ScrollAwareHeader>
  );
}
