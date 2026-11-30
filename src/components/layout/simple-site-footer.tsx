import { cn } from "@/lib/utils";
import { BackToTop } from "./back-to-top";
import styles from "./simple-site-footer.module.css";

export function SimpleSiteFooter({ className }: { className?: string }) {
  return (
    <footer
      className={cn(
        "border-t border-foreground/10 bg-background text-center text-xs text-muted-foreground",
        styles.footer,
        className,
      )}
      data-simple-site-footer
    >
      <p>© 2026 University of Peradeniya. All rights reserved.</p>
      <BackToTop />
    </footer>
  );
}
