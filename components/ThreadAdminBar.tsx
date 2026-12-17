"use client";

import { useRef, useState } from "react";
import Link from "next/link";
import { Lock, LockOpen, Pencil, Pin, PinOff, ShieldCheck, Trash2, Undo2 } from "lucide-react";
import { adminError, lockThread, pinThread, removeThread, restoreThread } from "@/lib/admin";
import { threadPath } from "@/lib/links";
import type { ThreadRow } from "@/lib/types";

/** The admin's row above a thread: pin, lock, edit, delete. Each one takes effect at once. */
export default function ThreadAdminBar({ thread }: { thread: ThreadRow }) {
  const confirm = useRef<HTMLDialogElement>(null);
  const [error, setError] = useState<string | null>(null);

  /** Run an action; if the server refuses, the screen is already back as it was, so just say why. */
  function run(action: Promise<unknown>) {
    setError(null);
    action.catch((err) => setError(adminError(err)));
  }

  const button = "btn-ghost h-7 gap-1.5 px-2.5 text-xs";

  return (
    <div className="card flex flex-wrap items-center gap-2 border-dashed px-3 py-2">
      <span className="mr-1 inline-flex items-center gap-1 text-xs font-semibold">
        <ShieldCheck size={14} className="text-accent" /> Admin
      </span>
      <button type="button" onClick={() => run(pinThread(thread, !thread.isPinned))} aria-pressed={thread.isPinned} className={button}>
        {thread.isPinned ? <PinOff size={13} /> : <Pin size={13} />} {thread.isPinned ? "Unpin" : "Pin"}
      </button>
      <button type="button" onClick={() => run(lockThread(thread, !thread.isLocked))} aria-pressed={thread.isLocked} className={button}>
        {thread.isLocked ? <LockOpen size={13} /> : <Lock size={13} />} {thread.isLocked ? "Unlock" : "Lock"}
      </button>
      <Link href={`${threadPath(thread)}/edit`} className={button}>
        <Pencil size={13} /> Edit
      </Link>
      <button
        type="button"
        onClick={() => confirm.current?.showModal()}
        className={`${button} text-rose-600 hover:bg-rose-50 dark:text-rose-400 dark:hover:bg-rose-950/40`}
      >
        <Trash2 size={13} /> Delete
      </button>
      {error && <p className="w-full text-xs text-rose-600 dark:text-rose-400">{error}</p>}

      <dialog
        ref={confirm}
        onClick={(e) => {
          if (e.target === confirm.current) confirm.current.close(); // click on the backdrop closes
        }}
        className="m-auto w-[min(92vw,380px)] rounded-2xl border border-line bg-surface p-0 text-fg shadow-2xl backdrop:bg-black/50"
      >
        <div className="p-5">
          <h2 className="text-base font-semibold tracking-tight">Delete this thread?</h2>
          <p className="mt-2 text-sm leading-6 text-muted">
            “{thread.title}” will be hidden from everyone, along with its comments. Nothing is erased: you can restore
            it from Admin, under Deleted.
          </p>
          <div className="mt-4 flex justify-end gap-2">
            <button type="button" onClick={() => confirm.current?.close()} className="btn-ghost">
              Cancel
            </button>
            <button
              type="button"
              onClick={() => {
                confirm.current?.close();
                run(removeThread(thread.id));
              }}
              className="btn bg-rose-600 text-white hover:bg-rose-700"
            >
              Delete thread
            </button>
          </div>
        </div>
      </dialog>
    </div>
  );
}

/** Shown in place of a thread that has been deleted. The admin can put it back from here. */
export function DeletedThread({ thread, isAdmin }: { thread: ThreadRow; isAdmin: boolean }) {
  const [error, setError] = useState<string | null>(null);

  if (!isAdmin) {
    return (
      <div className="card px-6 py-12 text-center">
        <p className="font-medium">Thread not found</p>
        <p className="mt-1 text-sm text-muted">It may have been removed.</p>
        <Link href="/" className="btn-primary mt-4">
          Back to Home
        </Link>
      </div>
    );
  }

  return (
    <div className="card px-6 py-10 text-center">
      <p className="font-medium">This thread is deleted</p>
      <p className="mx-auto mt-1 max-w-md text-sm leading-6 text-muted">
        “{thread.title}” is hidden from members and visitors. Its comments are kept and come back with it.
      </p>
      <div className="mt-4 flex flex-wrap justify-center gap-2">
        <button
          type="button"
          onClick={() => {
            setError(null);
            restoreThread(thread.id).catch((err) => setError(adminError(err)));
          }}
          className="btn-primary"
        >
          <Undo2 size={15} /> Restore thread
        </button>
        <Link href="/admin?tab=deleted" className="btn-ghost">
          See all deleted
        </Link>
      </div>
      {error && <p className="mt-3 text-xs text-rose-600 dark:text-rose-400">{error}</p>}
    </div>
  );
}
