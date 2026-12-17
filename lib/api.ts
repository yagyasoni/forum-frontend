// The only place the app talks to forum-backend.
// While the backend is not running, set NEXT_PUBLIC_USE_MOCK=true and the
// same functions answer from lib/mock.ts with no other code changes.

import type {
  AdminCategory,
  AdminMember,
  Announcement,
  Category,
  CategoryInput,
  Comment,
  LogEntry,
  LookupInput,
  LookupMatch,
  Paged,
  Report,
  ReportReason,
  ReportStatus,
  ThreadDetail,
  ThreadPage,
  ThreadQuery,
  ThreadRow,
} from "./types";
import * as mock from "./mock";
import * as proto from "./admin-mock";
import type { VoteValue } from "./votes";
import { cache } from "react";

const BASE = process.env.NEXT_PUBLIC_API_BASE_URL;
const USE_MOCK = process.env.NEXT_PUBLIC_USE_MOCK === "true" || !BASE;

/** True when the app runs on sample data (the prototype), false against the real backend. */
export const IS_MOCK = USE_MOCK;

// In the prototype the browser plays the backend (lib/admin-mock.ts keeps its data in this browser's
// storage). The site's own server has no such storage, so there the plain sample data is used.
const IN_BROWSER = typeof window !== "undefined";

/** Run a prototype call as if it were a request: async, and a thrown error becomes a rejection. */
async function fake<T>(call: () => T): Promise<T> {
  await new Promise((done) => setTimeout(done, 120));
  return call();
}

// Thread ids come from the address bar (/t/<id>). Only a well-formed id is ever sent to the backend:
// anything else, such as "../categories", would otherwise be read as a different API path.
const THREAD_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Could this address-bar value be a thread? Anything else is "not found" without asking the backend. */
export const isThreadId = (id: string) => (USE_MOCK ? /^[\w-]{1,64}$/.test(id) : THREAD_ID.test(id));

// ---- authenticated helpers (client-side only) ------------------------------

async function authedGet<T>(path: string): Promise<T | null> {
  const url = new URL(`${BASE!.replace(/\/+$/, "")}${path}`);
  const res = await fetch(url, { cache: "no-store", credentials: "include" });
  if (res.status === 401 || res.status === 404) return null;
  if (!res.ok) throw new Error(`${res.status} ${res.statusText} for ${path}`);
  return res.json();
}

async function post<T>(path: string, body: unknown, extraHeaders?: Record<string, string>): Promise<T> {
  const url = new URL(`${BASE!.replace(/\/+$/, "")}${path}`);
  const res = await fetch(url, {
    method: "POST",
    credentials: "include",
    headers: { "Content-Type": "application/json", ...extraHeaders },
    body: JSON.stringify(body),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({ error: res.statusText }));
    throw Object.assign(new Error((err as { error?: string }).error ?? res.statusText), { status: res.status, data: err });
  }
  return res.json();
}

async function put<T>(path: string, body: unknown, extraHeaders?: Record<string, string>): Promise<T> {
  const url = new URL(`${BASE!.replace(/\/+$/, "")}${path}`);
  const res = await fetch(url, {
    method: "PUT",
    credentials: "include",
    headers: { "Content-Type": "application/json", ...extraHeaders },
    body: JSON.stringify(body),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({ error: res.statusText }));
    throw Object.assign(new Error((err as { error?: string }).error ?? res.statusText), { status: res.status, data: err });
  }
  return res.json();
}

async function send<T>(method: "POST" | "PUT" | "DELETE", path: string, body?: unknown): Promise<T> {
  const res = await fetch(new URL(`${BASE!.replace(/\/+$/, "")}${path}`), {
    method,
    credentials: "include",
    headers: body === undefined ? undefined : { "Content-Type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({ error: res.statusText }));
    throw Object.assign(new Error((err as { error?: string }).error ?? res.statusText), { status: res.status, data: err });
  }
  return res.json();
}

async function get<T>(
  path: string,
  params: Record<string, string | number | undefined> = {},
): Promise<T | null> {
  // Concatenate rather than new URL(path, BASE): a leading-slash path would drop a base prefix like /forum.
  const url = new URL(`${BASE!.replace(/\/+$/, "")}${path}`);
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value !== "") url.searchParams.set(key, String(value));
  }
  const res = await fetch(url, { cache: "no-store" });
  if (res.status === 404) return null;
  if (!res.ok) throw new Error(`${res.status} ${res.statusText} for ${path}`);
  return res.json();
}

export async function getCategories(): Promise<Category[]> {
  if (USE_MOCK) return mock.categories();
  return (await get<Category[]>("/api/categories")) ?? [];
}

export async function getThreads(query: ThreadQuery): Promise<ThreadPage> {
  if (USE_MOCK) return mock.threads(query);
  const path = query.q ? "/api/search" : "/api/threads";
  const page = await get<ThreadPage>(path, {
    tab: query.tab,
    category: query.category,
    q: query.q,
    page: query.page,
  });
  return page ?? { items: [], page: query.page, pageSize: 8, total: 0, hasMore: false };
}

// cache() dedupes the call within one request, so generateMetadata and the page
// share a single fetch and the backend counts one view, not two.
export const getThread = cache(async (id: string): Promise<ThreadDetail | null> => {
  if (USE_MOCK) return mock.thread(id);
  if (!THREAD_ID.test(id)) return null; // not a thread id: "not found" without calling the backend

  // Forward the forum_session cookie so the backend knows who is requesting
  // (needed for likedByMe, savedByMe etc.). cookies() is only available server-side.
  let cookieHeader: string | undefined;
  if (typeof window === "undefined") {
    try {
      const { cookies } = await import("next/headers");
      const store = await cookies();
      const session = store.get("forum_session");
      if (session) cookieHeader = `forum_session=${session.value}`;
    } catch { /* not in a request context */ }
  }

  const headers: Record<string, string> = {};
  if (cookieHeader) headers.Cookie = cookieHeader;
  // Rendering a page is not a view (it also runs for link prefetches and bots). The reader's browser
  // counts the view once per person with recordView.
  headers["X-Forum-No-View"] = "1";

  const url = new URL(`${BASE!.replace(/\/+$/, "")}/api/threads/${id}`);
  const res = await fetch(url, { cache: "no-store", headers });
  if (res.status === 404) return null;
  if (!res.ok) throw new Error(`${res.status} ${res.statusText} for /api/threads/${id}`);
  return res.json();
});

/** A public thread for its link-preview image. Never counts a view and never sends a login. */
export async function getThreadPreview(id: string): Promise<ThreadDetail | null> {
  if (USE_MOCK) return mock.thread(id);
  if (!THREAD_ID.test(id)) return null;
  const res = await fetch(`${BASE!.replace(/\/+$/, "")}/api/threads/${id}`, {
    cache: "no-store",
    headers: { "X-Forum-No-View": "1" },
  });
  if (res.status === 404) return null;
  if (!res.ok) throw new Error(`${res.status} ${res.statusText} for /api/threads/${id}`);
  return res.json();
}

export type SitemapEntries = {
  threads: Array<{ id: string; title?: string; lastActivityAt: string }>;
  categories: Array<{ slug: string; lastActivityAt: string | null }>;
};

/** Every public thread and category with its last change, for sitemap.xml. */
export async function getSitemapEntries(): Promise<SitemapEntries> {
  if (USE_MOCK) {
    const threads: SitemapEntries["threads"] = [];
    for (let page = 1; page <= 50; page++) {
      const list = mock.threads({ tab: "latest", page });
      threads.push(...list.items.map((t) => ({ id: t.id, title: t.title, lastActivityAt: t.lastActivityAt })));
      if (!list.hasMore) break;
    }
    return { threads, categories: mock.categories().map((c) => ({ slug: c.slug, lastActivityAt: null })) };
  }
  return (await get<SitemapEntries>("/api/sitemap")) ?? { threads: [], categories: [] };
}

/** Comments only, for expanding them on a card. Unlike getThread this does not count a view. */
export async function getComments(threadId: string): Promise<Comment[]> {
  if (USE_MOCK) return proto.comments(threadId);
  // Sent with the login cookie so a member gets their own likes back (likedByMe).
  const data = await authedGet<{ items: Comment[] }>(`/api/threads/${threadId}/comments`);
  return data?.items ?? [];
}

/**
 * Records a vote on a thread (1 up, -1 down, 0 to remove) and returns the new score.
 * The server keeps one vote per member (or per browser for visitors) per thread, so repeating a
 * vote never counts twice. The caller owns what the arrows show; see VoteButtons.
 */
/** Count this person's view of a thread. The server counts each person once and returns the total. */
export async function recordView(threadId: string): Promise<number | null> {
  if (USE_MOCK || !THREAD_ID.test(threadId)) return null;
  const { getVoterId } = await import("./votes");
  const res = await fetch(`${BASE!.replace(/\/+$/, "")}/api/threads/${threadId}/view`, {
    method: "POST",
    credentials: "include", // a member is counted once across their devices; visitors by this browser's id
    headers: { "X-Forum-Voter": getVoterId() },
  });
  if (!res.ok) return null;
  return ((await res.json()) as { viewCount?: number }).viewCount ?? null;
}

export async function voteThread(threadId: string, value: VoteValue): Promise<{ score: number; myVote: VoteValue }> {
  if (USE_MOCK) {
    return { score: proto.scoreOf(threadId) + value, myVote: value };
  }
  const { getVoterId } = await import("./votes");
  const res = await fetch(`${BASE!.replace(/\/+$/, "")}/api/threads/${threadId}/vote`, {
    method: "PUT",
    credentials: "include", // a member's vote is recorded on their account; visitors fall back to the device id
    headers: { "Content-Type": "application/json", "X-Forum-Voter": getVoterId() },
    body: JSON.stringify({ value }),
  });
  if (!res.ok) throw new Error(`${res.status} ${res.statusText} for vote`);
  return (await res.json()) as { score: number; myVote: VoteValue };
}

// ---- auth ------------------------------------------------------------------

export type MeProfile = { username: string; role: string; favoriteCategoryIds: string[] };
export type MeResponse = {
  id: string;
  email: string;
  verified: boolean;
  unread: number;
  isAdmin?: boolean; // the linked AuditProRx account has the admin role
  profile: MeProfile | null;
  votes?: Record<string, VoteValue>; // thread id -> this member's vote
  likedComments?: string[]; // ids of the comments this member liked
};

export async function getMe(): Promise<MeResponse | null> {
  if (USE_MOCK) return proto.me();
  return authedGet<MeResponse>("/api/me");
}

// `scores` lists the threads whose score changed when this browser's votes were merged into the
// account (thread id -> new score), so the cards already on screen can be corrected in place.
type SignInResponse =
  | { user: { id: string; hasProfile: boolean }; scores?: Record<string, number>; otpRequired?: false }
  | { otpRequired: true; otpToken: string };
export type SignedIn = { id: string; hasProfile: boolean; scores?: Record<string, number> };

/**
 * What the first sign-in step answers for an admin account: nobody is signed in yet, a 6-digit code
 * has been emailed, and `otpToken` is what the code step sends back with it.
 */
export type CodeNeeded = { otpRequired: true; otpToken: string };

const afterFirstStep = (data: SignInResponse): SignedIn | CodeNeeded =>
  data.otpRequired ? { otpRequired: true, otpToken: data.otpToken } : { ...data.user, scores: data.scores };

/** This browser's visitor id. Sent at sign-in so votes cast before signing in move to the account. */
async function deviceId(): Promise<string> {
  return (await import("./votes")).getVoterId();
}

export async function signInEmail(email: string, password: string): Promise<SignedIn | CodeNeeded> {
  if (USE_MOCK) return afterFirstStep(await fake(() => proto.login(email)));
  return afterFirstStep(await post<SignInResponse>("/api/auth/login", { email, password, deviceId: await deviceId() }));
}

export async function signInGoogle(idToken: string): Promise<SignedIn | CodeNeeded> {
  if (USE_MOCK) return afterFirstStep(await fake(() => proto.google()));
  return afterFirstStep(await post<SignInResponse>("/api/auth/google", { idToken, deviceId: await deviceId() }));
}

/** The admin's second step: the emailed code. A correct code signs them in. */
export async function verifySignInCode(otpToken: string, code: string): Promise<SignedIn> {
  if (USE_MOCK) return (await fake(() => proto.verifyOtp(otpToken, code))).user;
  const data = await post<{ user: { id: string; hasProfile: boolean }; scores?: Record<string, number> }>(
    "/api/auth/otp/verify",
    { otpToken, code, deviceId: await deviceId() },
  );
  return { ...data.user, scores: data.scores };
}

/** Email a fresh code. The server refuses this within 60 seconds of the last one. */
export async function resendSignInCode(otpToken: string): Promise<void> {
  if (USE_MOCK) return void (await fake(() => proto.resendOtp(otpToken)));
  await post("/api/auth/otp/resend", { otpToken });
}

export async function signOut(): Promise<void> {
  if (USE_MOCK) return proto.logout();
  await fetch(new URL(`${BASE!.replace(/\/+$/, "")}/api/auth/logout`), { method: "POST", credentials: "include" });
}

export async function putProfile(username: string, role: string, favoriteCategoryIds: string[]): Promise<void> {
  if (USE_MOCK) return fake(() => proto.saveProfile(username, role, favoriteCategoryIds));
  await put("/api/me/profile", { username, role, favoriteCategoryIds });
}

/**
 * Sets this member's like on a comment to `liked` and returns the comment's new like count.
 * Sending the same state twice changes nothing, so a repeated or retried click is harmless.
 */
export async function likeComment(threadId: string, commentId: string, liked: boolean): Promise<{ likeCount: number; liked?: boolean }> {
  if (USE_MOCK) return { likeCount: liked ? 1 : 0, liked };
  return put<{ likeCount: number; liked?: boolean }>(`/api/threads/${threadId}/comments/${commentId}/like`, { liked });
}

export async function putSave(threadId: string, saved: boolean): Promise<void> {
  if (USE_MOCK) return;
  await put(`/api/threads/${threadId}/save`, { saved });
}

/** A member list in full. These are loaded once per visit, so read every page (up to 5) in one go. */
async function allPages(path: string): Promise<ThreadRow[]> {
  const rows: ThreadRow[] = [];
  for (let page = 1; page <= 5; page++) {
    const data = await authedGet<{ items: ThreadRow[]; hasMore: boolean }>(`${path}?page=${page}`);
    rows.push(...(data?.items ?? []));
    if (!data?.hasMore) break;
  }
  return rows;
}

export async function getMeSaved(): Promise<ThreadRow[]> {
  if (USE_MOCK) return [];
  return allPages("/api/me/saved");
}

export async function getMePosts(): Promise<ThreadRow[]> {
  if (USE_MOCK) return [];
  return allPages("/api/me/threads");
}

export type ApiNotification = { id: string; threadId: string; threadTitle: string; actor: { username: string }; isRead: boolean; createdAt: string };

export async function getMeNotifications(): Promise<ApiNotification[]> {
  if (USE_MOCK) return [];
  const data = await authedGet<{ items: ApiNotification[] }>("/api/me/notifications");
  return data?.items ?? [];
}

export async function postThread(
  categorySlug: string,
  title: string,
  body: string,
  imageUrl?: string,
): Promise<{ id: string }> {
  if (USE_MOCK) return fake(() => proto.createThread(categorySlug, title, body, imageUrl));
  return post<{ id: string }>("/api/threads", { categorySlug, title, body, imageUrl });
}

/** Upload an image file and return its public URL. */
export async function uploadImage(file: File): Promise<string> {
  if (USE_MOCK) {
    // Kept as a data URL so the picture is still there after a reload of the prototype.
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result));
      reader.onerror = () => reject(new Error("Image upload failed."));
      reader.readAsDataURL(file);
    });
  }

  // Concatenate, as everywhere else in this file: a leading-slash path would drop the /forum prefix.
  const url = new URL(`${BASE!.replace(/\/+$/, "")}/api/upload/image`);
  const form = new FormData();
  form.append("image", file);

  const res = await fetch(url, { method: "POST", credentials: "include", body: form });
  if (!res.ok) {
    const err = await res.json().catch(() => ({ error: res.statusText }));
    throw new Error(err.error ?? "Image upload failed.");
  }
  const data = await res.json() as { url: string };
  return data.url;
}

export async function postComment(threadId: string, body: string): Promise<{ id: string; createdAt: string }> {
  if (USE_MOCK) return fake(() => proto.addComment(threadId, body));
  return post<{ id: string; createdAt: string }>(`/api/threads/${threadId}/comments`, { body });
}

// The payer lookup is served by the forum backend's own /api/lookup, which reads the master sheet.
// (It used to call the main AuditProRx API's /api/bin-search, but that endpoint now needs an
// AuditProRx login, which forum visitors do not have.)
export async function lookupPayer(input: LookupInput): Promise<LookupMatch[]> {
  if (USE_MOCK) return mock.lookup(input);
  const bin = input.bin?.trim() ?? "";
  const pcn = input.pcn?.trim() ?? "";
  const group = input.group?.trim() ?? "";
  if (!bin) return [];

  // Same narrowing the AuditProRx BIN search uses: the exact BIN + PCN + Group first, then
  // BIN + PCN, then the BIN alone, stopping at the first one that finds something.
  const attempts: Array<Record<string, string>> = [];
  if (pcn && group) attempts.push({ bin, pcn, group });
  if (pcn) attempts.push({ bin, pcn });
  attempts.push({ bin });

  for (const params of attempts) {
    const data = await get<{ items: LookupMatch[] }>("/api/lookup", params);
    const rows = data?.items ?? [];
    if (rows.length === 0) continue;
    // One line per PBM and payer type, shown with the codes that were typed.
    const seen = new Set<string>();
    return rows
      .filter((r) => {
        const key = `${r.pbmName}|${r.payerType}`;
        return seen.has(key) ? false : (seen.add(key), true);
      })
      .map((r) => ({ bin, pcn: pcn.toUpperCase(), group: group.toUpperCase(), pbmName: r.pbmName, payerType: r.payerType }));
  }
  return [];
}

// ---- members-only content, loaded by the browser with the member's login ---------------------
// The site's own server never receives the login cookie, so it cannot read members-only
// categories or threads. These three are called from the browser instead.

/** The category list as the signed-in member sees it: the public ones plus the members-only ones. */
export async function getMemberCategories(): Promise<Category[]> {
  if (USE_MOCK) return IN_BROWSER ? proto.categories() : mock.categories();
  return (await authedGet<Category[]>("/api/categories")) ?? [];
}

/** A thread list read with the member's login, for a members-only category such as How To. */
export async function getMemberThreads(query: ThreadQuery): Promise<ThreadPage> {
  const empty: ThreadPage = { items: [], page: query.page, pageSize: 8, total: 0, hasMore: false };
  if (USE_MOCK) return fake(() => proto.threads(query));
  const params = new URLSearchParams({ tab: query.tab, page: String(query.page) });
  if (query.category) params.set("category", query.category);
  return (await authedGet<ThreadPage>(`/api/threads?${params}`)) ?? empty;
}

/** One thread read with the member's login. null when it does not exist or this person may not see it. */
export async function getMemberThread(id: string): Promise<ThreadDetail | null> {
  if (USE_MOCK) return fake(() => proto.thread(id));
  if (!THREAD_ID.test(id)) return null;
  return authedGet<ThreadDetail>(`/api/threads/${id}`);
}

// ---- announcements (read only, members only) -------------------------------------------------

export async function getAnnouncements(page = 1): Promise<Paged<Announcement>> {
  if (USE_MOCK) return fake(() => proto.announcements(page));
  return (
    (await authedGet<Paged<Announcement>>(`/api/announcements?page=${page}`)) ?? { items: [], page, pageSize: 20, total: 0, hasMore: false }
  );
}

export async function getAnnouncement(id: string): Promise<Announcement | null> {
  if (USE_MOCK) return fake(() => proto.announcement(id));
  if (!/^[\w-]{1,64}$/.test(id)) return null; // never let an address-bar value become another API path
  return authedGet<Announcement>(`/api/announcements/${id}`);
}

// ---- reports ---------------------------------------------------------------------------------

/** File a report on a thread. The server answers 409 when this member already has one open. */
export async function reportThread(threadId: string, reason: ReportReason): Promise<void> {
  if (USE_MOCK) return void (await fake(() => proto.report(threadId, reason)));
  await send("POST", `/api/threads/${threadId}/report`, { reason });
}

// ---- admin -----------------------------------------------------------------------------------
// Every call below needs an admin session; the backend refuses anyone else with 403. Each one
// answers with the changed row, so the screen never has to ask again.

export type ThreadEdit = { title: string; body: string; categorySlug: string; imageUrl?: string | null };

export async function adminEditThread(id: string, input: ThreadEdit): Promise<ThreadRow & { body: string }> {
  if (USE_MOCK) return fake(() => proto.editThread(id, input));
  return send("PUT", `/api/admin/threads/${id}`, input);
}

export async function adminPinThread(id: string, pinned: boolean): Promise<ThreadRow> {
  if (USE_MOCK) return fake(() => proto.pinThread(id, pinned));
  return send("PUT", `/api/admin/threads/${id}/pin`, { pinned });
}

export async function adminLockThread(id: string, locked: boolean): Promise<ThreadRow> {
  if (USE_MOCK) return fake(() => proto.lockThread(id, locked));
  return send("PUT", `/api/admin/threads/${id}/lock`, { locked });
}

/** The author deletes their own thread. The server refuses anyone else's. */
export async function deleteOwnThread(id: string): Promise<void> {
  if (USE_MOCK) return void (await fake(() => proto.deleteOwnThread(id)));
  await send("DELETE", `/api/threads/${id}`);
}

export async function adminDeleteThread(id: string): Promise<void> {
  if (USE_MOCK) return void (await fake(() => proto.deleteThread(id)));
  await send("DELETE", `/api/admin/threads/${id}`);
}

export async function adminRestoreThread(id: string): Promise<ThreadRow> {
  if (USE_MOCK) return fake(() => proto.restoreThread(id));
  return send("POST", `/api/admin/threads/${id}/restore`);
}

const emptyPage = <T,>(page: number): Paged<T> => ({ items: [], page, pageSize: 20, total: 0, hasMore: false });

export async function adminDeletedThreads(page = 1): Promise<Paged<ThreadRow>> {
  if (USE_MOCK) return fake(() => proto.deletedThreads(page));
  return (await authedGet<Paged<ThreadRow>>(`/api/admin/threads?deleted=true&page=${page}`)) ?? emptyPage(page);
}

export async function adminDeleteComment(id: string): Promise<void> {
  if (USE_MOCK) return void (await fake(() => proto.deleteComment(id)));
  await send("DELETE", `/api/admin/comments/${id}`);
}

export async function adminRestoreComment(id: string): Promise<Comment> {
  if (USE_MOCK) return fake(() => proto.restoreComment(id));
  return send("POST", `/api/admin/comments/${id}/restore`);
}

export async function adminReports(status: ReportStatus, page = 1): Promise<Paged<Report>> {
  if (USE_MOCK) return fake(() => proto.reports(status, page));
  return (await authedGet<Paged<Report>>(`/api/admin/reports?status=${status}&page=${page}`)) ?? emptyPage(page);
}

export async function adminResolveReport(id: string, action: "dismiss" | "delete_content"): Promise<Report> {
  if (USE_MOCK) return fake(() => proto.resolveReport(id, action));
  return send("PUT", `/api/admin/reports/${id}`, { action });
}

export async function adminMembers(q: string, page = 1): Promise<Paged<AdminMember>> {
  if (USE_MOCK) return fake(() => proto.members(q, page));
  const params = new URLSearchParams({ q, page: String(page) });
  return (await authedGet<Paged<AdminMember>>(`/api/admin/members?${params}`)) ?? emptyPage(page);
}

export async function adminSetMemberStatus(id: string, status: AdminMember["status"]): Promise<AdminMember> {
  if (USE_MOCK) return fake(() => proto.setMemberStatus(id, status));
  return send("PUT", `/api/admin/members/${id}/status`, { status });
}

export async function adminCategories(): Promise<AdminCategory[]> {
  if (USE_MOCK) return fake(() => proto.adminCategories());
  return (await authedGet<AdminCategory[]>("/api/admin/categories")) ?? [];
}

export async function adminCreateCategory(input: CategoryInput): Promise<AdminCategory> {
  if (USE_MOCK) return fake(() => proto.createCategory(input));
  return send("POST", "/api/admin/categories", input);
}

export async function adminUpdateCategory(id: string, input: CategoryInput): Promise<AdminCategory> {
  if (USE_MOCK) return fake(() => proto.updateCategory(id, input));
  return send("PUT", `/api/admin/categories/${id}`, input);
}

/** Delete an empty category. The server refuses one that still has threads, and How To. */
export async function adminDeleteCategory(id: string): Promise<void> {
  if (USE_MOCK) return void (await fake(() => proto.deleteCategory(id)));
  await send("DELETE", `/api/admin/categories/${id}`);
}

export async function adminOrderCategories(ids: string[]): Promise<AdminCategory[]> {
  if (USE_MOCK) return fake(() => proto.orderCategories(ids));
  return send("PUT", "/api/admin/categories/order", { ids });
}

export async function adminLog(page = 1, action = ""): Promise<Paged<LogEntry>> {
  if (USE_MOCK) return fake(() => proto.log(page, action));
  const params = new URLSearchParams({ page: String(page) });
  if (action) params.set("action", action);
  return (await authedGet<Paged<LogEntry>>(`/api/admin/log?${params}`)) ?? emptyPage(page);
}
