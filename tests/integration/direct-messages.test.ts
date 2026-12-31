import { createHash, randomUUID } from "node:crypto";
import { NextRequest } from "next/server";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

import { GET as inbox, POST as start } from "@/app/api/messages/route";
import { GET as search } from "@/app/api/messages/recipients/route";
import { POST as presence } from "@/app/api/messages/presence/route";
import { GET as unread } from "@/app/api/messages/unread/route";
import { GET as history, PATCH as markRead, POST as send } from "@/app/api/messages/[id]/route";
import { POST as createGroup } from "@/app/api/messages/groups/route";
import { GET as groupInfo, PATCH as manageGroup } from "@/app/api/messages/[id]/group/route";
import { GET as changes } from "@/app/api/messages/changes/route";
import { POST as searchMessages } from "@/app/api/messages/[id]/search/route";
import { GET as readMessage, PATCH as messageAction } from "@/app/api/messages/[id]/message/[sequence]/route";
import { POST as forward } from "@/app/api/messages/[id]/forward/route";
import { PATCH as preferences } from "@/app/api/messages/[id]/preferences/route";
import { GET as notices } from "@/app/api/messages/notices/route";
import { POST as uploadFile } from "@/app/api/messages/[id]/attachments/route";
import { GET as downloadFile, DELETE as removeFile } from "@/app/api/messages/[id]/attachments/[fileId]/route";
import { SESSION_COOKIE_NAME, verifyFirebaseSessionCookie, type VerifiedFirebaseToken } from "@/lib/firebase/admin";
import { MESSAGE_VIEWER_HEADER, type ConversationSummary, type DirectMessage, type GroupDetails, type InboxPage, type MessageAttachment, type MessagePage, type MessageRecipient, type MessagingChange } from "@/lib/messages/contract";
import { cleanupMessageFiles } from "@/lib/messages/attachments";
import { watchMessagingChanges } from "@/lib/messages/listener";
import { prisma } from "@/lib/prisma/client";
import { CSRF_COOKIE_NAME, CSRF_HEADER_NAME } from "@/lib/security/request";
import { buildSessionActivityValue, SESSION_ACTIVITY_COOKIE_NAME } from "@/lib/security/session";
import { getSupabaseClient } from "@/lib/storage";
import { APP_USER_ROLES, type AppUserRole } from "@/types/auth";

vi.mock("@/lib/firebase/admin", async (importOriginal) => ({
  ...await importOriginal<typeof import("@/lib/firebase/admin")>(),
  verifyFirebaseSessionCookie: vi.fn(),
}));
vi.mock("@/lib/storage", async (importOriginal) => ({
  ...await importOriginal<typeof import("@/lib/storage")>(),
  getSupabaseClient: vi.fn(),
}));

const databaseUrl = process.env.TEST_DATABASE_URL?.trim();
if (databaseUrl) {
  const url = new URL(databaseUrl);
  if (!/(^|[-_])(test|ci)($|[-_])/.test(decodeURIComponent(url.pathname.slice(1))) ||
      (!["127.0.0.1", "localhost", "[::1]"].includes(url.hostname) && process.env.ALLOW_REMOTE_TEST_DATABASE !== "true")) {
    throw new Error("Set TEST_DATABASE_URL to a dedicated isolated test database.");
  }
  process.env.DATABASE_URL = databaseUrl;
}

const origin = "http://localhost:3000";
const root = "/api/messages";
type Fixture = { id: string; firebaseUid: string; role: AppUserRole; displayName: string };
const fixtures: Fixture[] = [];
const groups: string[] = [];
const supervisorProfiles: string[] = [];
const studentProfiles: string[] = [];
const administratorProfiles: string[] = [];
const namespace = `Fixture ${randomUUID()}`;
const roles = new Map<AppUserRole, Fixture>();

function request(path: string, user?: Fixture, method = "GET", data?: unknown, trusted = true) {
  const headers = new Headers({ origin, "Content-Type": "application/json" });
  if (user) {
    headers.set("cookie", `${SESSION_COOKIE_NAME}=${user.firebaseUid}; ${SESSION_ACTIVITY_COOKIE_NAME}=${buildSessionActivityValue()}; ${CSRF_COOKIE_NAME}=test-token`);
    if (trusted) headers.set(CSRF_HEADER_NAME, "test-token");
  }
  return new NextRequest(`${origin}${root}${path}`, { method, headers, body: data === undefined ? undefined : JSON.stringify(data) });
}

const context = (id: string) => ({ params: Promise.resolve({ id }) });
const rootContext = { params: Promise.resolve({}) };
const sendBody = (body: string) => ({ body, clientSendId: randomUUID() });

async function data<T>(response: Response): Promise<T> {
  expect(response.status).toBe(200);
  expect(response.headers.get("Cache-Control")).toBe("private, no-store");
  return response.json();
}

async function fixture(label: string, role: AppUserRole, isActive = true) {
  const firebaseUid = randomUUID();
  const { id, displayName } = await prisma.user.create({
    data: { firebaseUid, email: `${firebaseUid}@example.test`, displayName: `${namespace} ${label}`, role, isActive },
  });
  const user = { id, firebaseUid, displayName, role };
  fixtures.push(user);
  return user;
}

async function open(user: Fixture, peer: Fixture) {
  return data<ConversationSummary>(await start(request("", user, "POST", { recipientId: peer.id }), rootContext));
}

const describeWithDatabase = databaseUrl ? describe : describe.skip;
describeWithDatabase("direct messaging with PostgreSQL", () => {
  beforeAll(async () => {
    vi.mocked(verifyFirebaseSessionCookie).mockImplementation(async (token) => {
      const user = fixtures.find((item) => item.firebaseUid === token);
      if (!user) throw Object.assign(new Error("Expired or invalid synthetic session"), { code: "auth/id-token-expired" });
      return { uid: user.firebaseUid, role: user.role } as VerifiedFirebaseToken;
    });
    for (const role of APP_USER_ROLES) roles.set(role, await fixture(role, role));
  });

  afterAll(async () => {
    const keys = fixtures.flatMap(({ id }) => ["search", "start", "send", "manage", "action", "upload"].map((operation) => createHash("sha256").update(`direct-messaging:${operation}:${id}`).digest("hex")));
    await prisma.publicRequestRateLimit.deleteMany({ where: { keyHash: { in: keys } } });
    await prisma.directConversation.deleteMany({ where: { id: { in: groups } } });
    await prisma.student.deleteMany({ where: { id: { in: studentProfiles } } });
    await prisma.supervisor.deleteMany({ where: { id: { in: supervisorProfiles } } });
    await prisma.administrator.deleteMany({ where: { id: { in: administratorProfiles } } });
    await prisma.user.deleteMany({ where: { id: { in: fixtures.map(({ id }) => id) } } });
    await prisma.$disconnect();
  });

  it("ties supervision access to the original active assignment and rechecks eligibility on rejoin", async () => {
    const staff = await fixture("research supervisor", "SUPERVISOR");
    const student = await fixture("research student", "STUDENT");
    const administrator = await fixture("research administrator", "ADMINISTRATOR");
    const supervisor = await prisma.supervisor.create({ data: { userId: staff.id } });
    supervisorProfiles.push(supervisor.id);
    const profile = await prisma.student.create({ data: { userId: student.id, programType: "MPHIL", enrollmentDate: new Date() } });
    studentProfiles.push(profile.id);
    const admin = await prisma.administrator.create({ data: { userId: administrator.id } });
    administratorProfiles.push(admin.id);
    const body = { name: "Research supervision", scope: "SUPERVISION", memberIds: [student.id] };
    expect((await createGroup(request("/groups", staff, "POST", body), rootContext)).status).toBe(400);
    const assignment = await prisma.supervisorAssignment.create({ data: {
      studentId: profile.id, supervisorId: supervisor.id, supervisorUserId: staff.id, assignedBy: admin.id,
      effectiveFrom: new Date(Date.now() - 60_000),
    } });
    const { id } = await data<ConversationSummary>(await createGroup(request("/groups", staff, "POST", body), rootContext));
    groups.push(id);
    const message = await data<DirectMessage>(await send(request(`/${id}`, staff, "POST", sendBody("Earlier supervision note")), context(id)));
    expect((await history(request(`/${id}`, student), context(id))).status).toBe(200);
    await prisma.supervisorAssignment.update({ where: { id: assignment.id }, data: { effectiveTo: new Date(), endReason: "Fixture reassignment" } });
    expect((await history(request(`/${id}`, student), context(id))).status).toBe(404);
    await prisma.supervisorAssignment.create({ data: {
      studentId: profile.id, supervisorId: supervisor.id, supervisorUserId: staff.id, assignedBy: admin.id, effectiveFrom: new Date(),
    } });
    expect((await history(request(`/${id}`, student), context(id))).status).toBe(404);
    expect((await manageGroup(request(`/${id}/group`, staff, "PATCH", { action: "add", userId: student.id }), context(id))).status).toBe(204);
    const rejoined = await data<MessagePage>(await history(request(`/${id}`, student), context(id)));
    expect(rejoined.messages.map(({ sequence }) => sequence)).toEqual([message.sequence + 1]);
  });

  it("enforces group roles, revokes reads on removal and starts rejoined history at the new boundary", async () => {
    const owner = await fixture("committee owner", "ADMINISTRATOR");
    const staff = await fixture("committee examiner", "EXAMINER");
    const laterMember = await fixture("committee invitee", "HOD");
    const student = await fixture("committee student", "STUDENT");
    const input = { name: "Review committee", scope: "COMMITTEE", memberIds: [staff.id] };
    expect((await createGroup(request("/groups", student, "POST", input), rootContext)).status).toBe(403);
    expect((await createGroup(request("/groups", owner, "POST", { ...input, memberIds: [student.id] }), rootContext)).status).toBe(400);
    const { id, group } = await data<ConversationSummary>(await createGroup(request("/groups", owner, "POST", input), rootContext));
    groups.push(id);
    expect(group).toMatchObject({ name: input.name, ownerUserId: owner.id, canManage: true });
    const patch = (user: Fixture, input: unknown) => manageGroup(request(`/${id}/group`, user, "PATCH", input), context(id));
    expect((await patch(staff, { action: "add", userId: laterMember.id })).status).toBe(403);
    expect((await patch(owner, { action: "manager", userId: staff.id, enabled: true })).status).toBe(204);
    const first = await data<DirectMessage>(await send(request(`/${id}`, owner, "POST", { ...sendBody("Authorised committee material"), announcement: true }), context(id)));
    expect(first.kind).toBe("ANNOUNCEMENT");
    expect((await send(request(`/${id}`, staff, "POST", { ...sendBody("Restricted announcement"), announcement: true }), context(id))).status).toBe(403);
    expect((await history(request(`/${id}`, laterMember), context(id))).status).toBe(404);
    expect((await patch(staff, { action: "add", userId: laterMember.id })).status).toBe(204);
    const view = await data<MessagePage>(await history(request(`/${id}`, laterMember), context(id)));
    expect(view.messages.map(({ sequence }) => sequence)).toEqual([first.sequence + 1]);
    expect(view.firstNoticeSequence).toBe(first.sequence + 1);
    expect((await markRead(request(`/${id}`, laterMember, "PATCH", { sequence: first.sequence + 1 }), context(id))).status).toBe(204);
    expect((await data<{ notices: unknown[] }>(await notices(request("/notices", laterMember), rootContext))).notices).toEqual([]);
    const { messages } = await data<{ messages: DirectMessage[] }>(await searchMessages(request(`/${id}/search`, laterMember, "POST", { query: "Authorised committee" }), context(id)));
    expect(messages).toEqual([]);
    const cursor = await data<{ revision: string }>(await changes(request("/changes", laterMember), rootContext));
    expect((await patch(staff, { action: "remove", userId: laterMember.id })).status).toBe(204);
    expect((await history(request(`/${id}`, laterMember), context(id))).status).toBe(404);
    expect(await data(await changes(request(`/changes?after=${cursor.revision}`, laterMember), rootContext))).toMatchObject({ reset: true, changes: [] });
    expect((await patch(staff, { action: "add", userId: laterMember.id })).status).toBe(204);
    expect((await data<MessagePage>(await history(request(`/${id}`, laterMember), context(id)))).messages).toHaveLength(1);
    expect((await patch(owner, { action: "transfer", userId: staff.id })).status).toBe(204);
    expect((await data<GroupDetails>(await groupInfo(request(`/${id}/group`, staff), context(id)))).group.ownerUserId).toBe(staff.id);
  });

  it("reconciles committed changes and supports scoped reply, edit, reaction, forward, preferences and unsend", async () => {
    const sender = await fixture("action sender", "SUPERVISOR");
    const receiver = await fixture("action receiver", "STUDENT");
    const other = await fixture("forward receiver", "HOD");
    const { id } = await open(sender, receiver);
    const destination = await open(sender, other);
    const feed = await data<{ revision: string }>(await changes(request("/changes", receiver), rootContext));
    const controller = new AbortController();
    const watcher = watchMessagingChanges(receiver.id, controller.signal);
    try {
      expect(await watcher.ready).toBe(true);
      const original = sendBody("Original meeting notes");
      const first = await data<DirectMessage>(await send(request(`/${id}`, sender, "POST", original), context(id)));
      const started = Date.now();
      await watcher.wait();
      expect(Date.now() - started).toBeLessThan(2_000);
      const delta = await data<{ changes: MessagingChange[] }>(await changes(request(`/changes?after=${feed.revision}`, receiver), rootContext));
      expect(delta.changes).toEqual([{ conversationId: id, sequence: first.sequence, kind: "MESSAGE" }]);
      const contextForMessage = { params: Promise.resolve({ id, sequence: String(first.sequence) }) };
      const path = `/${id}/message/${first.sequence}`;
      const update = (user: Fixture, action: unknown) => messageAction(request(path, user, "PATCH", action), contextForMessage);
      expect((await readMessage(request(path, other), contextForMessage)).status).toBe(404);
      expect((await update(receiver, { action: "edit", body: "Unpermitted edit", version: 1 })).status).toBe(403);
      expect((await update(receiver, { action: "react", emoji: "👍" })).status).toBe(204);
      expect((await update(sender, { action: "edit", body: "Updated meeting notes", version: 1 })).status).toBe(204);
      const retried = await data<DirectMessage>(await send(request(`/${id}`, sender, "POST", original), context(id)));
      expect(retried).toMatchObject({ sequence: first.sequence, body: "Updated meeting notes", version: 2 });
      expect((await update(sender, { action: "edit", body: "Stale update", version: 1 })).status).toBe(409);
      const replied = await data<DirectMessage>(await send(request(`/${id}`, receiver, "POST", { ...sendBody("Thanks"), replyToSequence: first.sequence }), context(id)));
      expect(replied.reply?.excerpt).toBe("Updated meeting notes");
      expect((await data<DirectMessage>(await readMessage(request(path, receiver), contextForMessage))).reactions).toEqual([{ emoji: "👍", count: 1, mine: true }]);
      const forwardInput = { sequence: first.sequence, destination: destination.id, clientSendId: randomUUID() };
      expect((await forward(request(`/${id}/forward`, receiver, "POST", forwardInput), context(id))).status).toBe(404);
      const forwarded = await data(await forward(request(`/${id}/forward`, sender, "POST", forwardInput), context(id)));
      expect(await data(await forward(request(`/${id}/forward`, sender, "POST", forwardInput), context(id)))).toEqual(forwarded);
      expect((await data<MessagePage>(await history(request(`/${destination.id}`, other), context(destination.id)))).messages[0]).toMatchObject({ kind: "FORWARDED", body: "Updated meeting notes", reply: null });
      expect((await preferences(request(`/${id}/preferences`, receiver, "PATCH", { archived: true, muted: true, pinned: true }), context(id))).status).toBe(204);
      expect((await data<InboxPage>(await inbox(request("?archived=true", receiver), rootContext))).conversations[0].preferences).toMatchObject({ archived: true, muted: true, pinned: true });
      expect((await data<{ notices: unknown[] }>(await notices(request("/notices", receiver), rootContext))).notices).toEqual([]);
      expect((await preferences(request(`/${id}/preferences`, receiver, "PATCH", { archived: false, manualUnread: true }), context(id))).status).toBe(204);
      expect((await data<InboxPage>(await inbox(request("", receiver), rootContext))).conversations[0].preferences?.manualUnread).toBe(true);
      expect((await markRead(request(`/${id}`, receiver, "PATCH", { sequence: replied.sequence }), context(id))).status).toBe(204);
      expect((await data<InboxPage>(await inbox(request("", receiver), rootContext))).conversations[0].preferences?.manualUnread).toBe(false);
      expect((await update(sender, { action: "withdraw" })).status).toBe(204);
      expect((await data<DirectMessage>(await readMessage(request(path, receiver), contextForMessage)))).toMatchObject({ body: "", reactions: [], attachments: [], withdrawnAt: expect.any(String) });
      expect((await update(receiver, { action: "hide" })).status).toBe(204);
      expect((await readMessage(request(path, receiver), contextForMessage)).status).toBe(404);
      expect((await readMessage(request(path, sender), contextForMessage)).status).toBe(200);
      await prisma.directMessage.delete({ where: { conversationId_sequence: { conversationId: id, sequence: first.sequence } } });
      const afterDeletion = await data<MessagePage>(await history(request(`/${id}`, receiver), context(id)));
      expect(afterDeletion.messages).toEqual([expect.objectContaining({ sequence: replied.sequence, reply: null })]);
    } finally { controller.abort(); watcher.close(); }
  });

  it("requires verified private files and authorizes every download and cleanup", async () => {
    const sender = await fixture("file sender", "SUPERVISOR");
    const receiver = await fixture("file receiver", "STUDENT");
    const other = await fixture("file outsider", "ADMINISTRATOR");
    const { id } = await open(sender, receiver);
    const objects = new Map<string, Blob>();
    const getBucket = vi.fn(async () => ({ data: { public: false }, error: null }));
    const upload = vi.fn(async (key: string, bytes: Uint8Array, options: { contentType: string }) => {
      objects.set(key, new Blob([Uint8Array.from(bytes)], { type: options.contentType }));
      return { error: null };
    });
    const download = vi.fn(async (key: string) => ({ data: objects.get(key), error: null }));
    const remove = vi.fn(async (keys: string[]) => { for (const key of keys) objects.delete(key); return { error: null }; });
    vi.mocked(getSupabaseClient).mockReturnValue({ storage: { getBucket, from: () => ({ upload, download, remove }) } } as unknown as ReturnType<typeof getSupabaseClient>);
    vi.stubEnv("SUPABASE_URL", "https://storage.example.test");
    vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "isolated-test-key");
    vi.stubEnv("SUPABASE_MESSAGING_STORAGE_BUCKET", "isolated-messaging-fixture");
    vi.stubEnv("MALWARE_SCANNER_URL", "https://scanner.example.test/scan");
    vi.stubEnv("FILE_SCAN_MODE", "required");
    const scanner = vi.fn(async () => Response.json({ clean: true }));
    vi.stubGlobal("fetch", scanner);
    const content = "Synthetic supervision note.\n";
    const post = (user: Fixture, name: string, type: string, body = content, declaredBytes?: number) => {
      const headers = new Headers(request(`/${id}/attachments`, user, "POST").headers);
      headers.set("content-type", type);
      headers.set("x-pgsms-file-name", encodeURIComponent(name));
      if (declaredBytes) headers.set("content-length", String(declaredBytes));
      return uploadFile(new NextRequest(`${origin}${root}/${id}/attachments`, { method: "POST", headers, body }), context(id));
    };
    try {
      await cleanupMessageFiles();
      expect((await post(other, "notes.txt", "text/plain")).status).toBe(404);
      getBucket.mockResolvedValueOnce({ data: { public: true }, error: null });
      expect((await post(sender, "notes.txt", "text/plain")).status).toBe(503);
      expect((await post(sender, "notes.txt", "text/plain", content, 4 * 1024 * 1024 + 1)).status).toBe(413);
      expect((await post(sender, "notes.pdf", "application/pdf")).status).toBe(400);
      expect(scanner).not.toHaveBeenCalled();
      scanner.mockImplementationOnce(async () => Response.json({ clean: false }));
      expect((await post(sender, "notes.txt", "text/plain")).status).toBe(400);
      expect(upload).not.toHaveBeenCalled();
      scanner.mockImplementationOnce(async () => { throw new Error("isolated scanner outage"); });
      expect((await post(sender, "notes.txt", "text/plain")).status).toBe(503);
      const file = await data<MessageAttachment>(await post(sender, "notes.txt", "text/plain"));
      expect(file).toEqual({ id: expect.any(String), name: "notes.txt", mimeType: "text/plain", sizeBytes: Buffer.byteLength(content) });
      const path = `/${id}/attachments/${file.id}`;
      const fileContext = { params: Promise.resolve({ id, fileId: file.id }) };
      expect((await downloadFile(request(path, receiver), fileContext)).status).toBe(404);
      expect((await send(request(`/${id}`, receiver, "POST", { ...sendBody(""), attachmentIds: [file.id] }), context(id))).status).toBe(409);
      const sent = await data<DirectMessage>(await send(request(`/${id}`, sender, "POST", { ...sendBody(""), attachmentIds: [file.id] }), context(id)));
      expect(sent.attachments).toEqual([file]);
      expect((await downloadFile(request(path, other), fileContext)).status).toBe(404);
      expect(download).not.toHaveBeenCalled();
      const response = await downloadFile(request(path, receiver), fileContext);
      expect(response.status).toBe(200);
      expect(response.headers.get("content-disposition")).toContain("attachment");
      expect(await response.text()).toBe(content);
      expect((await removeFile(request(path, sender, "DELETE"), fileContext)).status).toBe(404);
      const unsendContext = { params: Promise.resolve({ id, sequence: String(sent.sequence) }) };
      expect((await messageAction(request(`/${id}/message/${sent.sequence}`, sender, "PATCH", { action: "withdraw" }), unsendContext)).status).toBe(204);
      expect((await downloadFile(request(path, receiver), fileContext)).status).toBe(404);
      const pending = await data<MessageAttachment>(await post(sender, "pending.txt", "text/plain"));
      await prisma.messagingAttachment.update({ where: { id: pending.id }, data: { createdAt: new Date(Date.now() - 90 * 60_000) } });
      expect(await cleanupMessageFiles()).toMatchObject({ removed: 1 });
      expect(objects.size).toBe(1);
      await prisma.directConversation.delete({ where: { id } });
      expect(await cleanupMessageFiles()).toMatchObject({ removed: 1 });
      expect(objects.size).toBe(0);
    } finally {
      vi.unstubAllEnvs();
      vi.unstubAllGlobals();
      vi.mocked(getSupabaseClient).mockReset();
    }
  });

  it("gives each active role a scoped directory and a complete messaging journey", async () => {
    const peer = await fixture("common peer", "STUDENT");
    const disabled = await fixture("common disabled", "STUDENT", false);
    for (const user of roles.values()) {
      expect(await data<{ recipients: MessageRecipient[] }>(await search(request(`/recipients?name=${encodeURIComponent(peer.displayName)}`, user), rootContext)))
        .toEqual({ recipients: [{ id: peer.id, displayName: peer.displayName, role: peer.role }] });
      const directory = await data<{ recipients: MessageRecipient[] }>(await search(request(`/recipients?name=${encodeURIComponent(namespace)}`, user), rootContext));
      expect(directory.recipients.map(({ id }) => id)).not.toContain(user.id);
      expect(directory.recipients.map(({ id }) => id)).not.toContain(disabled.id);
      const { id } = await open(user, peer);
      await data<DirectMessage>(await send(request(`/${id}`, user, "POST", sendBody("Role journey")), context(id)));
      expect((await data<InboxPage>(await inbox(request("", user), rootContext))).conversations).toEqual(expect.arrayContaining([expect.objectContaining({ id, unreadCount: 0 })]));
      expect((await data<MessagePage>(await history(request(`/${id}`, peer), context(id)))).messages[0].body).toBe("Role journey");
      expect((await markRead(request(`/${id}`, peer, "PATCH", { sequence: 1 }), context(id))).status).toBe(204);
    }
    expect(await data(await unread(request("/unread", peer), rootContext))).toEqual({ hasUnread: false });
  });

  it("denies anonymous, expired, deactivated, and nonparticipant callers and binds viewer identity", async () => {
    const owner = roles.get("STUDENT")!;
    const peer = roles.get("EXAMINER")!;
    const { id } = await open(owner, peer);
    const inactive = await fixture("inactive actor", "SUPERVISOR", false);
    const expired = { ...owner, firebaseUid: "expired" };
    for (const user of [undefined, expired, inactive]) {
      expect((await search(request("/recipients?name=Fixture", user), rootContext)).status).toBe(401);
      expect((await start(request("", user, "POST", { recipientId: peer.id }), rootContext)).status).toBe(401);
      expect((await inbox(request("", user), rootContext)).status).toBe(401);
      expect((await history(request(`/${id}`, user), context(id))).status).toBe(401);
      expect((await send(request(`/${id}`, user, "POST", sendBody("synthetic")), context(id))).status).toBe(401);
      expect((await markRead(request(`/${id}`, user, "PATCH", { sequence: 1 }), context(id))).status).toBe(401);
    }
    for (const user of [roles.get("ADMINISTRATOR")!, roles.get("HOD")!]) {
      for (const unknownId of [id, randomUUID(), "invalid"]) {
        const attempts = await Promise.all([
          history(request(`/${unknownId}`, user), context(unknownId)),
          send(request(`/${unknownId}`, user, "POST", sendBody("synthetic")), context(unknownId)),
          markRead(request(`/${unknownId}`, user, "PATCH", { sequence: 1 }), context(unknownId)),
        ]);
        for (const response of attempts) {
          expect(response.status).toBe(404);
          expect(await response.json()).toEqual({ error: "Conversation not found." });
        }
      }
      const switched = request("", user);
      switched.headers.set(MESSAGE_VIEWER_HEADER, owner.id);
      expect((await inbox(switched, rootContext)).status).toBe(401);
    }
    expect((await send(request(`/${id}`, owner, "POST", sendBody("synthetic"), false), context(id))).status).toBe(403);
  });

  it("converges on one pair and one persisted message after concurrent starts and retries", async () => {
    const first = await fixture("racing first", "SUPERVISOR");
    const second = await fixture("racing second", "EXAMINER");
    const started = await Promise.all(Array.from({ length: 10 }, (_, index) => index % 2 ? open(first, second) : open(second, first)));
    const { id } = started[0];
    expect(new Set(started.map((entry) => entry.id))).toEqual(new Set([id]));
    const body = sendBody("<script>synthetic</script>\nHello");
    const sendOnce = () => send(request(`/${id}`, first, "POST", body), context(id));
    await sendOnce(); // Simulate a response that never reached the client.
    const replies = await Promise.all(Array.from({ length: 8 }, async () => data<DirectMessage>(await sendOnce())));
    expect(replies.every((message) => message.sequence === 1 && message.body === body.body)).toBe(true);
    expect((await data<MessagePage>(await history(request(`/${id}`, second), context(id)))).messages).toEqual([replies[0]]);
    expect((await send(request(`/${id}`, first, "POST", { ...body, body: "different" }), context(id))).status).toBe(409);
    expect(await data(await unread(request("/unread", first), rootContext))).toEqual({ hasUnread: false });
    expect(await data(await unread(request("/unread", second), rootContext))).toEqual({ hasUnread: true });
  });

  it("uses stable message and inbox cursors and preserves the highest concurrent read watermark", async () => {
    const user = await fixture("paging user", "STUDENT");
    const peer = await fixture("paging peer", "EXAMINER");
    const { id } = await open(user, peer);
    const timestamp = new Date("2026-01-01T00:00:00.123Z");
    await prisma.$transaction([
      prisma.directMessage.createMany({ data: Array.from({ length: 67 }, (_, index) => ({ conversationId: id, sequence: index + 1, senderId: peer.id, clientSendId: randomUUID(), body: `Message ${index + 1}`, createdAt: timestamp })) }),
      prisma.directConversation.update({ where: { id }, data: { lastSequence: 67, updatedAt: timestamp } }),
    ]);
    const latest = await data<MessagePage>(await history(request(`/${id}`, user), context(id)));
    expect(latest.messages.map(({ sequence }) => sequence)).toEqual(Array.from({ length: 30 }, (_, index) => index + 38));
    const older = await data<MessagePage>(await history(request(`/${id}?before=${latest.older}`, user), context(id)));
    expect(older.messages.map(({ sequence }) => sequence)).toEqual(Array.from({ length: 30 }, (_, index) => index + 8));
    const delta = await data<MessagePage>(await history(request(`/${id}?after=8`, user), context(id)));
    expect(delta.hasMoreNewer).toBe(true);
    expect(delta.messages.map(({ sequence }) => sequence)).toEqual(Array.from({ length: 30 }, (_, index) => index + 9));

    const markers = await Promise.all([65, 25, 62, 1].map((sequence) => markRead(request(`/${id}`, user, "PATCH", { sequence }), context(id))));
    expect(markers.map(({ status }) => status)).toEqual([204, 204, 204, 204]);
    expect((await markRead(request(`/${id}`, user, "PATCH", { sequence: 68 }), context(id))).status).toBe(404);
    expect((await data<InboxPage>(await inbox(request("", user), rootContext))).conversations[0].unreadCount).toBe(2);

    const pairs = [];
    for (let index = 0; index < 31; index += 1) {
      const other = await fixture(`paging target ${index}`, "STUDENT");
      const [firstUserId, secondUserId] = [user.id, other.id].sort();
      pairs.push({ firstUserId, secondUserId, updatedAt: timestamp, lastSequence: 1 });
    }
    await prisma.directConversation.createMany({ data: pairs });
    const pageOne = await data<InboxPage>(await inbox(request("", user), rootContext));
    const pageTwo = await data<InboxPage>(await inbox(request(`?before=${pageOne.older}`, user), rootContext));
    expect(pageOne.conversations).toHaveLength(30);
    expect(pageTwo.conversations).toHaveLength(2);
    expect(new Set([...pageOne.conversations, ...pageTwo.conversations].map((entry) => entry.id)).size).toBe(32);
    expect(pageTwo.older).toBeNull();
  });

  it("retains received history and read access when a peer is deactivated", async () => {
    const user = await fixture("active user", "STUDENT");
    const peer = await fixture("deactivated peer", "SUPERVISOR");
    const { id } = await open(user, peer);
    await data<DirectMessage>(await send(request(`/${id}`, peer, "POST", sendBody("Last active message")), context(id)));
    await prisma.user.update({ where: { id: peer.id }, data: { isActive: false } });
    expect((await data<MessagePage>(await history(request(`/${id}`, user), context(id)))).peer?.isAvailable).toBe(false);
    expect((await data<InboxPage>(await inbox(request("", user), rootContext))).conversations[0].unreadCount).toBe(1);
    expect((await markRead(request(`/${id}`, user, "PATCH", { sequence: 1 }), context(id))).status).toBe(204);
    expect((await send(request(`/${id}`, user, "POST", sendBody("Closed")), context(id))).status).toBe(409);
    expect((await start(request("", user, "POST", { recipientId: peer.id }), rootContext)).status).toBe(404);
    expect((await history(request(`/${id}`, peer), context(id))).status).toBe(401);
  });

  it("bounds discovery, validates malformed requests, and applies a shared rate limit", async () => {
    const user = await fixture("limited caller", "STUDENT");
    const peer = roles.get("SUPERVISOR")!;
    const { id } = await open(user, peer);
    expect((await search(request("/recipients?name=ab", user), rootContext)).status).toBe(400);
    expect((await inbox(request("?before=bad", user), rootContext)).status).toBe(400);
    expect((await history(request(`/${id}?before=1&after=2`, user), context(id))).status).toBe(400);
    for (const body of [" ", "x".repeat(2001), "\0", "\uD800"]) {
      expect((await send(request(`/${id}`, user, "POST", sendBody(body)), context(id))).status).toBe(400);
    }
    expect((await send(request(`/${id}`, user, "POST", { ...sendBody("safe"), senderId: peer.id }), context(id))).status).toBe(400);
    for (let index = 0; index < 12; index += 1) await fixture(`directory bound ${index}`, "EXAMINER");
    const reply = await data<{ recipients: MessageRecipient[] }>(await search(request(`/recipients?name=${encodeURIComponent(`${namespace} directory bound`)}`, user), rootContext));
    expect(reply.recipients).toHaveLength(10);
    expect(reply.recipients.every((entry) => Object.keys(entry).sort().join() === "displayName,id,role")).toBe(true);
    const outcomes = await Promise.all(Array.from({ length: 22 }, () => search(request("/recipients?name=nonexistent-fixture", user), rootContext)));
    expect(outcomes.filter((response) => response.status === 200)).toHaveLength(19);
    expect(outcomes.filter((response) => response.status === 429)).toHaveLength(3);

    const original = sendBody("Rate-limited sender");
    const first = await data<DirectMessage>(await send(request(`/${id}`, user, "POST", original), context(id)));
    for (let index = 1; index < 30; index += 1) {
      expect((await send(request(`/${id}`, user, "POST", sendBody(`Synthetic message ${index}`)), context(id))).status).toBe(200);
    }
    expect((await send(request(`/${id}`, user, "POST", sendBody("Above the limit")), context(id))).status).toBe(429);
    expect(await data<DirectMessage>(await send(request(`/${id}`, user, "POST", original), context(id)))).toEqual(first);
  });

  it("only shows active messaging presence to an established direct contact", async () => {
    const user = await fixture("presence sender", "STUDENT");
    const contact = await fixture("presence contact", "SUPERVISOR");
    const outsider = await fixture("presence outsider", "HOD");
    const heartbeat = async (caller: Fixture) => data<{ onlinePeers: string[] }>(
      await presence(request("/presence", caller, "POST"), rootContext),
    );
    expect((await presence(request("/presence", undefined, "POST"), rootContext)).status).toBe(401);
    expect((await presence(request("/presence", user, "POST", undefined, false), rootContext)).status).toBe(403);
    const { id } = await open(user, contact);
    await heartbeat(contact);
    expect((await heartbeat(user)).onlinePeers).toEqual([]);
    await data(await send(request(`/${id}`, user, "POST", sendBody("Synthetic presence chat")), context(id)));
    expect((await heartbeat(user)).onlinePeers).toEqual([contact.id]);
    expect((await heartbeat(outsider)).onlinePeers).toEqual([]);
    await prisma.$executeRaw`UPDATE "messaging_presence" SET "expiresAt" = statement_timestamp() WHERE "userId" = ${contact.id}`;
    expect((await heartbeat(user)).onlinePeers).toEqual([]);
    expect((await heartbeat(contact)).onlinePeers).toEqual([user.id]);
  });
});
