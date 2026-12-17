"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import NewPostForm from "./NewPostForm";
import { getMemberThread } from "@/lib/api";
import { threadIdFrom } from "@/lib/links";
import { threadChanges } from "@/lib/live";
import type { Category, ThreadDetail } from "@/lib/types";

/** The admin's Edit page: loads the thread with the admin's login, then shows the post form filled in. */
export default function EditPost({ categories }: { categories: Category[] }) {
  const id = threadIdFrom(useParams<{ id: string }>().id); // the address may have title words before the id
  const [thread, setThread] = useState<ThreadDetail["thread"] | null | undefined>(undefined); // undefined = loading

  useEffect(() => {
    let active = true;
    getMemberThread(id)
      // Lay this visit's own changes over it, in case the copy that came back is from before them.
      .then((data) => active && setThread(data ? { ...data.thread, ...threadChanges.get()[id] } : null))
      .catch(() => active && setThread(null));
    return () => {
      active = false;
    };
  }, [id]);

  if (thread === undefined) return <div className="h-96 animate-pulse rounded-lg bg-line" />;
  if (thread === null) {
    return (
      <div className="card px-6 py-12 text-center">
        <p className="font-medium">Thread not found</p>
        <p className="mt-1 text-sm text-muted">It may have been deleted. Deleted threads can be restored from Admin.</p>
        <Link href="/admin?tab=deleted" className="btn-primary mt-4">
          See deleted threads
        </Link>
      </div>
    );
  }
  return <NewPostForm categories={categories} editing={thread} />;
}
