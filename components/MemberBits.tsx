"use client";

// Small pieces that look different for a visitor and a signed-in member.
// The visitor side of each one is the same markup the visitor prototype shipped with.

import { useRef, useState, useSyncExternalStore, type FormEvent, type ReactNode } from "react";
import Link from "next/link";
import { Bookmark, Check, Flag, PenLine, X } from "lucide-react";
import Avatar from "./Avatar";
import Logo from "./Logo";
import { SignInButton, useSignIn } from "./SignInDialog";
import ThreadCard from "./ThreadCard";
import { toggleSaved, useCreatedPosts, useMember, useMemberLoading, useSaved } from "@/lib/member";
import { reportThread } from "@/lib/api";
import { REASON_LABEL, type ReportReason, type ThreadRow } from "@/lib/types";
import { cx, writeErrorMessage } from "@/lib/utils";

/** False on the server and the first paint, true once the browser state has been read. */
export function useHydrated() {
  return useSyncExternalStore(
    () => () => {},
    () => true,
    () => false,
  );
}

/** First card on Home. Visitors: what this place is. Members: start a post. */
export function HomeIntro() {
  const member = useMember();

  if (!member) {
    return (
      <section className="card guest-only flex items-start gap-3 p-3.5">
        <Logo size={32} className="hidden sm:block" />
        <div className="min-w-0 flex-1">
          <h1 className="text-sm font-semibold tracking-tight">AuditProRx Community</h1>
          <p className="mt-0.5 text-xs leading-5 text-muted">
            Independent pharmacies comparing notes on PBM audits, claim rejections, wholesaler invoices, and
            compliance. Read freely, sign in to join.
          </p>
          <SignInButton className="btn-primary mt-2.5 h-7 px-2.5 text-xs">Ask a question ?</SignInButton>
        </div>
      </section>
    );
  }

  return (
    <section className="card flex items-start gap-3 p-3.5">
      <span className="hidden sm:block">
        <Avatar username={member.profile.username} />
      </span>
      <div className="min-w-0 flex-1">
        <h1 className="text-sm font-semibold tracking-tight">Welcome back, {member.profile.username}</h1>
        <p className="mt-0.5 text-xs leading-5 text-muted">Ask a question or share what worked at your pharmacy.</p>
        <Link
          href="/new"
          className="mt-2.5 flex h-9 items-center gap-2 rounded-lg border border-line bg-bg px-3 text-sm text-muted transition-colors hover:border-accent hover:text-fg"
        >
          <PenLine size={15} /> Create a post
        </Link>
      </div>
    </section>
  );
}

/** Threads the member posted during this visit that the list below does not include yet. */
export function LocalPosts({ category, alreadyListed }: { category?: string; alreadyListed: string[] }) {
  const member = useMember();
  const posts = useCreatedPosts().filter(
    (p) => (!category || p.category.slug === category) && !alreadyListed.includes(p.id),
  );
  if (!member || posts.length === 0) return null;
  return (
    <div className="space-y-3">
      {posts.map((p) => (
        <ThreadCard key={p.id} thread={p} />
      ))}
    </div>
  );
}

/** Right rail button: "Sign in to post" for visitors, "Create post" for members. */
export function PostCta({ className }: { className?: string }) {
  const member = useMember();
  if (!member) return <SignInButton className={cx(className, "guest-only")}>Sign in to post</SignInButton>;
  return (
    <Link href="/new" className={className}>
      Create post
    </Link>
  );
}

/** Save on the thread page. Visitors are asked to sign in. */
export function SaveButton({ thread, className }: { thread: ThreadRow; className?: string }) {
  const member = useMember();
  const signIn = useSignIn();
  // The saved list is shared, so this button, the Saved page, and other cards always agree.
  const isSaved = useSaved().some((t) => t.id === thread.id) && !!member;

  function save() {
    if (!member) return signIn();
    const row = { ...thread } as ThreadRow & { body?: string };
    delete row.body; // the saved list only needs the card fields
    toggleSaved(row, isSaved);
  }

  return (
    <button type="button" onClick={save} aria-pressed={isSaved} aria-label={isSaved ? "Saved" : "Save"} className={className}>
      <Bookmark size={14} fill={isSaved ? "currentColor" : "none"} />
      <span className="hidden sm:inline">{isSaved ? "Saved" : "Save"}</span>
    </button>
  );
}

const REASONS = Object.keys(REASON_LABEL) as ReportReason[];

/** Report on the thread page: a short reason dialog. The report goes to the admins' Reports list. */
export function ReportButton({ threadId, className }: { threadId: string; className?: string }) {
  const member = useMember();
  const signIn = useSignIn();
  const ref = useRef<HTMLDialogElement>(null);
  const [reason, setReason] = useState<ReportReason>(REASONS[0]);
  const [state, setState] = useState<"form" | "sending" | "sent" | "already">("form");
  const [error, setError] = useState<string | null>(null);

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (state === "sending") return;
    setState("sending");
    setError(null);
    try {
      await reportThread(threadId, reason);
      setState("sent");
    } catch (err) {
      // 409: this member already has an open report on this thread.
      if ((err as { status?: number }).status === 409) return setState("already");
      setState("form");
      setError(writeErrorMessage(err));
    }
  }

  return (
    <>
      <button type="button" onClick={() => (member ? ref.current?.showModal() : signIn())} aria-label="Report" className={className}>
        <Flag size={14} />
        <span className="hidden sm:inline">Report</span>
      </button>

      <dialog
        ref={ref}
        onClick={(e) => {
          if (e.target === ref.current) ref.current.close(); // click on the backdrop closes
        }}
        onClose={() => {
          setState("form");
          setError(null);
        }}
        className="m-auto w-[min(92vw,380px)] rounded-2xl border border-line bg-surface p-0 text-fg shadow-2xl backdrop:bg-black/50"
      >
        <div className="p-5">
          <div className="flex items-center justify-between gap-4">
            <h2 className="text-base font-semibold tracking-tight">Report this thread</h2>
            <button
              type="button"
              onClick={() => ref.current?.close()}
              aria-label="Close"
              className="cursor-pointer rounded-md p-1 text-muted hover:bg-bg hover:text-fg"
            >
              <X size={18} />
            </button>
          </div>

          {state === "sent" || state === "already" ? (
            <p className="mt-4 flex items-center gap-2 text-sm">
              <Check size={16} className="shrink-0 text-accent" />
              {state === "sent" ? "Thanks. A moderator will take a look." : "You have already reported this thread. A moderator will take a look."}
            </p>
          ) : (
            <form onSubmit={submit} className="mt-3 flex flex-col gap-1">
              {REASONS.map((r) => (
                <label key={r} className="flex cursor-pointer items-center gap-2.5 rounded-lg px-2 py-2 text-sm hover:bg-bg">
                  <input type="radio" name="reason" checked={reason === r} onChange={() => setReason(r)} className="accent-current" />
                  {REASON_LABEL[r]}
                </label>
              ))}
              {error && <p className="px-2 text-xs text-rose-600 dark:text-rose-400">{error}</p>}
              <button type="submit" disabled={state === "sending"} className="btn-primary mt-3">
                {state === "sending" ? "Sending…" : "Send report"}
              </button>
            </form>
          )}
        </div>
      </dialog>
    </>
  );
}

/** Shown on member pages (Create post, Saved, My posts, Profile) when nobody is signed in. */
export function MembersOnly({ title, children }: { title: string; children: ReactNode }) {
  const member = useMember();
  const checking = useMemberLoading(); // the session check has not answered yet
  const hydrated = useHydrated();
  if (member) return <>{children}</>;
  if (!hydrated || checking) return <div className="h-40 animate-pulse rounded-lg bg-line" />;
  return (
    <div className="card px-6 py-12 text-center">
      <p className="font-medium">{title}</p>
      <p className="mt-1 text-sm text-muted">Sign in with AuditProRx or Google to continue.</p>
      <SignInButton className="btn-primary mt-4">Sign in</SignInButton>
    </div>
  );
}

/** Shown on admin pages to anyone who is not an admin. The backend refuses them as well. */
export function AdminOnly({ children }: { children: ReactNode }) {
  const member = useMember();
  return (
    <MembersOnly title="Sign in to continue">
      {member?.isAdmin ? (
        children
      ) : (
        <div className="card px-6 py-12 text-center">
          <p className="font-medium">This page is for admins</p>
          <p className="mt-1 text-sm text-muted">Your account does not have admin access to the forum.</p>
          <Link href="/" className="btn-primary mt-4">
            Back to Home
          </Link>
        </div>
      )}
    </MembersOnly>
  );
}

/** Title row used at the top of the member pages. */
export function PageTitle({ title, hint }: { title: string; hint?: string }) {
  return (
    <div>
      <h1 className="text-lg font-semibold tracking-tight">{title}</h1>
      {hint && <p className="mt-0.5 text-sm text-muted">{hint}</p>}
    </div>
  );
}
