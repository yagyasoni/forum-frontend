"use client";

import { useRef, useState, useSyncExternalStore, type FormEvent, type ReactNode } from "react";
import Link from "next/link";
import { ArrowBigDown, ArrowBigUp, BadgeCheck, ChevronDown, Eye, Loader2, Lock, MessageSquare, Pin } from "lucide-react";
import { RoleTag } from "./AuthorLine";
import Avatar from "./Avatar";
import CopyLink from "./CopyLink";
import EmojiPicker from "./EmojiPicker";
import ImageLightbox from "./ImageLightbox";
import { SignInButton } from "./SignInDialog";
import { getComments, voteThread } from "@/lib/api";
import { threadPath } from "@/lib/links";
import { memberVotes, mergeComments, removedComments, scores, uncountedComments, useLiveThread, useStore } from "@/lib/live";
import { addComment, useAddedComments, useMember } from "@/lib/member";
import type { Comment, ThreadRow } from "@/lib/types";
import { getLocalVote, setLocalVote, subscribeVotes, type VoteValue } from "@/lib/votes";
import { compact, cx, timeAgo, writeErrorMessage } from "@/lib/utils";

/** One thread as a card: author line, title, excerpt, optional image, votes, and comments that expand in place. */
export default function ThreadCard({ thread: given, action }: { thread: ThreadRow; action?: ReactNode }) {
  const thread = useLiveThread(given); // with anything an admin changed during this visit
  const removed = useStore(removedComments, (all) => all, NONE_REMOVED);
  const [open, setOpen] = useState(false);
  const [comments, setComments] = useState<Comment[] | null>(null); // null = not loaded yet
  const [loading, setLoading] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [reply, setReply] = useState("");
  const [replyError, setReplyError] = useState<string | null>(null);
  const commentBox = useRef<HTMLInputElement>(null);
  const member = useMember();
  // Comments this member added anywhere (this card or the thread page) show here at once.
  const added = useAddedComments(thread.id);
  const shown = mergeComments(comments ?? [], added).filter((c) => !removed[c.id]);
  // The row's own count, plus this member's new comments, minus loaded ones an admin deleted since.
  const commentCount = Math.max(
    0,
    thread.commentCount +
      uncountedComments(thread, added.filter((c) => !removed[c.id])) -
      (comments ?? []).filter((c) => removed[c.id]).length,
  );

  async function submitReply(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!reply.trim() || submitting || !member) return;
    const trimmed = reply.trim();
    setReply("");
    setSubmitting(true);
    setReplyError(null);
    try {
      await addComment(thread.id, trimmed); // shows immediately, one request, undone if refused
    } catch (err) {
      setReply(trimmed);
      setReplyError(writeErrorMessage(err));
    } finally {
      setSubmitting(false);
    }
  }

  async function toggleComments() {
    if (!open && comments === null) {
      setLoading(true);
      try {
        setComments(await getComments(thread.id));
      } finally {
        setLoading(false);
      }
    }
    setOpen((o) => !o);
  }

  if (thread.deleted) return null; // an admin deleted it during this visit

  return (
    <article className="rounded-md border border-line bg-surface shadow-xs">
      <div className="p-4">
        {/* Author line */}
        <div className="flex items-center gap-2.5 text-xs">
          <Avatar username={thread.author.username} size="sm" />
          <p className="flex min-w-0 flex-wrap items-center gap-x-1.5 gap-y-0.5 text-muted">
            <span className="font-medium text-fg">{thread.author.username}</span>
            <RoleTag author={thread.author} />
            {thread.author.verified && !thread.author.admin && (
              <span className="inline-flex items-center gap-0.5 text-accent">
                <BadgeCheck size={13} /> Verified Pharmacy
              </span>
            )}
            <span aria-hidden>·</span>
            <span className="chip">{thread.category.name}</span>
            <span aria-hidden>·</span>
            <time dateTime={thread.lastActivityAt} suppressHydrationWarning>
              {timeAgo(thread.lastActivityAt)}
            </time>
          </p>
          {thread.isPinned && (
            <span className="ml-auto inline-flex shrink-0 items-center gap-1 text-accent">
              <Pin size={13} /> Pinned
            </span>
          )}
          {thread.isLocked && (
            <span className={cx("inline-flex shrink-0 items-center gap-1 text-muted", !thread.isPinned && "ml-auto")}>
              <Lock size={13} /> Locked
            </span>
          )}
        </div>

        {/* Title and excerpt */}
        <h2 className="mt-2.5 text-[15px] font-semibold leading-snug">
          <Link href={threadPath(thread)} prefetch={true} className="hover:underline">
            {thread.title}
          </Link>
        </h2>
        <p className="mt-1 line-clamp-2 text-sm leading-6 text-muted">{thread.excerpt}</p>

        {/* Optional image, opens full size on click */}
        {thread.imageUrl && (
          <div className="mt-3">
            <ImageLightbox src={thread.imageUrl} crop />
          </div>
        )}

        {/* Actions */}
        <div className="mt-3 flex items-center gap-1.5 border-t border-line pt-3">
          <VoteButtons threadId={thread.id} score={thread.likeCount} />
          <button
            type="button"
            onClick={toggleComments}
            aria-expanded={open}
            className="btn-ghost h-7 gap-1 px-2 text-xs"
          >
            <MessageSquare size={14} />
            <span>{commentCount}</span>
            <span className="hidden sm:inline">{commentCount === 1 ? "comment" : "comments"}</span>
            <ChevronDown size={13} className={cx("transition-transform", open && "rotate-180")} />
          </button>
          <CopyLink
            url={`${typeof window !== "undefined" ? window.location.origin : ""}${threadPath(thread)}`}
            className="btn-ghost h-7 gap-1 px-2 text-xs"
          />
          {action}
          <span className="ml-auto flex shrink-0 items-center gap-1 text-xs text-muted tabular-nums">
            <Eye size={14} /> {compact(thread.viewCount)}
          </span>
        </div>
      </div>

      {/* Comments, expanded in place */}
      {open && (
        <div className="border-t border-line bg-bg px-4 py-3">
          {loading ? (
            <p className="flex items-center gap-2 text-xs text-muted">
              <Loader2 size={13} className="animate-spin" /> Loading comments…
            </p>
          ) : shown.length > 0 ? (
            <ol className="max-h-72 space-y-3 overflow-y-auto [scrollbar-width:thin] [scrollbar-color:var(--color-line)_transparent]">
              {shown.map((c) => (
                <li key={c.id} className="flex gap-2.5">
                  <Avatar username={c.author.username} size="sm" className="mt-0.5" />
                  <div className="min-w-0 flex-1">
                    <p className="flex flex-wrap items-center gap-x-1.5 text-xs text-muted">
                      <span className="font-medium text-fg">{c.author.username}</span>
                      <RoleTag author={c.author} />
                      <span aria-hidden>·</span>
                      <time dateTime={c.createdAt} suppressHydrationWarning>
                        {timeAgo(c.createdAt)}
                      </time>
                    </p>
                    {/* Comment bodies are sanitized HTML from the backend. */}
                    <div className="post-body mt-0.5 text-sm leading-6 break-words" dangerouslySetInnerHTML={{ __html: c.body }} />
                  </div>
                </li>
              ))}
            </ol>
          ) : (
            <p className="text-xs text-muted">No comments yet.</p>
          )}

          {member && !thread.isLocked ? (
            <form onSubmit={submitReply} className="mt-3 flex flex-wrap items-center gap-2">
              <Avatar username={member.profile.username} size="sm" />
              <input
                ref={commentBox}
                value={reply}
                onChange={(e) => setReply(e.target.value)}
                placeholder="Write a comment"
                aria-label="Write a comment"
                maxLength={5000}
                className="input h-8 min-w-0 flex-1 text-xs"
              />
              <EmojiPicker target={commentBox} value={reply} onChange={setReply} align="right" />
              <button type="submit" disabled={!reply.trim() || submitting} className="btn-primary inline-flex h-8 shrink-0 items-center gap-1.5 px-2.5 text-xs">
                {submitting && <Loader2 size={11} className="animate-spin" />}
                Comment
              </button>
              {replyError && <p className="w-full text-xs text-rose-600 dark:text-rose-400">{replyError}</p>}
            </form>
          ) : (
            <div className="mt-3 flex items-center justify-between gap-3">
              <p className="text-xs text-muted">{thread.isLocked ? "This thread is locked." : "Have an answer?"}</p>
              {!thread.isLocked && (
                <SignInButton className="btn-primary guest-only h-7 px-2.5 text-xs">Sign in to comment</SignInButton>
              )}
            </div>
          )}
        </div>
      )}
    </article>
  );
}

const NONE_REMOVED: Record<string, true> = {};

// One vote request per thread at a time. A click while one is on its way is not dropped: the
// newest choice is remembered and sent as soon as the first one answers.
type Confirmed = { vote: VoteValue; score: number };
const voteQueue = new Map<string, { wanted: VoteValue; confirmed: Confirmed }>();

async function sendVote(threadId: string, value: VoteValue, before: Confirmed, settle: (state: Confirmed) => void) {
  const waiting = voteQueue.get(threadId);
  if (waiting) {
    waiting.wanted = value;
    return;
  }
  const entry = { wanted: value, confirmed: before };
  voteQueue.set(threadId, entry);
  try {
    let sent: VoteValue | undefined;
    while (sent !== entry.wanted) {
      sent = entry.wanted;
      const result = await voteThread(threadId, sent);
      entry.confirmed = { vote: sent, score: result.score };
    }
  } catch (err) {
    console.error("Vote failed", err); // fall through: show the last state the server accepted
  } finally {
    voteQueue.delete(threadId);
    settle(entry.confirmed);
  }
}

/**
 * Up / score / down. Works without an account. Clicking the same arrow again removes the vote.
 * A member's arrows come from their account (same on every device); a visitor's are remembered
 * in this browser. The score is shared, so a card and the thread page always agree.
 */
export function VoteButtons({ threadId, score: initialScore }: { threadId: string; score: number }) {
  const member = useMember();
  const accountVotes = useStore(memberVotes, (v) => v, null);
  const deviceVote = useSyncExternalStore(subscribeVotes, () => getLocalVote(threadId), () => 0 as VoteValue);
  const onAccount = !!member && accountVotes !== null;
  const vote: VoteValue = onAccount ? (accountVotes[threadId] ?? 0) : deviceVote;
  const score = useStore(scores, (all) => all[threadId], undefined) ?? initialScore;

  function show(state: Confirmed) {
    if (onAccount) memberVotes.update((all) => ({ ...(all ?? {}), [threadId]: state.vote }));
    else setLocalVote(threadId, state.vote);
    scores.update((all) => ({ ...all, [threadId]: state.score }));
  }

  function cast(next: 1 | -1) {
    const value: VoteValue = vote === next ? 0 : next;
    show({ vote: value, score: score + value - vote }); // arrow and score change right away
    sendVote(threadId, value, { vote, score }, show);
  }

  return (
    <div className="inline-flex h-7 items-center rounded-md border border-line bg-surface">
      <button
        type="button"
        onClick={() => cast(1)}
        aria-label="Upvote"
        aria-pressed={vote === 1}
        className={cx(
          "grid h-full w-7 cursor-pointer place-items-center rounded-l-md hover:bg-bg",
          vote === 1 ? "text-accent" : "text-muted hover:text-accent",
        )}
      >
        <ArrowBigUp size={16} fill={vote === 1 ? "currentColor" : "none"} />
      </button>
      <span className="min-w-6 px-1 text-center text-xs font-semibold tabular-nums">{score}</span>
      <button
        type="button"
        onClick={() => cast(-1)}
        aria-label="Downvote"
        aria-pressed={vote === -1}
        className={cx(
          "grid h-full w-7 cursor-pointer place-items-center rounded-r-md hover:bg-bg",
          vote === -1 ? "text-fg" : "text-muted hover:text-fg",
        )}
      >
        <ArrowBigDown size={16} fill={vote === -1 ? "currentColor" : "none"} />
      </button>
    </div>
  );
}
