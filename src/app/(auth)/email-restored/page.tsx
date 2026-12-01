import type { Metadata } from "next";
import { AuthCompletion } from "@/components/auth/auth-completion";

export const metadata: Metadata = {
  title: "Email address restored | PGSMS",
  robots: { index: false, follow: false },
  referrer: "no-referrer",
};

export default function EmailRestoredPage() {
  return <AuthCompletion action="recoverEmail" />;
}
