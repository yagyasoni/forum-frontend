"use client";

// Member state and actions, backed by the forum-backend API.
// Every action follows the same pattern: change the shared copy in lib/live.ts first so the
// screen updates at once, send ONE request, then keep the server's answer or undo on failure.
// Nothing here reloads a page or refetches a list after an action.

import { useEffect, type ReactNode } from "react";
import {
  IS_MOCK,
  deleteOwnThread,
  getMe,
  getMemberCategories,
  getMeNotifications,
  getMePosts,
  getMeSaved,
  likeComment,
  postComment,
  postThread,
  putProfile,
  putSave,
  signOut as apiSignOut,
} from "./api";
import { overlay as prototypeOverlay } from "./admin-mock";
import {
  NO_COMMENTS,
  NO_THREADS,
  addedComments,
  changeThread,
  createStore,
  createdThreads,
  likes,
  memberLikes,
  memberVotes,
  myThreads,
  notifications,
  removedComments,
  resetMemberData,
  savedThreads,
  threadChanges,
  useStore,
  type LikeState,
  type NotificationItem,
} from "./live";
import type { Category, Comment, Role, ThreadRow } from "./types";
import { textToHtml } from "./utils";
import { clearLocalVotes, type VoteValue } from "./votes";

export type Profile = { username: string; role: Role; favoriteCategoryIds: string[] };
export type Member = { email: string; verified: boolean; isAdmin: boolean; profile: Profile };
export type Notification = NotificationItem;

// ---- session ---------------------------------------------------------------------------------

const session = createStore<{ member: Member | null; loading: boolean }>({ member: null, loading: true });

// Each session check gets a number; only the newest one is allowed to write its answer. Without
// this, a slow check started at page load could arrive after a sign-in or sign-out and undo it.
let latestCheck = 0;

/** Ask the server who is signed in. Called once on page load and again after a sign-in. */
async function loadMember() {
  const check = ++latestCheck;
  let member: Member | null = null;
  let unread = 0;
  let votes: Record<string, VoteValue> | null = null;
  let liked: string[] | null = null;
  try {
    const raw = await getMe();
    if (raw?.profile) {
      member = {
        email: raw.email,
        verified: raw.verified,
        isAdmin: !!raw.isAdmin,
        profile: {
          username: raw.profile.username,
          role: raw.profile.role as Role,
          favoriteCategoryIds: raw.profile.favoriteCategoryIds ?? [],
        },
      };
      unread = raw.unread ?? 0;
      votes = raw.votes ?? null;
      liked = raw.likedComments ?? null;
    }
  } catch {
    // not reachable or not signed in: treat as a visitor
  }
  if (check !== latestCheck) return; // a newer check, or a sign-out, has taken over
  if (session.get().member?.email !== member?.email) {
    resetMemberData(); // a different person
    memberCategories.set(null);
  }
  if (IS_MOCK) loadPrototype();
  notifications.update((n) => ({ ...n, unread }));
  if (votes) {
    // The server knows this member's votes (votes cast before signing in were moved to the
    // account at sign-in), so the arrows follow the account and the device copy is retired.
    memberVotes.set(votes);
    clearLocalVotes();
  }
  if (liked) memberLikes.set(Object.fromEntries(liked.map((commentId) => [commentId, true as const])));
  session.set({ member, loading: false });
}

/**
 * Prototype only. The sample pages are rendered without knowing what was changed in this browser,
 * so what the stand-in backend remembers (admin changes, comments, posts) is laid over them here.
 */
function loadPrototype() {
  const saved = prototypeOverlay();
  threadChanges.set(saved.changes);
  removedComments.set(saved.removedComments);
  addedComments.set(saved.comments);
  createdThreads.set(saved.publicThreads);
}

/** Wraps the app once in layout.tsx and loads the session. */
export function MemberProvider({ children }: { children: ReactNode }) {
  useEffect(() => {
    loadMember();
  }, []);
  return <>{children}</>;
}

/** The signed-in member, or null for a visitor. */
export function useMember(): Member | null {
  return useStore(session, (s) => s.member, null);
}

/** True until the first session check has answered. */
export function useMemberLoading(): boolean {
  return useStore(session, (s) => s.loading, true);
}

/** Returns a function that re-reads the session. Call it after a successful sign-in. */
export function useMemberRefresh(): () => void {
  return loadMember;
}

/** No longer used directly — sign-in now goes through the API. Kept for compatibility. */
export function signIn(_email: string, _profile: Profile): void {
  void _email;
  void _profile;
}

/** No longer used — returning member profiles come from GET /api/me. */
export function findProfile(_email: string): Profile | null {
  void _email;
  return null;
}

/** Sign out the current member. */
export async function signOut(): Promise<void> {
  await apiSignOut();
  latestCheck++; // any session check still on its way must not sign the member back in
  resetMemberData();
  memberCategories.set(null);
  clearLocalVotes(); // the arrows shown were this member's votes
  session.set({ member: null, loading: false });
  if (IS_MOCK) loadPrototype();
}

// ---- categories ------------------------------------------------------------------------------

// The site's server lists categories without knowing who is reading, so it only has the public
// ones. A member's browser asks again with their login and also gets the members-only ones (How To).
const memberCategories = createStore<Category[] | null>(null);
let categoriesRequest: Promise<void> | null = null;

/** Read the member's category list again. Called after an admin changes a category. */
export function refreshCategories(): Promise<void> {
  categoriesRequest ??= getMemberCategories()
    .then((list) => memberCategories.set(list))
    .catch(() => {})
    .finally(() => {
      categoriesRequest = null;
    });
  return categoriesRequest;
}

/** The categories to show: the server's public list for visitors, the member's own list once it has loaded. */
export function useCategories(fromServer: Category[]): Category[] {
  const member = useMember();
  const mine = useStore(memberCategories, (v) => v, null);
  const personal = !!member || IS_MOCK; // the prototype keeps its categories in the browser for everyone
  useEffect(() => {
    if (personal && memberCategories.get() === null) refreshCategories();
  }, [personal, member]);
  return personal && mine ? mine : fromServer;
}

// ---- saved threads ---------------------------------------------------------------------------

let savedRequest: Promise<void> | null = null;

function loadSaved() {
  if (savedThreads.get() !== null || savedRequest) return;
  savedRequest = getMeSaved()
    .then((list) => savedThreads.set(list))
    .catch(() => savedThreads.set([]))
    .finally(() => {
      savedRequest = null;
    });
}

/** The member's saved threads. Loaded once, then kept current by toggleSaved. */
export function useSaved(): ThreadRow[] {
  const member = useMember();
  const list = useStore(savedThreads, (v) => v, null);
  useEffect(() => {
    if (member) loadSaved();
  }, [member]);
  return member && list ? list : NO_THREADS;
}

/** Save or unsave a thread. The button and the Saved page change at once. */
export function toggleSaved(thread: ThreadRow, isSaved: boolean): void {
  const before = savedThreads.get();
  const list = before ?? [];
  savedThreads.set(isSaved ? list.filter((t) => t.id !== thread.id) : [thread, ...list.filter((t) => t.id !== thread.id)]);
  putSave(thread.id, !isSaved).catch(() => savedThreads.set(before)); // the server refused: put it back
}

// ---- posts -----------------------------------------------------------------------------------

let postsRequest: Promise<void> | null = null;

function loadPosts() {
  if (myThreads.get() !== null || postsRequest) return;
  postsRequest = getMePosts()
    .then((list) => {
      // Keep anything posted while the list was loading.
      const known = new Set(list.map((t) => t.id));
      myThreads.set([...createdThreads.get().filter((t) => !known.has(t.id)), ...list]);
    })
    .catch(() => myThreads.set(createdThreads.get()))
    .finally(() => {
      postsRequest = null;
    });
}

/** The member's own threads. Loaded once, then kept current by createPost. */
export function usePosts(): ThreadRow[] {
  const member = useMember();
  const list = useStore(myThreads, (v) => v, null);
  useEffect(() => {
    if (member) loadPosts();
  }, [member]);
  return member && list ? list : NO_THREADS;
}

/** Delete one of the member's own threads. It leaves every list once the server has accepted it. */
export async function deletePost(threadId: string): Promise<void> {
  try {
    await deleteOwnThread(threadId);
  } catch (err) {
    // 404: it is already gone, for example deleted in another tab.
    if ((err as { status?: number } | null)?.status !== 404) throw err;
  }
  changeThread(threadId, { deleted: true });
  refreshCategories(); // the thread counts in the sidebar
}

/** Threads posted during this session, newest first. Home shows them until its list includes them. */
export function useCreatedPosts(): ThreadRow[] {
  return useStore(createdThreads, (v) => v, NO_THREADS);
}

/** Prototype-only: threads posted in this browser only. Now always returns null — the real
 * thread page loads from the server after createPost redirects. */
export function usePrototypeThread(_id: string) {
  void _id;
  return null;
}

/** Create a thread. Returns its id; My posts and Home show it without another request. */
export async function createPost(input: {
  category: { slug: string; name: string };
  title: string;
  body: string;
  imageUrl?: string;
}): Promise<string | null> {
  const member = session.get().member;
  const text = input.body.trim();
  const result = await postThread(input.category.slug, input.title, textToHtml(input.body), input.imageUrl);
  if (!result?.id) return null;

  if (member) {
    const now = new Date().toISOString();
    const row: ThreadRow = {
      id: result.id,
      title: input.title.trim(),
      excerpt: text.replace(/\s+/g, " ").slice(0, 180),
      imageUrl: input.imageUrl,
      category: input.category,
      author: { username: member.profile.username, role: member.profile.role, verified: member.verified, admin: member.isAdmin },
      isPinned: false,
      isLocked: false,
      viewCount: 0,
      commentCount: 0,
      likeCount: 0,
      createdAt: now,
      lastActivityAt: now,
    };
    createdThreads.update((list) => [row, ...list]);
    myThreads.update((list) => (list ? [row, ...list] : list));
  }
  return result.id;
}

// ---- comments --------------------------------------------------------------------------------

/** Comments this member added to a thread during this session. Merge them with the server's list. */
export function useAddedComments(threadId: string): Comment[] {
  return useStore(addedComments, (all) => all[threadId] ?? NO_COMMENTS, NO_COMMENTS);
}

/** Local comments are no longer needed — the server returns all comments. */
export function useLocalComments(_threadId: string): Comment[] {
  void _threadId;
  return NO_COMMENTS;
}

/**
 * Add a comment. It appears at once on every screen showing this thread; when the server answers
 * it takes its real id, and if the server refuses it is removed again and the error is thrown so
 * the form can give the text back.
 */
export async function addComment(threadId: string, text: string): Promise<void> {
  const member = session.get().member;
  if (!member) throw new Error("Sign in required");
  const trimmed = text.trim();
  const pending: Comment = {
    id: `pending-${Date.now()}`,
    author: { username: member.profile.username, role: member.profile.role, verified: member.verified, admin: member.isAdmin },
    body: textToHtml(trimmed),
    likeCount: 0,
    createdAt: new Date().toISOString(),
  };
  const put = (change: (list: Comment[]) => Comment[]) =>
    addedComments.update((all) => ({ ...all, [threadId]: change(all[threadId] ?? []) }));

  put((list) => [...list, pending]);
  try {
    const saved = await postComment(threadId, pending.body);
    put((list) => list.map((c) => (c === pending ? { ...pending, id: saved.id, createdAt: saved.createdAt } : c)));
  } catch (err) {
    put((list) => list.filter((c) => c !== pending));
    throw err;
  }
}

// ---- comment likes ---------------------------------------------------------------------------

/**
 * A comment's like state. In order: what this member changed during this visit, then the liked
 * list that came with the session, then what the page itself was rendered with.
 */
export function useLike(comment: Comment): LikeState {
  const changed = useStore(likes, (all) => all[comment.id], undefined);
  const mine = useStore(memberLikes, (all) => all, null);
  if (changed) return changed;
  return { liked: !!mine?.[comment.id] || !!comment.likedByMe, count: comment.likeCount };
}

// One like request per comment at a time. A click while one is on its way is not dropped: the
// newest choice is remembered and sent as soon as the first one answers.
const likeQueue = new Map<string, { wanted: boolean; confirmed: LikeState }>();

/**
 * Like or unlike a comment. The thumb and count change at once; the server is told the state the
 * member wants (not "flip it"), so a repeated click can never undo a like by accident.
 */
export function toggleLike(threadId: string, commentId: string, current: LikeState): void {
  const show = (state: LikeState) => likes.update((all) => ({ ...all, [commentId]: state }));
  const next: LikeState = { liked: !current.liked, count: Math.max(0, current.count + (current.liked ? -1 : 1)) };
  show(next);

  const waiting = likeQueue.get(commentId);
  if (waiting) {
    waiting.wanted = next.liked;
    return;
  }
  const entry = { wanted: next.liked, confirmed: current };
  likeQueue.set(commentId, entry);
  (async () => {
    try {
      let sent: boolean | undefined;
      while (sent !== entry.wanted) {
        sent = entry.wanted;
        const result = await likeComment(threadId, commentId, sent);
        entry.confirmed = { liked: result.liked ?? sent, count: result.likeCount };
      }
    } catch {
      // fall through: show the last state the server accepted
    } finally {
      likeQueue.delete(commentId);
      show(entry.confirmed);
    }
  })();
}

// ---- notifications ---------------------------------------------------------------------------

let notificationsRequest: Promise<void> | null = null;

/** The bell: unread count and the list (null until the bell has been opened). */
export function useNotifications(): { unread: number; items: Notification[] | null } {
  const member = useMember();
  const state = useStore(notifications, (v) => v, NO_NOTIFICATIONS);
  return member ? state : NO_NOTIFICATIONS;
}

const NO_NOTIFICATIONS: { unread: number; items: Notification[] | null } = { unread: 0, items: null };

/** Load the list when the bell is opened. The server marks them read as part of this request. */
export function openNotifications(): void {
  const { items, unread } = notifications.get();
  if (notificationsRequest || (items !== null && unread === 0)) return;
  notificationsRequest = getMeNotifications()
    .then((list) =>
      notifications.update((n) => ({ ...n, items: list.map((item) => ({ ...item, actor: item.actor.username })) })),
    )
    .catch(() => notifications.update((n) => ({ ...n, items: n.items ?? [] })))
    .finally(() => {
      notificationsRequest = null;
    });
}

/** Called when the bell closes: everything in it has now been seen. */
export function markNotificationsRead(): void {
  const n = notifications.get();
  if (n.unread === 0 && !n.items?.some((i) => !i.isRead)) return;
  notifications.set({ unread: 0, items: n.items?.map((i) => ({ ...i, isRead: true })) ?? null });
}

// ---- profile ---------------------------------------------------------------------------------

/** Save the profile. The top bar and sidebar pick up the new name and favorites at once. */
export async function updateProfile(profile: Profile): Promise<void> {
  await putProfile(profile.username, profile.role, profile.favoriteCategoryIds);
  const { member } = session.get();
  if (member) session.set({ member: { ...member, profile }, loading: false });
}
