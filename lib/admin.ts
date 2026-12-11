"use client";

// What an admin can do to threads and comments. Same pattern as lib/member.tsx: change the shared
// copy first so every screen updates at once, send ONE request, and put it back if the server refuses.

import {
  adminDeleteComment,
  adminDeleteThread,
  adminEditThread,
  adminLockThread,
  adminPinThread,
  adminRestoreComment,
  adminRestoreThread,
  type ThreadEdit,
} from "./api";
import { changeThread, removedComments, threadChanges, type ThreadChange } from "./live";
import type { ThreadRow } from "./types";

/** Show `next` now, send the request, and go back to `before` if it fails. */
async function apply(threadId: string, next: ThreadChange, before: ThreadChange, request: () => Promise<unknown>) {
  changeThread(threadId, next);
  try {
    await request();
  } catch (err) {
    changeThread(threadId, before);
    throw err;
  }
}

export const pinThread = (thread: ThreadRow, pinned: boolean) =>
  apply(thread.id, { isPinned: pinned }, { isPinned: thread.isPinned }, () => adminPinThread(thread.id, pinned));

export const lockThread = (thread: ThreadRow, locked: boolean) =>
  apply(thread.id, { isLocked: locked }, { isLocked: thread.isLocked }, () => adminLockThread(thread.id, locked));

/** Soft delete: the thread is hidden from everyone and can be restored. */
export const removeThread = (threadId: string) =>
  apply(threadId, { deleted: true }, { deleted: false }, () => adminDeleteThread(threadId));

export const restoreThread = (threadId: string) =>
  apply(threadId, { deleted: false }, { deleted: true }, () => adminRestoreThread(threadId));

/** Save an edit. Nothing changes on screen until the server has accepted it (it may refuse the text). */
export async function saveThreadEdit(threadId: string, input: ThreadEdit): Promise<void> {
  const saved = await adminEditThread(threadId, input);
  changeThread(threadId, {
    title: saved.title,
    body: saved.body,
    excerpt: saved.excerpt,
    category: saved.category,
    imageUrl: saved.imageUrl,
    editedAt: saved.editedAt ?? new Date().toISOString(),
  });
}

function showComment(commentId: string, visible: boolean) {
  removedComments.update((all) => {
    const next = { ...all };
    if (visible) delete next[commentId];
    else next[commentId] = true;
    return next;
  });
}

export async function removeComment(commentId: string): Promise<void> {
  showComment(commentId, false);
  try {
    await adminDeleteComment(commentId);
  } catch (err) {
    showComment(commentId, true);
    throw err;
  }
}

export async function restoreComment(commentId: string): Promise<void> {
  showComment(commentId, true);
  try {
    await adminRestoreComment(commentId);
  } catch (err) {
    showComment(commentId, false);
    throw err;
  }
}

/** True when this visit's admin changes say the thread is deleted. */
export const isDeleted = (threadId: string) => !!threadChanges.get()[threadId]?.deleted;

/** What to tell the admin when an action is refused. */
export function adminError(err: unknown): string {
  const status = (err as { status?: number } | null)?.status;
  const message = err instanceof Error ? err.message : "";
  if (status === 401) return "Your session ended. Sign in again.";
  if (status === 403) return "Only admins can do that.";
  if (message === "profanity") return "Please remove the inappropriate language and try again.";
  if (message.includes(" ")) return message; // a sentence the server wrote for people
  return "That did not go through. Please try again.";
}
