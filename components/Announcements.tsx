"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { ChevronRight, Megaphone } from "lucide-react";
import { getAnnouncement, getAnnouncements } from "@/lib/api";
import type { Announcement } from "@/lib/types";

const longDate = (iso: string) => new Date(iso).toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric" });

/** Every published AuditProRx announcement, newest first. Read only: no votes, comments or likes. */
export function AnnouncementList() {
  const [items, setItems] = useState<Announcement[] | null>(null);
  const [page, setPage] = useState(1);
  const [hasMore, setHasMore] = useState(false);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let active = true;
    getAnnouncements(page)
      .then((result) => {
        if (!active) return;
        setItems((list) => (page === 1 ? result.items : [...(list ?? []), ...result.items]));
        setHasMore(result.hasMore);
      })
      .catch(() => active && setFailed(true));
    return () => {
      active = false;
    };
  }, [page]);

  if (failed) {
    return (
      <div className="card px-6 py-12 text-center">
        <p className="font-medium">Could not load announcements</p>
        <p className="mt-1 text-sm text-muted">Check your connection and reload the page.</p>
      </div>
    );
  }
  if (items === null) return <div className="h-40 animate-pulse rounded-lg bg-line" />;
  if (items.length === 0) {
    return (
      <div className="card px-6 py-12 text-center">
        <p className="font-medium">No announcements yet</p>
        <p className="mt-1 text-sm text-muted">News from AuditProRx will be listed here.</p>
      </div>
    );
  }

  return (
    <div className="space-y-3">
      {items.map((a) => (
        <article key={a.id} className="rounded-md border border-line bg-surface p-4 shadow-xs">
          <p className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-xs text-muted">
            <Megaphone size={13} className="text-accent" />
            <span className="font-medium text-fg">AuditProRx</span>
            {a.category && (
              <>
                <span aria-hidden>·</span>
                <span className="chip">{a.category}</span>
              </>
            )}
            <span aria-hidden>·</span>
            <time dateTime={a.createdAt}>{longDate(a.createdAt)}</time>
          </p>
          <h2 className="mt-2 text-[15px] font-semibold leading-snug">
            <Link href={`/announcements/${a.id}`} className="hover:underline">
              {a.title}
            </Link>
          </h2>
          <p className="mt-1 line-clamp-2 text-sm leading-6 text-muted">{a.excerpt}</p>
        </article>
      ))}
      {hasMore && (
        <button type="button" onClick={() => setPage((n) => n + 1)} className="btn-ghost w-full">
          Show more
        </button>
      )}
    </div>
  );
}

/** One announcement, read only. */
export function AnnouncementView() {
  const { id } = useParams<{ id: string }>();
  const [item, setItem] = useState<Announcement | null | undefined>(undefined); // undefined = loading

  useEffect(() => {
    let active = true;
    getAnnouncement(id)
      .then((result) => active && setItem(result))
      .catch(() => active && setItem(null));
    return () => {
      active = false;
    };
  }, [id]);

  if (item === undefined) return <div className="h-64 animate-pulse rounded-lg bg-line" />;
  if (item === null) {
    return (
      <div className="card px-6 py-12 text-center">
        <p className="font-medium">Announcement not found</p>
        <p className="mt-1 text-sm text-muted">It may have been unpublished.</p>
        <Link href="/announcements" className="btn-primary mt-4">
          All announcements
        </Link>
      </div>
    );
  }

  return (
    <article className="space-y-4">
      <nav aria-label="Breadcrumb" className="flex items-center gap-1.5 text-sm text-muted">
        <Link href="/" className="hover:text-fg">
          Home
        </Link>
        <ChevronRight size={14} />
        <Link href="/announcements" className="hover:text-fg">
          Announcements
        </Link>
      </nav>

      <div className="card p-4 sm:p-6">
        <div className="flex flex-wrap items-center gap-2 text-xs">
          {item.category && <span className="chip">{item.category}</span>}
          <span className="text-muted">Read only</span>
        </div>
        <h1 className="mt-2 text-lg font-semibold tracking-tight leading-snug sm:text-2xl">{item.title}</h1>
        <p className="mt-3 flex flex-wrap items-center gap-x-2 text-xs text-muted">
          <Megaphone size={13} className="text-accent" />
          <span className="font-medium text-fg">AuditProRx</span>
          <span aria-hidden>·</span>
          <time dateTime={item.createdAt}>Published {longDate(item.createdAt)}</time>
          {item.updatedAt.slice(0, 10) !== item.createdAt.slice(0, 10) && (
            <>
              <span aria-hidden>·</span>
              <time dateTime={item.updatedAt}>Updated {longDate(item.updatedAt)}</time>
            </>
          )}
        </p>
        {/* Content is sanitized HTML from the backend. */}
        <div className="post-body mt-5" dangerouslySetInnerHTML={{ __html: item.content ?? "" }} />
      </div>
    </article>
  );
}
