import Link from "next/link";
import type { ReactNode } from "react";
import { ArrowRight } from "lucide-react";
import { AccountAvatar } from "./account-avatar";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import {
  ACCOUNT_ROLE_CONTEXT, ACCOUNT_ROLE_LABELS, ACCOUNT_SECTIONS,
  accountDisplayName, accountSectionHref,
  type AccountSection, type AccountSnapshot,
} from "@/lib/account/model";
import { cn } from "@/lib/utils";

export function AccountFrame({ section, children }: { section: AccountSection; children: ReactNode }) {
  return (
    <div className="mx-auto w-full min-w-0 max-w-5xl space-y-5">
      <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">My Account</h1>
      <div className="grid min-w-0 items-start gap-5 lg:grid-cols-[11rem_minmax(0,1fr)]">
        <nav aria-label="Account settings" className="grid grid-cols-2 gap-1 sm:grid-cols-3 lg:grid-cols-1">
          {ACCOUNT_SECTIONS.map(([key, label]) => (
            <Link key={key} href={accountSectionHref(key)} prefetch={false}
              aria-current={section === key ? "page" : undefined}
              className={cn("flex min-h-10 items-center rounded-md px-2.5 py-2 text-sm leading-snug [overflow-wrap:anywhere] hover:bg-accent focus-visible:outline focus-visible:outline-2 focus-visible:outline-ring",
                section === key && "bg-accent font-semibold text-accent-foreground")}>
              {label}
            </Link>
          ))}
        </nav>
        <div className="min-w-0 space-y-4">{children}</div>
      </div>
    </div>
  );
}

export function AccountOverview({ account }: { account: AccountSnapshot }) {
  const { identity, institution } = account;
  const name = accountDisplayName(identity);
  return (
    <Card>
      <CardHeader>
        <div className="flex min-w-0 flex-wrap items-center gap-4">
          <AccountAvatar name={name} url={identity.avatarUrl} large className="h-16 w-16 text-lg" />
          <div className="min-w-0 flex-1 [overflow-wrap:anywhere]">
            <CardTitle>{name}</CardTitle>
            <CardDescription className="mt-1">{identity.email}</CardDescription>
            <p className="mt-1 text-sm font-medium">{ACCOUNT_ROLE_LABELS[identity.role]}</p>
          </div>
        </div>
      </CardHeader>
      <CardContent className="space-y-4">
        <p className="text-sm text-muted-foreground">{ACCOUNT_ROLE_CONTEXT[identity.role]}</p>
        {(institution?.department || institution?.programme) && (
          <p className="text-sm font-medium [overflow-wrap:anywhere]">
            {institution.department ?? institution.programme}
          </p>
        )}
        <Button asChild variant="outline" className="max-w-full">
          <Link href={accountSectionHref("profile")}>Personal profile <ArrowRight aria-hidden="true" className="h-4 w-4" /></Link>
        </Button>
      </CardContent>
    </Card>
  );
}

const dateFormat = new Intl.DateTimeFormat("en-GB", { dateStyle: "medium", timeZone: "UTC" });

function displayDate(date?: string | null) {
  return date ? dateFormat.format(new Date(date)) : undefined;
}

export function AccountInstitutionInfo({ account }: { account: AccountSnapshot }) {
  const { identity, institution } = account;
  const fields = [
    ["Role", ACCOUNT_ROLE_LABELS[identity.role]],
    ["Department", institution?.department],
    ["Specialization", institution?.specialization],
    ["Programme", institution?.programme],
    ["Study mode", institution?.studyMode],
    ["Enrolment date", displayDate(institution?.enrolledOn)],
    ["Expected completion", displayDate(institution?.expectedCompletion)],
    ["Academic status", institution?.academicStatus?.replaceAll("_", " ").toLowerCase()],
    ["Registration status", institution?.registrationStatus?.toLowerCase()],
  ] as const;
  return (
    <Card>
      <CardHeader>
        <CardTitle>Institutional information</CardTitle>
        <CardDescription>Contact your postgraduate office for corrections to official records.</CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <dl className="grid grid-cols-1 gap-x-5 gap-y-3 sm:grid-cols-2">
          {fields.map(([label, value]) => value && (
            <div key={label} className="min-w-0 [overflow-wrap:anywhere]">
              <dt className="text-sm text-muted-foreground">{label}</dt>
              <dd className="text-sm font-medium">{value}</dd>
            </div>
          ))}
        </dl>
        {!!institution?.supervisors?.length && (
          <div>
            <h3 className="text-sm text-muted-foreground">Assigned supervisors</h3>
            <ul className="mt-1 space-y-1 text-sm font-medium [overflow-wrap:anywhere]">
              {institution.supervisors.map(({ name, primary }, index) => (
                <li key={index}>{name}{primary ? " (primary)" : ""}</li>
              ))}
            </ul>
          </div>
        )}
        {!institution && <p className="text-sm text-muted-foreground">There is no institutional record to display for this account.</p>}
      </CardContent>
    </Card>
  );
}
