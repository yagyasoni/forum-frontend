"use client";

import { useRef, useState } from "react";
import { Loader2, Trash2 } from "lucide-react";
import { deletePost } from "@/lib/member";
import type { ThreadRow } from "@/lib/types";
import { writeErrorMessage } from "@/lib/utils";

/** Delete on the member's own threads, shown on My posts only. Asks first. */
export default function DeletePostButton({ thread }: { thread: ThreadRow }) {
  const confirm = useRef<HTMLDialogElement>(null);
  const [deleting, setDeleting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function remove() {
    if (deleting) return;
    setDeleting(true);
    setError(null);
    try {
      await deletePost(thread.id); // the card leaves the list, and this dialog with it
    } catch (err) {
      setError(writeErrorMessage(err));
      setDeleting(false);
    }
  }

  return (
    <>
      <button
        type="button"
        onClick={() => {
          setError(null);
          confirm.current?.showModal();
        }}
        aria-label={`Delete ${thread.title}`}
        className="btn-ghost h-7 gap-1 px-2 text-xs text-rose-600 hover:bg-rose-50 dark:text-rose-400 dark:hover:bg-rose-950/40"
      >
        <Trash2 size={14} />
        <span className="hidden sm:inline">Delete</span>
      </button>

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
            “{thread.title}” will be removed for everyone, along with its comments. You cannot undo this.
          </p>
          {error && <p className="mt-3 text-xs text-rose-600 dark:text-rose-400">{error}</p>}
          <div className="mt-4 flex justify-end gap-2">
            <button type="button" onClick={() => confirm.current?.close()} className="btn-ghost">
              Cancel
            </button>
            <button type="button" onClick={remove} disabled={deleting} className="btn bg-rose-600 text-white hover:bg-rose-700">
              {deleting && <Loader2 size={14} className="animate-spin" />}
              Delete thread
            </button>
          </div>
        </div>
      </dialog>
    </>
  );
}
