import { cookies } from "next/headers";
import { redirect } from "next/navigation";

import { DashboardRoleLayout } from "@/components/dashboard/dashboard-role-layout";
import { MessagingWorkspace } from "@/components/messages/messaging-workspace";
import { readAppearanceMarker } from "@/lib/account/appearance";
import { getAccountIdentity, getAccountPreferences } from "@/lib/account/service";
import { getCurrentUser } from "@/lib/firebase/auth";
import { MESSAGE_PAGE_PATH } from "@/lib/messages/contract";
import { messagingFilesConfigured, messagingVoiceConfigured } from "@/lib/messages/attachments";
import { conversationId } from "@/lib/messages/http";
import { mapAppRoleToDashboardRole } from "@/types/dashboard";

export const metadata = { title: "Messages | PGSMS" };

export default async function MessagesPage({ searchParams }: { searchParams: Promise<{ conversation?: string }> }) {
  const cookie = (await cookies()).toString();
  const auth = await getCurrentUser({ headers: new Headers({ cookie }) });
  const sessionMarker = readAppearanceMarker(cookie);
  if (!auth || !sessionMarker) redirect(`/login?next=${encodeURIComponent(MESSAGE_PAGE_PATH)}`);

  const [identity, preferences] = await Promise.all([
    getAccountIdentity(auth),
    getAccountPreferences(auth.userId, auth.role),
  ]);
  let initialConversation: string | undefined;
  try {
    const { conversation } = await searchParams;
    if (typeof conversation === "string") initialConversation = conversationId(conversation);
  } catch {
    initialConversation = undefined;
  }

  return (
    <DashboardRoleLayout role={mapAppRoleToDashboardRole(auth.role)} accountIdentity={identity} sidebarExpanded={preferences.sidebarExpanded}>
      <MessagingWorkspace key={`${auth.userId}/${sessionMarker}/${initialConversation ?? ""}`} viewerId={auth.userId}
        viewerRole={auth.role} sessionMarker={sessionMarker} initialConversation={initialConversation}
        filesEnabled={messagingFilesConfigured()} voiceEnabled={messagingVoiceConfigured()} />
    </DashboardRoleLayout>
  );
}
