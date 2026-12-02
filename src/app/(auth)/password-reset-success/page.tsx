import type { Metadata } from "next";
import { AuthCompletion } from "@/components/auth/auth-completion";

export const metadata: Metadata = {
  title: "Password changed | PGSMS",
  robots: { index: false, follow: false },
  referrer: "no-referrer",
};

export default function PasswordResetSuccessPage() {
  return <AuthCompletion action="reset" />;
}
