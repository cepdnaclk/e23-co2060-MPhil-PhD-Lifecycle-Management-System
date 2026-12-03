import type { Metadata } from "next";
import type { ReactNode } from "react";
import localFont from "next/font/local";
import "@/app/globals.css";
import { SessionActivityTracker } from "@/components/auth/session-activity-tracker";
import { MotionScript } from "@/components/motion/motion-script";
import { MotionSync } from "@/components/motion/motion-sync";
import { ThemeScript } from "@/components/theme/theme-script";
import { ThemeSync } from "@/components/theme/theme-sync";
import { cn } from "@/lib/utils";
import { TooltipProvider } from "@/components/ui/tooltip";

const inter = localFont({
  src: "./fonts/inter-latin.woff2",
  weight: "100 900",
  display: "swap",
  variable: "--font-sans",
});

export const metadata: Metadata = {
  title: "PGSMS",
  description: "Postgraduate Student Management System for MPhil and PhD programmes",
  icons: {
    icon: "/icon.png",
    shortcut: "/icon.png",
    apple: "/icon.png",
  },
};

type RootLayoutProps = {
  children: ReactNode;
};

export default function RootLayout({ children }: RootLayoutProps) {
  return (
    <html lang="en" className={cn("font-sans antialiased", inter.variable)} suppressHydrationWarning>
      <head>
        <ThemeScript />
        <MotionScript />
      </head>
      <body className="min-h-screen bg-background text-foreground">
        <ThemeSync />
        <MotionSync />
        <SessionActivityTracker />
        <TooltipProvider>{children}</TooltipProvider>
      </body>
    </html>
  );
}
