"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { usePathname, useSearchParams } from "next/navigation";
import { Home, LogIn, Megaphone, ShieldCheck } from "lucide-react";
import { SignInButton } from "./SignInDialog";
import { getAnnouncements } from "@/lib/api";
import { useCategories, useMember } from "@/lib/member";
import type { Category } from "@/lib/types";
import { cx } from "@/lib/utils";

const ANNOUNCEMENTS = "announcements";
const DOTS = ["bg-teal-500", "bg-sky-500", "bg-violet-500", "bg-amber-500", "bg-rose-500", "bg-emerald-500"];

export default function SidebarNav({ categories: visitorCategories }: { categories: Category[] }) {
  const member = useMember();
  // Members get their own list, which also has the members-only categories such as How To.
  const all = useCategories(visitorCategories);
  const categories = member ? favoritesFirst(all, member.profile.favoriteCategoryIds) : all;
  const path = usePathname();
  const onHome = path === "/";
  const activeCategory = useSearchParams().get("category");
  // Announcements are AuditProRx's published posts, not forum threads, so their count comes from there.
  const [announcementCount, setAnnouncementCount] = useState<number | null>(null);
  useEffect(() => {
    if (!member) return;
    getAnnouncements(1)
      .then((p) => setAnnouncementCount(p.total))
      .catch(() => {});
  }, [member]);
  return (
    <nav className="flex flex-col gap-5">
      <Link href="/" prefetch={true} className={cx("nav-item", onHome && !activeCategory && "nav-item-active")}>
        <Home size={18} /> Home
      </Link>

      {/* Members only: AuditProRx announcements (read only), and the admin page for admins. */}
      {member && (
        <div className="-mt-4 flex flex-col gap-0.5">
          <Link href="/announcements" className={cx("nav-item", path.startsWith("/announcements") && "nav-item-active")}>
            <Megaphone size={18} /> Announcements
          </Link>
          {member.isAdmin && (
            <Link href="/admin" className={cx("nav-item", path.startsWith("/admin") && "nav-item-active")}>
              <ShieldCheck size={18} /> Admin
            </Link>
          )}
        </div>
      )}

      <div>
        <p className="section-label px-3">Categories</p>
        <ul className="mt-1.5 flex flex-col gap-0.5">
          {categories.map((c, i) => (
            <li key={c.slug}>
              {/* Long names wrap onto a second line instead of being cut off. */}
              <Link
                href={c.slug === ANNOUNCEMENTS ? "/announcements" : `/?category=${c.slug}`}
                prefetch={true}
                className={cx(
                  "nav-item items-start justify-between text-[13px] leading-5",
                  (c.slug === ANNOUNCEMENTS ? path.startsWith("/announcements") : onHome && activeCategory === c.slug) &&
                    "nav-item-active",
                )}
              >
                <span className="flex min-w-0 items-start gap-2.5">
                  <span className={cx("mt-1.5 h-2 w-2 shrink-0 rounded-full", DOTS[i % DOTS.length])} />
                  <span>{c.name}</span>
                </span>
                <span className="shrink-0 pl-2 text-xs tabular-nums opacity-70">{c.slug === ANNOUNCEMENTS ? (announcementCount ?? c.threadCount) : c.threadCount}</span>
              </Link>
            </li>
          ))}
        </ul>
      </div>

      {/* Sits right under the categories and stays put with the rest of the sidebar. It is never moved by scrolling. */}
      {!member && (
        <div className="card guest-only p-3.5">
          <p className="text-sm font-semibold">Join the discussion</p>
          <p className="mt-1 text-xs leading-5 text-muted">Post, comment, and save threads with a free account.</p>
          <SignInButton className="btn-primary mt-3 w-full">
            <LogIn size={16} /> Sign in
          </SignInButton>
        </div>
      )}
    </nav>
  );
}

/** A member's favorites first, then the rest in the forum's own order. */
function favoritesFirst(all: Category[], favorites: string[]) {
  return [...all.filter((c) => favorites.includes(c.id)), ...all.filter((c) => !favorites.includes(c.id))];
}
