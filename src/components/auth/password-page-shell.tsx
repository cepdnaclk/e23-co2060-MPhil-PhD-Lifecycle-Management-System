import Image from "next/image";
import type { ReactNode } from "react";

import { PublicPageNavigation } from "@/components/layout/public-page-navigation";
import { SimpleSiteFooter } from "@/components/layout/simple-site-footer";
import { Card, CardContent } from "@/components/ui/card";
import styles from "@/app/(auth)/login/login-page.module.css";

export function PasswordPageShell({ title, description, children }: {
  title: string;
  description: string;
  children: ReactNode;
}) {
  return (
    <div className={styles.page}>
      <PublicPageNavigation ariaLabel="Account access navigation" primaryHref="/login" primaryLabel="Sign in" />
      <main className={styles.main}>
        <section className={styles.formSection} aria-labelledby="password-page-title">
          <div className={styles.formWrap}>
            <Card className="min-w-0 overflow-hidden border-border/90">
              <CardContent className="p-4 sm:p-8">
                <div className="mb-6 flex flex-col items-center text-center sm:mb-8">
                  <Image src="/uni-logo.png" alt="University of Peradeniya" width={72} height={72}
                    sizes="clamp(2.75rem, 18svh, 4.5rem)" preload
                    className="h-auto w-[clamp(2.75rem,18svh,4.5rem)] object-contain" />
                  <p className="mt-5 text-sm font-semibold text-primary">University of Peradeniya</p>
                  <h1 id="password-page-title" className="mt-2 text-2xl font-semibold tracking-[-0.03em] text-foreground sm:text-3xl">
                    {title}
                  </h1>
                  <p className="mt-2 text-sm font-medium text-muted-foreground">Faculty of Engineering</p>
                  <p className="mt-4 max-w-sm text-sm leading-6 text-muted-foreground">{description}</p>
                </div>
                {children}
              </CardContent>
            </Card>
          </div>
        </section>
      </main>
      <SimpleSiteFooter />
    </div>
  );
}
