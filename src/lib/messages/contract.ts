import type { AppUserRole } from "@/types/auth";

export const MESSAGE_PAGE_PATH = "/dashboard/messages";
export const MESSAGE_BODY_LIMIT = 2_000;
export const MESSAGE_SEARCH_MIN = 3;
export const MESSAGE_VIEWER_HEADER = "x-pgsms-message-viewer";
export const MESSAGE_ATTACHMENT_FILE_LIMIT = 4 * 1024 * 1024;
export const MESSAGE_ATTACHMENT_TOTAL_LIMIT = 12 * 1024 * 1024;
export const MESSAGE_ATTACHMENT_COUNT = 5;
export const MESSAGE_VOICE_DURATION_SECONDS = 120;
export const MESSAGE_FILE_ACCEPT = ".pdf,.docx,.xlsx,.pptx,.txt,.jpg,.jpeg,.png";
export const MESSAGE_REACTIONS = ["👍", "✅", "🙏", "🎉", "❤️"] as const;
export const GROUP_SCOPES = ["SUPERVISION", "COHORT", "COMMITTEE"] as const;
export type GroupScope = (typeof GROUP_SCOPES)[number];

export type MessageRecipient = {
  id: string;
  displayName: string;
  role: AppUserRole;
};

export type ConversationPeer = MessageRecipient & { isAvailable: boolean };

export type MessageGroup = {
  name: string;
  description: string | null;
  scope: GroupScope;
  ownerUserId: string | null;
  canManage: boolean;
  imageId: string | null;
};

type ConversationIdentity = { peer: ConversationPeer; group?: never } | { group: MessageGroup; peer?: never };

export type ConversationSummary = { id: string } & ConversationIdentity;

export type ConversationPreferences = { pinned: boolean; archived: boolean; muted: boolean; manualUnread: boolean };

export type Conversation = ConversationSummary & {
  updatedAt: string;
  unreadCount: number;
  preferences?: ConversationPreferences;
  preview?: { text: string; kind: DirectMessage["kind"] } | null;
};

export type InboxPage = {
  conversations: Conversation[];
  older: string | null;
};

export type DirectMessage = {
  sequence: number;
  senderId: string;
  clientSendId: string;
  body: string;
  createdAt: string;
  senderName?: string;
  kind?: "TEXT" | "SYSTEM" | "FORWARDED" | "ANNOUNCEMENT";
  version?: number;
  editedAt?: string | null;
  withdrawnAt?: string | null;
  reply?: { sequence: number; senderName: string | null; excerpt: string | null } | null;
  reactions?: { emoji: string; count: number; mine: boolean }[];
  attachments?: MessageAttachment[];
};

export type MessageAttachment = { id: string; name: string; mimeType: string; sizeBytes: number };

export type MessagePage = ConversationIdentity & {
  messages: DirectMessage[];
  older: number | null;
  hasMoreNewer: boolean;
  readSequence?: number;
  peerReadSequence?: number | null;
  firstUnreadSequence?: number | null;
  firstNoticeSequence?: number | null;
  preferences?: ConversationPreferences;
};

export type MessagingChange = {
  conversationId: string;
  kind: "MESSAGE" | "READ" | "REACTION" | "MEMBERSHIP" | "PREFERENCE" | "HIDDEN";
  sequence: number | null;
};

export type MessageNotice = { revision: string; conversationId: string; kind: string; createdAt: string };

export type GroupDetails = { group: MessageGroup; members: (MessageRecipient & { canManage: boolean })[] };

export function conversationName(conversation: ConversationIdentity) {
  return conversation.group?.name ?? conversation.peer?.displayName ?? "Conversation";
}
