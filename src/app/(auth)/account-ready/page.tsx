import type { Metadata } from "next";
import { AuthCompletion } from "@/components/auth/auth-completion";

export const metadata: Metadata = {
  title: "Your account is ready | PGSMS",
  robots: { index: false, follow: false },
  referrer: "no-referrer",
};

export default function AccountReadyPage() {
  return <AuthCompletion action="setup" />;
}
