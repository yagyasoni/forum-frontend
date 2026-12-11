"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { PenLine } from "lucide-react";
import { MembersOnly } from "./MemberBits";
import ThreadList from "./ThreadList";
import { getMemberThreads } from "@/lib/api";
import { useCategories, useMember } from "@/lib/member";
import type { ThreadPage, ThreadQuery } from "@/lib/types";

const NONE: never[] = [];

/**
 * The thread list for a members-only category such as How To. The site's server cannot read these
 * (it never sees the member's login), so the member's own browser loads them.
 */
export default function MemberCategory({ query }: { query: ThreadQuery }) {
  return (
    <MembersOnly title="This category is for members">
      <Threads query={query} />
    </MembersOnly>
  );
}

function Threads({ query }: { query: ThreadQuery }) {
  const member = useMember();
  const category = useCategories(NONE).find((c) => c.slug === query.category);
  const { category: slug, tab, page: pageNumber } = query;
  // The answer is kept with the request it belongs to, so an older one can never show for a newer list.
  const wanted = `${slug}|${tab}|${pageNumber}|${member?.email}`;
  const [loaded, setLoaded] = useState<{ key: string; page: ThreadPage | null }>({ key: "", page: null });
  const page = loaded.key === wanted ? loaded.page : undefined; // undefined = still loading, null = failed

  useEffect(() => {
    let active = true;
    getMemberThreads({ category: slug, tab, page: pageNumber })
      .then((result) => active && setLoaded({ key: wanted, page: result }))
      .catch(() => active && setLoaded({ key: wanted, page: null }));
    return () => {
      active = false;
    };
  }, [slug, tab, pageNumber, wanted]);

  const canPost = !!category && (!category.adminPostOnly || !!member?.isAdmin);

  return (
    <div className="space-y-3">
      {category && (
        <div className="card flex flex-wrap items-center justify-between gap-3 p-3.5">
          <div className="min-w-0">
            <h1 className="text-sm font-semibold tracking-tight">{category.name}</h1>
            <p className="mt-0.5 text-xs leading-5 text-muted">
              {category.description}
              {category.adminPostOnly && " Posted by the AuditProRx team; everyone can comment."}
            </p>
          </div>
          {canPost && (
            <Link href={`/new?category=${category.slug}`} className="btn-primary h-8 px-3 text-xs">
              <PenLine size={14} /> {category.adminPostOnly ? `Write a ${category.name} post` : "Create post"}
            </Link>
          )}
        </div>
      )}

      {page === null ? (
        <div className="card px-6 py-12 text-center">
          <p className="font-medium">Could not load these threads</p>
          <p className="mt-1 text-sm text-muted">Check your connection and reload the page.</p>
        </div>
      ) : page === undefined ? (
        <div className="h-40 animate-pulse rounded-lg bg-line" />
      ) : page.items.length > 0 ? (
        <ThreadList page={page} query={query} />
      ) : (
        <div className="card px-6 py-12 text-center">
          <p className="font-medium">No threads here yet</p>
          <p className="mt-1 text-sm text-muted">Try another tab or category.</p>
        </div>
      )}
    </div>
  );
}
