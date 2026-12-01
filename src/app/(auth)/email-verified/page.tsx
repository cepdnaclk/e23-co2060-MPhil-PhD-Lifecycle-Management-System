import type { Metadata } from "next";
import { AuthCompletion } from "@/components/auth/auth-completion";

export const metadata: Metadata = {
  title: "Email verified | PGSMS",
  robots: { index: false, follow: false },
  referrer: "no-referrer",
};

export default function EmailVerifiedPage() {
  return <AuthCompletion action="verifyEmail" />;
}
