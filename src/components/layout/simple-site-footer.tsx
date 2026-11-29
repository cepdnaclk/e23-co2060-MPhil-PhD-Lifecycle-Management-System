import { cn } from "@/lib/utils";
import { ThemeToggle } from "@/components/theme/theme-toggle";
import styles from "./simple-site-footer.module.css";

export function SimpleSiteFooter({ className, showThemeToggle = false }: {
  className?: string;
  showThemeToggle?: boolean;
}) {
  return (
    <footer
      className={cn(
        "border-t border-foreground/10 bg-background px-4 py-6 text-center text-xs text-muted-foreground",
        showThemeToggle && styles.footerWithTheme,
        className,
      )}
      data-simple-site-footer
    >
      <p>© 2026 University of Peradeniya. All rights reserved.</p>
      {showThemeToggle ? <ThemeToggle className={styles.themeToggle} /> : null}
    </footer>
  );
}
