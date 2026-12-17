// A stand-in for the forum backend's admin work, used only when NEXT_PUBLIC_USE_MOCK=true.
// It runs in the browser and keeps its data in this browser's storage, so the admin prototype can be
// clicked through end to end before the real endpoints exist. Each function answers the way the
// matching endpoint in the admin backend plan will. Nothing here is used against the real backend.

import * as mock from "./mock";
import type { ThreadChange } from "./live";
import type {
  AdminCategory,
  AdminMember,
  Announcement,
  Author,
  Category,
  CategoryInput,
  Comment,
  LogEntry,
  Paged,
  Report,
  ReportReason,
  ReportStatus,
  Role,
  ThreadDetail,
  ThreadPage,
  ThreadQuery,
  ThreadRow,
} from "./types";

const KEY = "forum_prototype_v1";
const PAGE_SIZE = 20;

/** The code the prototype "emails" to an admin. */
export const DEMO_CODE = "123456";
export const DEMO_ADMIN_EMAIL = "admin@auditprorx.com";

type Session = { id: string; email: string; isAdmin: boolean; username: string; role: Role; favoriteCategoryIds: string[] };

type State = {
  session: Session | null;
  otp: { token: string; email: string; sentAt: number; tries: number } | null;
  threads: ThreadDetail[]; // threads that exist only here: How To posts and anything posted in the prototype
  comments: Record<string, Comment[]>; // thread id -> comments added in the prototype
  changes: Record<string, ThreadChange>; // admin changes, by thread id
  removedComments: Record<string, true>;
  reports: Report[];
  members: AdminMember[];
  categories: AdminCategory[];
  log: LogEntry[];
};

const fail = (status: number, message: string) => Object.assign(new Error(message), { status });
const id = () => crypto.randomUUID();
const now = () => new Date().toISOString();
const ago = (days: number, hours = 0) => new Date(Date.now() - (days * 24 + hours) * 3600_000).toISOString();

// ---- sample data -----------------------------------------------------------------------------

const ADMIN_AUTHOR: Author = { username: "auditprorx_admin", role: "other", verified: true, admin: true };
const HOW_TO = { slug: "how-to", name: "How To" };

function seed(): State {
  const categories: AdminCategory[] = [
    ...mock.categories().map((c) => ({ ...c, membersOnly: false, adminPostOnly: false })),
    {
      id: "c-how-to",
      slug: "how-to",
      name: "How To",
      description: "Step-by-step guides from the AuditProRx team.",
      threadCount: 0,
      membersOnly: true,
      adminPostOnly: true,
    },
  ];

  const howTo = (
    n: number,
    title: string,
    body: string,
    days: number,
    views: number,
    score: number,
    comments: Comment[],
    isPinned = false,
  ): ThreadDetail => ({
    thread: {
      id: `howto-${n}`,
      title,
      body,
      excerpt: excerptOf(body),
      category: HOW_TO,
      author: ADMIN_AUTHOR,
      isPinned,
      isLocked: false,
      viewCount: views,
      commentCount: comments.length,
      likeCount: score,
      createdAt: ago(days),
      lastActivityAt: comments.at(-1)?.createdAt ?? ago(days),
    },
    comments,
  });

  const threads: ThreadDetail[] = [
    howTo(
      1,
      "How to answer a desk audit letter in five steps",
      "<p>A short checklist for a first desk audit.</p><p>1. Read the claim list and note the audit window.<br>2. Pull the invoice-to-dispense report for that window.<br>3. Attach the line-item invoices it references.<br>4. Add a cover sheet with your NCPDP, NPI, and contact.<br>5. Send before the due date and keep the confirmation.</p>",
      30,
      340,
      18,
      [
        {
          id: "howto-1-c1",
          author: { username: "pharmd_ohio", role: "pharmacist", verified: true },
          body: "<p>Step 3 is the one that saves you. Summaries get sent back.</p>",
          likeCount: 5,
          createdAt: ago(28),
        },
      ],
      true,
    ),
    howTo(
      2,
      "How to read a reject code before calling the help desk",
      "<p>Most rejects tell you what to fix. Check the code, then the message text, then the plan's payer sheet.</p><p>The common ones: 70 (not covered), 75 (prior auth), 76 (plan limits), 79 (refill too soon), 88 (DUR).</p>",
      34,
      205,
      11,
      [
        {
          id: "howto-2-c1",
          author: { username: "techlife22", role: "technician", verified: false },
          body: "<p>Printing this for the bench. Thank you.</p>",
          likeCount: 2,
          createdAt: ago(32),
        },
      ],
    ),
  ];

  const member = (
    n: number,
    username: string,
    role: Role,
    days: number,
    threadCount: number,
    commentCount: number,
    extra: Partial<AdminMember> = {},
  ): AdminMember => ({
    id: `member-${n}`,
    username,
    role,
    admin: false,
    status: "active",
    joinedAt: ago(days),
    threadCount,
    commentCount,
    ...extra,
  });

  const members: AdminMember[] = [
    member(1, "auditprorx_admin", "other", 60, 2, 4, { admin: true }),
    member(2, "rxowner_nj", "owner", 52, 6, 14),
    member(3, "pharmd_ohio", "pharmacist", 49, 4, 22),
    member(4, "techlife22", "technician", 41, 3, 9),
    member(5, "consult_mike", "consultant", 38, 1, 17),
    member(6, "Anonymous_482913", "pharmacist", 20, 1, 2),
    member(7, "best_rx_deals", "other", 6, 3, 0, { status: "inactive" }),
    member(8, "student_pharm26", "student", 3, 0, 1),
  ];

  const titleOf = (threadId: string) => mock.thread(threadId)?.thread.title ?? "Thread";
  const report = (n: number, threadId: string, reason: ReportReason, reporter: string, hours: number): Report => ({
    id: `report-${n}`,
    threadId,
    threadTitle: titleOf(threadId),
    reason,
    reporter,
    openCount: 1,
    status: "open",
    createdAt: ago(0, hours),
  });
  const firstIds = mock.threads({ tab: "latest", page: 1 }).items.map((t) => t.id);
  const reports: Report[] = [
    report(1, firstIds[1] ?? "t1", "phi", "pharmd_ohio", 3),
    report(2, firstIds[1] ?? "t1", "phi", "techlife22", 5),
    report(3, firstIds[3] ?? "t1", "spam", "rxowner_nj", 26),
  ];

  const entry = (
    n: number,
    action: string,
    targetType: LogEntry["targetType"],
    detail: Record<string, string>,
    days: number,
  ): LogEntry => ({ id: `log-${n}`, admin: "auditprorx_admin", action, targetType, targetId: `seed-${n}`, detail, createdAt: ago(days) });
  const log: LogEntry[] = [
    entry(1, "member.block", "member", { username: "best_rx_deals" }, 5),
    entry(2, "thread.pin", "thread", { title: threads[0].thread.title }, 30),
    entry(3, "thread.create", "thread", { title: threads[0].thread.title, category: "How To" }, 30),
    entry(4, "thread.create", "thread", { title: threads[1].thread.title, category: "How To" }, 34),
    entry(5, "category.create", "category", { name: "How To" }, 35),
  ];

  return { session: null, otp: null, threads, comments: {}, changes: {}, removedComments: {}, reports: withCounts(reports), members, categories, log };
}

const ANNOUNCEMENTS: Announcement[] = [
  {
    id: "news-1",
    title: "Member sign-in is here: post, comment, and save threads",
    category: "Product update",
    content:
      "<p>You can now sign in with your AuditProRx account or with Google.</p><p>Pick a username once, then post questions, reply to others, and save threads to read later.</p>",
    excerpt: "",
    createdAt: ago(26),
    updatedAt: ago(26),
  },
  {
    id: "news-2",
    title: "Payer lookup now covers more Medicaid managed care plans",
    category: "Product update",
    content:
      "<p>The BIN, PCN, and Group lookup on the home page has been updated with more Medicaid managed care plans across several states.</p><p>If a plan you bill is missing, tell us and we will add it.</p>",
    excerpt: "",
    createdAt: ago(37),
    updatedAt: ago(36),
  },
  {
    id: "news-3",
    title: "Scheduled maintenance on Sunday, 2:00 to 4:00 AM Eastern",
    category: "Maintenance",
    content:
      "<p>AuditProRx will be unavailable for about two hours while we upgrade the database. Reports that are running will restart on their own afterwards.</p>",
    excerpt: "",
    createdAt: ago(44),
    updatedAt: ago(44),
  },
  {
    id: "news-4",
    title: "New: invoice-to-dispense report by audit window",
    category: "New feature",
    content:
      "<p>Pick the audit window from the letter and the report lists every invoice that covers the claims in it, ready to attach to your response.</p><ul><li>Works for all connected wholesalers.</li><li>Exports to PDF and Excel.</li></ul>",
    excerpt: "",
    createdAt: ago(58),
    updatedAt: ago(58),
  },
].map((a) => ({ ...a, excerpt: excerptOf(a.content) }));

// ---- storage ---------------------------------------------------------------------------------

let state: State | null = null;

function load(): State {
  if (state) return state;
  try {
    const raw = window.localStorage.getItem(KEY);
    if (raw) return (state = JSON.parse(raw) as State);
  } catch {
    // unreadable or blocked storage: start from the sample data
  }
  return (state = seed());
}

function save() {
  try {
    window.localStorage.setItem(KEY, JSON.stringify(state));
  } catch {
    // storage blocked: the prototype still works until the page is reloaded
  }
}

/** Put the prototype back to its sample data (keeps nobody signed in). */
export function reset() {
  state = seed();
  save();
}

// ---- helpers ---------------------------------------------------------------------------------

function excerptOf(html: string, max = 180) {
  const text = html.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
  return text.length > max ? `${text.slice(0, max).trimEnd()}…` : text;
}

function paged<T>(rows: T[], page = 1): Paged<T> {
  const start = (page - 1) * PAGE_SIZE;
  return { items: rows.slice(start, start + PAGE_SIZE), page, pageSize: PAGE_SIZE, total: rows.length, hasMore: start + PAGE_SIZE < rows.length };
}

function withCounts(reports: Report[]): Report[] {
  return reports.map((r) => ({
    ...r,
    openCount: reports.filter((x) => x.threadId === r.threadId && x.status === "open").length,
  }));
}

function requireMember(): Session {
  const s = load().session;
  if (!s) throw fail(401, "Sign in required");
  return s;
}

function requireAdmin(): Session {
  const s = requireMember();
  if (!s.isAdmin) throw fail(403, "Admins only");
  return s;
}

function record(action: string, targetType: LogEntry["targetType"], targetId: string, detail: Record<string, string> = {}) {
  const s = load();
  s.log.unshift({ id: id(), admin: s.session?.username ?? "admin", action, targetType, targetId, detail, createdAt: now() });
}

function authorOf(s: Session): Author {
  return { username: s.username, role: s.role, verified: true, admin: s.isAdmin };
}

/** Every sample thread from lib/mock.ts, in full. */
function staticThreads(): ThreadDetail[] {
  const out: ThreadDetail[] = [];
  for (let page = 1; page <= 50; page++) {
    const list = mock.threads({ tab: "latest", page });
    for (const row of list.items) {
      const detail = mock.thread(row.id);
      if (detail) out.push(detail);
    }
    if (!list.hasMore) break;
  }
  return out;
}

/** One thread as the backend would return it: admin changes applied, comments added and removed. */
function resolve(detail: ThreadDetail): ThreadDetail & { deleted: boolean } {
  const s = load();
  const change = s.changes[detail.thread.id] ?? {};
  const comments = [...detail.comments, ...(s.comments[detail.thread.id] ?? [])].filter((c) => !s.removedComments[c.id]);
  const { deleted, ...fields } = change;
  return {
    thread: {
      ...detail.thread,
      ...fields,
      commentCount: comments.length,
      lastActivityAt: comments.reduce((latest, c) => (c.createdAt > latest ? c.createdAt : latest), detail.thread.lastActivityAt),
    },
    comments,
    deleted: !!deleted,
  };
}

function everyThread() {
  return [...load().threads, ...staticThreads()].map(resolve);
}

function find(threadId: string) {
  return everyThread().find((t) => t.thread.id === threadId) ?? null;
}

function isMembersOnly(slug: string) {
  return !!load().categories.find((c) => c.slug === slug)?.membersOnly;
}

function change(threadId: string, fields: ThreadChange): ThreadRow {
  const s = load();
  if (!find(threadId)) throw fail(404, "Thread not found");
  s.changes[threadId] = { ...s.changes[threadId], ...fields };
  return find(threadId)!.thread;
}

// ---- what the browser needs on load ----------------------------------------------------------

/** Everything the screens lay over the server-rendered sample pages. */
export function overlay() {
  const s = load();
  const mine = s.threads
    .map(resolve)
    .filter((t) => !t.deleted && !isMembersOnly(t.thread.category.slug))
    .map((t) => t.thread as ThreadRow);
  return { changes: s.changes, removedComments: s.removedComments, comments: s.comments, publicThreads: mine };
}

// ---- sign-in ---------------------------------------------------------------------------------

export function me() {
  const s = load().session;
  if (!s) return null;
  return {
    id: s.id,
    email: s.email,
    verified: true,
    unread: 0,
    isAdmin: s.isAdmin,
    profile: { username: s.username, role: s.role, favoriteCategoryIds: s.favoriteCategoryIds },
  };
}

const looksLikeAdmin = (email: string) => /admin/i.test(email.split("@")[0] ?? "");

export function login(email: string) {
  const s = load();
  if (looksLikeAdmin(email)) {
    // An admin account: the password step sets no session, a code is "emailed" instead.
    s.otp = { token: id(), email, sentAt: Date.now(), tries: 0 };
    save();
    return { otpRequired: true as const, otpToken: s.otp.token };
  }
  s.session = { id: "member-2", email, isAdmin: false, username: "rxowner_nj", role: "owner", favoriteCategoryIds: [] };
  save();
  return { user: { id: s.session.id, hasProfile: true } };
}

export function google() {
  const s = load();
  s.session = { id: "member-3", email: "pharmd.ohio@gmail.com", isAdmin: false, username: "pharmd_ohio", role: "pharmacist", favoriteCategoryIds: [] };
  save();
  return { user: { id: s.session.id, hasProfile: true } };
}

export function verifyOtp(token: string, code: string) {
  const s = load();
  const otp = s.otp;
  if (!otp || otp.token !== token || Date.now() - otp.sentAt > 10 * 60_000) throw fail(400, "This code has expired. Request a new one.");
  if (code !== DEMO_CODE) {
    otp.tries += 1;
    if (otp.tries >= 5) {
      s.otp = { ...otp, sentAt: 0 }; // void: a new code must be requested
      save();
      throw fail(400, "Too many wrong tries. Request a new code.");
    }
    save();
    throw fail(400, `That code is not right. ${5 - otp.tries} ${5 - otp.tries === 1 ? "try" : "tries"} left.`);
  }
  const existing = s.members.find((m) => m.admin);
  s.session = {
    id: existing?.id ?? "member-1",
    email: otp.email,
    isAdmin: true,
    username: existing?.username ?? "auditprorx_admin", // the default name, given without a username screen
    role: "other",
    favoriteCategoryIds: [],
  };
  s.otp = null;
  record("admin.signin", "admin", s.session.id);
  save();
  return { user: { id: s.session.id, hasProfile: true } };
}

export function resendOtp(token: string) {
  const s = load();
  if (!s.otp || s.otp.token !== token) throw fail(400, "Start the sign-in again.");
  if (Date.now() - s.otp.sentAt < 60_000) throw fail(429, "Wait a minute before asking for another code.");
  s.otp = { ...s.otp, sentAt: Date.now(), tries: 0 };
  save();
  return { ok: true };
}

export function logout() {
  load().session = null;
  save();
}

export function saveProfile(username: string, role: string, favoriteCategoryIds: string[]) {
  const s = load();
  const session = requireMember();
  const taken = s.members.some((m) => m.username.toLowerCase() === username.toLowerCase() && m.id !== session.id);
  if (taken) throw fail(409, "That username is taken.");
  const mine = s.members.find((m) => m.id === session.id);
  if (mine) mine.username = username;
  s.session = { ...session, username, role: session.isAdmin ? session.role : (role as Role), favoriteCategoryIds };
  save();
}

// ---- categories, threads, comments -----------------------------------------------------------

function countThreads(slug: string) {
  return everyThread().filter((t) => !t.deleted && t.thread.category.slug === slug).length;
}

/** The category list for whoever is looking: members also get the members-only ones. */
export function categories(): Category[] {
  const s = load();
  return s.categories.filter((c) => s.session || !c.membersOnly).map((c) => ({ ...c, threadCount: countThreads(c.slug) }));
}

export function threads(query: ThreadQuery): ThreadPage {
  const s = load();
  let rows = everyThread()
    .filter((t) => !t.deleted && (s.session || !isMembersOnly(t.thread.category.slug)))
    .map((t) => t.thread as ThreadRow);
  if (query.category) rows = rows.filter((r) => r.category.slug === query.category);
  if (query.tab === "top") rows.sort((a, b) => b.likeCount + b.commentCount + b.viewCount - (a.likeCount + a.commentCount + a.viewCount));
  else if (query.tab === "unanswered") rows = rows.filter((r) => r.commentCount === 0).sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  else rows.sort((a, b) => Number(b.isPinned) - Number(a.isPinned) || b.lastActivityAt.localeCompare(a.lastActivityAt));
  const size = 8;
  const start = (query.page - 1) * size;
  return { items: rows.slice(start, start + size), page: query.page, pageSize: size, total: rows.length, hasMore: start + size < rows.length };
}

export function thread(threadId: string): ThreadDetail | null {
  const t = find(threadId);
  if (!t || t.deleted) return null;
  if (isMembersOnly(t.thread.category.slug) && !load().session) return null;
  return { thread: t.thread, comments: t.comments };
}

export function comments(threadId: string): Comment[] {
  return thread(threadId)?.comments ?? [];
}

export function createThread(categorySlug: string, title: string, body: string, imageUrl?: string) {
  const s = load();
  const session = requireMember();
  const category = s.categories.find((c) => c.slug === categorySlug);
  if (!category) throw fail(400, "Unknown category");
  if (category.adminPostOnly && !session.isAdmin) throw fail(403, "Only admins can post in this category.");
  const created = now();
  const row: ThreadDetail = {
    thread: {
      id: id(),
      title: title.trim(),
      body,
      excerpt: excerptOf(body),
      imageUrl,
      category: { slug: category.slug, name: category.name },
      author: authorOf(session),
      isPinned: false,
      isLocked: false,
      viewCount: 0,
      commentCount: 0,
      likeCount: 0,
      createdAt: created,
      lastActivityAt: created,
    },
    comments: [],
  };
  s.threads.unshift(row);
  if (category.adminPostOnly) record("thread.create", "thread", row.thread.id, { title: row.thread.title, category: category.name });
  save();
  return { id: row.thread.id };
}

export function addComment(threadId: string, body: string) {
  const s = load();
  const session = requireMember();
  const t = find(threadId);
  if (!t || t.deleted) throw fail(404, "Thread not found");
  if (t.thread.isLocked) throw fail(403, "This thread is locked.");
  const comment: Comment = { id: id(), author: authorOf(session), body, likeCount: 0, createdAt: now() };
  s.comments[threadId] = [...(s.comments[threadId] ?? []), comment];
  save();
  return { id: comment.id, createdAt: comment.createdAt };
}

export function scoreOf(threadId: string) {
  return find(threadId)?.thread.likeCount ?? 0;
}

// ---- reports ---------------------------------------------------------------------------------

export function report(threadId: string, reason: ReportReason) {
  const s = load();
  const session = requireMember();
  const t = find(threadId);
  if (!t || t.deleted) throw fail(404, "Thread not found");
  if (s.reports.some((r) => r.threadId === threadId && r.reporter === session.username && r.status === "open")) {
    throw fail(409, "You have already reported this thread.");
  }
  s.reports.unshift({ id: id(), threadId, threadTitle: t.thread.title, reason, reporter: session.username, openCount: 1, status: "open", createdAt: now() });
  s.reports = withCounts(s.reports);
  save();
  return { ok: true };
}

export function reports(status: ReportStatus, page = 1): Paged<Report> {
  requireAdmin();
  return paged(load().reports.filter((r) => r.status === status), page);
}

export function resolveReport(reportId: string, action: "dismiss" | "delete_content"): Report {
  requireAdmin();
  const s = load();
  const target = s.reports.find((r) => r.id === reportId);
  if (!target) throw fail(404, "Report not found");
  if (action === "dismiss") {
    target.status = "dismissed";
    record("report.dismiss", "report", target.id, { title: target.threadTitle, reason: target.reason });
  } else {
    removeThread(target.threadId); // also closes every open report on the thread
    record("report.action", "report", target.id, { title: target.threadTitle, reason: target.reason });
  }
  s.reports = withCounts(s.reports);
  save();
  return s.reports.find((r) => r.id === reportId)!;
}

// ---- thread and comment moderation -----------------------------------------------------------

function removeThread(threadId: string) {
  const s = load();
  const t = find(threadId);
  if (!t) throw fail(404, "Thread not found");
  if (t.deleted) return;
  s.changes[threadId] = { ...s.changes[threadId], deleted: true };
  for (const r of s.reports) if (r.threadId === threadId && r.status === "open") r.status = "actioned";
  s.reports = withCounts(s.reports);
  record("thread.delete", "thread", threadId, { title: t.thread.title, author: t.thread.author.username });
}

export function deleteThread(threadId: string) {
  requireAdmin();
  removeThread(threadId);
  save();
  return { ok: true };
}

/** A member deletes their own thread. Reports stay open and nothing is logged, as on the server. */
export function deleteOwnThread(threadId: string) {
  const session = requireMember();
  const t = find(threadId);
  if (!t || t.deleted || t.thread.author.username !== session.username) throw fail(404, "Thread not found");
  const s = load();
  s.changes[threadId] = { ...s.changes[threadId], deleted: true };
  save();
  return { ok: true };
}

export function restoreThread(threadId: string): ThreadRow {
  requireAdmin();
  const t = find(threadId);
  if (!t) throw fail(404, "Thread not found");
  const row = change(threadId, { deleted: false });
  if (t.deleted) record("thread.restore", "thread", threadId, { title: row.title, author: row.author.username });
  save();
  return row;
}

export function deletedThreads(page = 1): Paged<ThreadRow> {
  requireAdmin();
  return paged(everyThread().filter((t) => t.deleted).map((t) => t.thread as ThreadRow), page);
}

export function pinThread(threadId: string, pinned: boolean): ThreadRow {
  requireAdmin();
  const before = find(threadId);
  const row = change(threadId, { isPinned: pinned });
  if (before && before.thread.isPinned !== pinned) record(pinned ? "thread.pin" : "thread.unpin", "thread", threadId, { title: row.title });
  save();
  return row;
}

export function lockThread(threadId: string, locked: boolean): ThreadRow {
  requireAdmin();
  const before = find(threadId);
  const row = change(threadId, { isLocked: locked });
  if (before && before.thread.isLocked !== locked) record(locked ? "thread.lock" : "thread.unlock", "thread", threadId, { title: row.title });
  save();
  return row;
}

export function editThread(
  threadId: string,
  input: { title: string; body: string; categorySlug: string; imageUrl?: string | null },
): ThreadRow & { body: string } {
  requireAdmin();
  const s = load();
  const before = find(threadId);
  if (!before) throw fail(404, "Thread not found");
  const category = s.categories.find((c) => c.slug === input.categorySlug);
  if (!category) throw fail(400, "Unknown category");
  const changed = [
    before.thread.title !== input.title.trim() && "title",
    before.thread.body !== input.body && "body",
    before.thread.category.slug !== category.slug && "category",
    (before.thread.imageUrl ?? null) !== (input.imageUrl ?? null) && "image",
  ].filter(Boolean) as string[];
  const row = change(threadId, {
    title: input.title.trim(),
    body: input.body,
    excerpt: excerptOf(input.body),
    category: { slug: category.slug, name: category.name },
    imageUrl: input.imageUrl ?? undefined,
    editedAt: now(),
  });
  record("thread.edit", "thread", threadId, { title: row.title, ...(changed.includes("title") && { was: before.thread.title }), changed: changed.join(", ") || "nothing" });
  save();
  return { ...row, body: input.body };
}

function findComment(commentId: string) {
  const s = load();
  for (const detail of [...s.threads, ...staticThreads()]) {
    const all = [...detail.comments, ...(s.comments[detail.thread.id] ?? [])];
    const comment = all.find((c) => c.id === commentId);
    if (comment) return { comment, thread: detail.thread };
  }
  return null;
}

export function deleteComment(commentId: string) {
  requireAdmin();
  const s = load();
  const found = findComment(commentId);
  if (!found) throw fail(404, "Comment not found");
  if (!s.removedComments[commentId]) {
    s.removedComments[commentId] = true;
    record("comment.delete", "comment", commentId, {
      title: found.thread.title,
      author: found.comment.author.username,
      text: excerptOf(found.comment.body, 120),
    });
  }
  save();
  return { ok: true };
}

export function restoreComment(commentId: string): Comment {
  requireAdmin();
  const s = load();
  const found = findComment(commentId);
  if (!found) throw fail(404, "Comment not found");
  if (s.removedComments[commentId]) {
    delete s.removedComments[commentId];
    record("comment.restore", "comment", commentId, {
      title: found.thread.title,
      author: found.comment.author.username,
      text: excerptOf(found.comment.body, 120),
    });
  }
  save();
  return found.comment;
}

// ---- members ---------------------------------------------------------------------------------

export function members(q: string, page = 1): Paged<AdminMember> {
  requireAdmin();
  const needle = q.trim().toLowerCase();
  return paged(load().members.filter((m) => !needle || m.username.toLowerCase().includes(needle)), page);
}

export function setMemberStatus(memberId: string, status: AdminMember["status"]): AdminMember {
  const session = requireAdmin();
  const member = load().members.find((m) => m.id === memberId);
  if (!member) throw fail(404, "Member not found");
  if (member.id === session.id) throw fail(400, "You cannot block yourself.");
  if (member.admin) throw fail(400, "An admin cannot be blocked.");
  if (member.status !== status) {
    member.status = status;
    record(status === "inactive" ? "member.block" : "member.unblock", "member", member.id, { username: member.username });
  }
  save();
  return member;
}

// ---- categories (admin) ----------------------------------------------------------------------

export function adminCategories(): AdminCategory[] {
  requireAdmin();
  return load().categories.map((c) => ({ ...c, threadCount: countThreads(c.slug) }));
}

const slugify = (name: string) =>
  name
    .toLowerCase()
    .replace(/&/g, " and ")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");

export function createCategory(input: CategoryInput): AdminCategory {
  requireAdmin();
  const s = load();
  const name = input.name.trim();
  const slug = slugify(name);
  if (!slug) throw fail(400, "Give the category a name.");
  if (s.categories.some((c) => c.slug === slug || c.name.toLowerCase() === name.toLowerCase())) throw fail(409, "A category with that name already exists.");
  const category: AdminCategory = { id: id(), slug, name, description: input.description.trim(), threadCount: 0, membersOnly: input.membersOnly, adminPostOnly: input.adminPostOnly };
  s.categories.push(category);
  record("category.create", "category", category.id, { name });
  save();
  return category;
}

export function updateCategory(categoryId: string, input: CategoryInput): AdminCategory {
  requireAdmin();
  const s = load();
  const category = s.categories.find((c) => c.id === categoryId);
  if (!category) throw fail(404, "Category not found");
  const name = input.name.trim();
  if (!name) throw fail(400, "Give the category a name.");
  if (s.categories.some((c) => c.id !== categoryId && c.name.toLowerCase() === name.toLowerCase())) throw fail(409, "A category with that name already exists.");
  const changed = [
    category.name !== name && "name",
    category.description !== input.description.trim() && "description",
    category.membersOnly !== input.membersOnly && "members only",
    category.adminPostOnly !== input.adminPostOnly && "admins post only",
  ].filter(Boolean) as string[];
  if (changed.length === 0) return { ...category, threadCount: countThreads(category.slug) };
  if (category.name !== name) {
    // Threads carry the category name with them, so a rename has to reach the ones kept here.
    for (const t of s.threads) if (t.thread.category.slug === category.slug) t.thread.category = { slug: category.slug, name };
  }
  Object.assign(category, { name, description: input.description.trim(), membersOnly: input.membersOnly, adminPostOnly: input.adminPostOnly });
  record("category.update", "category", category.id, { name, changed: changed.join(", ") });
  save();
  return { ...category, threadCount: countThreads(category.slug) };
}

export function deleteCategory(categoryId: string) {
  requireAdmin();
  const s = load();
  const category = s.categories.find((c) => c.id === categoryId);
  if (!category) throw fail(404, "Category not found");
  if (category.slug === "how-to") throw fail(400, "How To cannot be deleted.");
  const count = countThreads(category.slug);
  if (count > 0) throw fail(409, `Move its ${count} ${count === 1 ? "thread" : "threads"} to another category first.`);
  s.categories = s.categories.filter((c) => c.id !== categoryId);
  record("category.delete", "category", categoryId, { name: category.name });
  save();
  return { ok: true };
}

export function orderCategories(ids: string[]): AdminCategory[] {
  requireAdmin();
  const s = load();
  const before = s.categories.map((c) => c.id).join();
  s.categories = [...s.categories].sort((a, b) => ids.indexOf(a.id) - ids.indexOf(b.id));
  if (before !== s.categories.map((c) => c.id).join()) record("category.reorder", "category", ids[0] ?? "", { order: s.categories.map((c) => c.name).join(", ") });
  save();
  return adminCategories();
}

// ---- activity log ----------------------------------------------------------------------------

export function log(page = 1, action = ""): Paged<LogEntry> {
  requireAdmin();
  return paged(load().log.filter((e) => !action || e.action.startsWith(action)), page);
}

// ---- announcements ---------------------------------------------------------------------------

export function announcements(page = 1): Paged<Announcement> {
  requireMember();
  return paged(ANNOUNCEMENTS.map(({ content: _content, ...rest }) => { void _content; return rest; }), page);
}

export function announcement(announcementId: string): Announcement | null {
  requireMember();
  return ANNOUNCEMENTS.find((a) => a.id === announcementId) ?? null;
}
