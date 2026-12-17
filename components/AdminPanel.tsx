"use client";

// The admin page: Reports, Members, Categories, Deleted, Activity log. Each tab loads its own list
// once, then every action changes the row on screen from the server's answer, with no reload.

import { useCallback, useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { ArrowDown, ArrowUp, Check, Flag, History, LayoutList, Pencil, Plus, Search, Trash2, Undo2, Users } from "lucide-react";
import { AdminBadge } from "./AuthorLine";
import Avatar from "./Avatar";
import { adminError, restoreThread } from "@/lib/admin";
import {
  adminCategories,
  adminCreateCategory,
  adminDeletedThreads,
  adminLog,
  adminMembers,
  adminDeleteCategory,
  adminOrderCategories,
  adminReports,
  adminResolveReport,
  adminSetMemberStatus,
  adminUpdateCategory,
} from "@/lib/api";
import { changeThread } from "@/lib/live";
import { refreshCategories, useMember } from "@/lib/member";
import {
  REASON_LABEL,
  ROLE_LABEL,
  type AdminCategory,
  type AdminMember,
  type CategoryInput,
  type LogEntry,
  type Paged,
  type Report,
  type ReportStatus,
  type ThreadRow,
} from "@/lib/types";
import { cx, timeAgo } from "@/lib/utils";
import { threadPath } from "@/lib/links";

const TABS = [
  { key: "reports", label: "Reports", icon: Flag },
  { key: "members", label: "Members", icon: Users },
  { key: "categories", label: "Categories", icon: LayoutList },
  { key: "deleted", label: "Deleted", icon: Trash2 },
  { key: "log", label: "Activity log", icon: History },
] as const;

type TabKey = (typeof TABS)[number]["key"];

export default function AdminPanel() {
  const asked = useSearchParams().get("tab");
  const tab: TabKey = TABS.some((t) => t.key === asked) ? (asked as TabKey) : "reports";

  return (
    <div className="@container space-y-3">
      {/* The tab is part of the address, so a tab can be linked to and Back works. */}
      {/* Always one row, every tab visible. With 600px of room or more: icon beside label, the five
          tabs sharing the full width equally. Narrower: five equal tabs with the icon above a smaller label, like a phone tab bar. */}
      <nav aria-label="Admin sections" className="grid grid-cols-5 gap-1 rounded-lg border border-line bg-surface p-1 @[600px]:flex">
        {TABS.map(({ key, label, icon: Icon }) => (
          <Link
            key={key}
            href={key === "reports" ? "/admin" : `/admin?tab=${key}`}
            aria-current={tab === key ? "page" : undefined}
            className={cx(
              "flex h-12 min-w-0 flex-col items-center justify-center gap-1 rounded-md text-[10px] font-medium whitespace-nowrap transition-colors @[400px]:text-xs @[600px]:h-8 @[600px]:flex-1 @[600px]:flex-row @[600px]:gap-1.5 @[600px]:px-3 @[600px]:text-sm",
              tab === key ? "bg-fg text-bg" : "text-muted hover:text-fg",
            )}
          >
            <Icon size={15} className="shrink-0" /> {label}
          </Link>
        ))}
      </nav>

      {tab === "reports" && <Reports />}
      {tab === "members" && <Members />}
      {tab === "categories" && <Categories />}
      {tab === "deleted" && <Deleted />}
      {tab === "log" && <ActivityLog />}
    </div>
  );
}

// ---- shared pieces ---------------------------------------------------------------------------

/**
 * A paged list: loads page 1 for `key`, "Show more" adds the next page. `setItems` lets an action
 * change a row in place from the server's answer.
 */
function usePaged<T>(key: string, load: (page: number) => Promise<Paged<T>>) {
  const [rows, setItems] = useState<T[] | null>(null);
  const [loadedKey, setLoadedKey] = useState<string | null>(null); // which list `rows` belongs to
  const items = loadedKey === key ? rows : null; // a new filter shows "loading", never the old list
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [hasMore, setHasMore] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const fetchPage = useCallback(
    (n: number, isCurrent: () => boolean = () => true) =>
      load(n)
        .then((result) => {
          if (!isCurrent()) return;
          setItems((list) => (n === 1 ? result.items : [...(list ?? []), ...result.items]));
          setLoadedKey(key);
          setTotal(result.total);
          setHasMore(result.hasMore);
          setPage(n);
          setError(null);
        })
        .catch((err) => isCurrent() && setError(adminError(err))),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [key],
  );

  useEffect(() => {
    let active = true;
    fetchPage(1, () => active);
    return () => {
      active = false;
    };
  }, [fetchPage]);

  return { items, setItems, total, setTotal, hasMore, error, setError, more: () => fetchPage(page + 1), reload: () => fetchPage(1) };
}

function Empty({ title, hint }: { title: string; hint: string }) {
  return (
    <div className="card px-6 py-12 text-center">
      <p className="font-medium">{title}</p>
      <p className="mt-1 text-sm text-muted">{hint}</p>
    </div>
  );
}

const Loading = () => <div className="h-40 animate-pulse rounded-lg bg-line" />;

const ErrorLine = ({ children }: { children: ReactNode }) =>
  children ? <p className="text-xs text-rose-600 dark:text-rose-400">{children}</p> : null;

function More({ show, onClick }: { show: boolean; onClick: () => void }) {
  if (!show) return null;
  return (
    <button type="button" onClick={onClick} className="btn-ghost w-full">
      Show more
    </button>
  );
}

/** A row of small choices (report status, log filter). */
function Pills<T extends string>({ value, options, onChange }: { value: T; options: Array<{ value: T; label: string }>; onChange: (v: T) => void }) {
  return (
    <div className="flex flex-wrap gap-1.5">
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          onClick={() => onChange(o.value)}
          aria-pressed={value === o.value}
          className={cx(
            "inline-flex h-7 cursor-pointer items-center rounded-md border px-2.5 text-xs font-medium transition-colors",
            value === o.value ? "border-fg bg-fg text-bg" : "border-line bg-surface text-muted hover:text-fg",
          )}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

const small = "btn-ghost h-7 gap-1.5 px-2.5 text-xs";
const danger = "text-rose-600 hover:bg-rose-50 dark:text-rose-400 dark:hover:bg-rose-950/40";

// ---- Reports ---------------------------------------------------------------------------------

const STATUSES: Array<{ value: ReportStatus; label: string }> = [
  { value: "open", label: "Open" },
  { value: "dismissed", label: "Dismissed" },
  { value: "actioned", label: "Thread deleted" },
];

function Reports() {
  const [status, setStatus] = useState<ReportStatus>("open");
  const list = usePaged<Report>(status, (page) => adminReports(status, page));
  const [confirming, setConfirming] = useState<string | null>(null); // report id waiting for a second click

  async function resolve(report: Report, action: "dismiss" | "delete_content") {
    list.setError(null);
    setConfirming(null);
    try {
      await adminResolveReport(report.id, action);
      if (action === "delete_content") {
        changeThread(report.threadId, { deleted: true }); // cards and the thread page drop it at once
        // Deleting the thread closes every open report on it, so they all leave this list.
        list.setItems((rows) => rows?.filter((r) => r.threadId !== report.threadId) ?? rows);
      } else {
        list.setItems((rows) =>
          rows
            ?.filter((r) => r.id !== report.id)
            .map((r) => (r.threadId === report.threadId ? { ...r, openCount: Math.max(1, r.openCount - 1) } : r)) ?? rows,
        );
      }
    } catch (err) {
      list.setError(adminError(err));
    }
  }

  return (
    <section className="space-y-3">
      <Pills value={status} options={STATUSES} onChange={setStatus} />
      <ErrorLine>{list.error}</ErrorLine>
      {list.items === null ? (
        <Loading />
      ) : list.items.length === 0 ? (
        <Empty
          title={status === "open" ? "No open reports" : "Nothing here"}
          hint={status === "open" ? "When a member reports a thread it is listed here." : "Resolved reports are kept here."}
        />
      ) : (
        <ul className="card divide-y divide-line">
          {list.items.map((r) => (
            <li key={r.id} className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center">
              <div className="min-w-0 flex-1">
                <p className="flex flex-wrap items-center gap-1.5 text-xs">
                  <span className="rounded-md bg-rose-50 px-1.5 py-0.5 font-medium text-rose-700 dark:bg-rose-950/50 dark:text-rose-300">
                    {REASON_LABEL[r.reason] ?? r.reason}
                  </span>
                  {r.status === "open" && r.openCount > 1 && <span className="text-muted">{r.openCount} open reports on this thread</span>}
                </p>
                <p className="mt-1.5 text-sm font-medium leading-snug">
                  {r.status === "actioned" ? (
                    r.threadTitle
                  ) : (
                    <Link href={threadPath({ id: r.threadId, title: r.threadTitle })} className="hover:underline">
                      {r.threadTitle}
                    </Link>
                  )}
                </p>
                <p className="mt-0.5 text-xs text-muted">
                  Reported by <span className="font-medium text-fg">{r.reporter}</span> ·{" "}
                  <time dateTime={r.createdAt} suppressHydrationWarning>
                    {timeAgo(r.createdAt)}
                  </time>
                </p>
              </div>
              {r.status === "open" && (
                <div className="flex shrink-0 gap-2">
                  <button type="button" onClick={() => resolve(r, "dismiss")} className={small}>
                    <Check size={13} /> Dismiss
                  </button>
                  {confirming === r.id ? (
                    <button type="button" onClick={() => resolve(r, "delete_content")} className="btn h-7 bg-rose-600 px-2.5 text-xs text-white hover:bg-rose-700">
                      Confirm delete
                    </button>
                  ) : (
                    <button type="button" onClick={() => setConfirming(r.id)} className={cx(small, danger)}>
                      <Trash2 size={13} /> Delete thread
                    </button>
                  )}
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
      <More show={list.hasMore} onClick={list.more} />
    </section>
  );
}

// ---- Members ---------------------------------------------------------------------------------

function Members() {
  const me = useMember();
  const [typed, setTyped] = useState("");
  const [q, setQ] = useState("");
  const list = usePaged<AdminMember>(q, (page) => adminMembers(q, page));

  function search(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setQ(typed.trim());
  }

  async function setStatus(member: AdminMember, status: AdminMember["status"]) {
    list.setError(null);
    try {
      const saved = await adminSetMemberStatus(member.id, status);
      list.setItems((rows) => rows?.map((m) => (m.id === saved.id ? saved : m)) ?? rows);
    } catch (err) {
      list.setError(adminError(err));
    }
  }

  return (
    <section className="space-y-3">
      <form onSubmit={search} className="flex gap-2">
        <div className="relative flex-1">
          <Search size={15} className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-muted" />
          <input value={typed} onChange={(e) => setTyped(e.target.value)} type="search" placeholder="Search by username" aria-label="Search members by username" className="input pl-9" />
        </div>
        <button type="submit" className="btn-ghost">
          Search
        </button>
      </form>
      <p className="text-xs text-muted">
        Blocking stops a member from signing in to the forum. Their AuditProRx account is not touched.
      </p>
      <ErrorLine>{list.error}</ErrorLine>
      {list.items === null ? (
        <Loading />
      ) : list.items.length === 0 ? (
        <Empty title="No members found" hint={q ? "Try a different username." : "Members appear here after their first sign-in."} />
      ) : (
        <ul className="card divide-y divide-line">
          {list.items.map((m) => {
            const isMe = m.username === me?.profile.username;
            const blocked = m.status === "inactive";
            return (
              <li key={m.id} className="flex flex-wrap items-center gap-3 p-3.5 sm:p-4">
                <Avatar username={m.username} />
                <div className="min-w-0 flex-1">
                  <p className="flex flex-wrap items-center gap-1.5 text-sm">
                    <span className={cx("font-medium", blocked && "text-muted line-through")}>{m.username}</span>
                    {m.admin ? <AdminBadge /> : <span className="text-xs text-muted">{ROLE_LABEL[m.role] ?? m.role}</span>}
                    {blocked && (
                      <span className="rounded-md bg-rose-50 px-1.5 py-0.5 text-[11px] font-medium text-rose-700 dark:bg-rose-950/50 dark:text-rose-300">
                        Blocked
                      </span>
                    )}
                    {isMe && <span className="text-xs text-muted">(you)</span>}
                  </p>
                  <p className="mt-0.5 text-xs text-muted tabular-nums">
                    Joined{" "}
                    <time dateTime={m.joinedAt} suppressHydrationWarning>
                      {timeAgo(m.joinedAt)}
                    </time>{" "}
                    · {m.threadCount} {m.threadCount === 1 ? "thread" : "threads"} · {m.commentCount}{" "}
                    {m.commentCount === 1 ? "comment" : "comments"}
                  </p>
                </div>
                {/* An admin cannot block themselves or another admin; the backend refuses it too. */}
                {!m.admin &&
                  !isMe &&
                  (blocked ? (
                    <button type="button" onClick={() => setStatus(m, "active")} className={small}>
                      <Undo2 size={13} /> Unblock
                    </button>
                  ) : (
                    <button type="button" onClick={() => setStatus(m, "inactive")} className={cx(small, danger)}>
                      Block
                    </button>
                  ))}
              </li>
            );
          })}
        </ul>
      )}
      <More show={list.hasMore} onClick={list.more} />
    </section>
  );
}

// ---- Categories ------------------------------------------------------------------------------

const BLANK: CategoryInput = { name: "", description: "", membersOnly: false, adminPostOnly: false };

function Categories() {
  const [items, setItems] = useState<AdminCategory[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [editing, setEditing] = useState<string | "new" | null>(null); // a category id, "new", or nothing open

  useEffect(() => {
    let active = true;
    adminCategories()
      .then((list) => active && setItems(list))
      .catch((err) => active && setError(adminError(err)));
    return () => {
      active = false;
    };
  }, []);

  /** After any change the sidebar and the post form read the list again, so they match. */
  const changed = () => void refreshCategories();

  async function move(index: number, by: -1 | 1) {
    if (!items) return;
    const next = [...items];
    const [row] = next.splice(index, 1);
    next.splice(index + by, 0, row);
    setItems(next); // moves at once
    setError(null);
    try {
      setItems(await adminOrderCategories(next.map((c) => c.id)));
      changed();
    } catch (err) {
      setItems(items); // refused: back to the saved order
      setError(adminError(err));
    }
  }

  async function save(input: CategoryInput, id?: string) {
    const saved = id ? await adminUpdateCategory(id, input) : await adminCreateCategory(input);
    setItems((list) => (id ? (list?.map((c) => (c.id === id ? saved : c)) ?? list) : [...(list ?? []), saved]));
    setEditing(null);
    changed();
  }

  /** Delete an empty category. The list changes only once the server has agreed. */
  async function remove(id: string) {
    await adminDeleteCategory(id);
    setItems((list) => list?.filter((c) => c.id !== id) ?? list);
    changed();
  }

  if (items === null) return error ? <ErrorLine>{error}</ErrorLine> : <Loading />;

  return (
    <section className="space-y-3">
      <p className="text-xs text-muted">
        The order here is the order in the sidebar. Only an empty category can be deleted: move its threads first
        (Edit on each thread). How To cannot be deleted.
      </p>
      <ErrorLine>{error}</ErrorLine>
      <ul className="card divide-y divide-line">
        {items.map((c, i) => (
          <li key={c.id} className="p-3.5 sm:p-4">
            {editing === c.id ? (
              <CategoryForm initial={c} submitLabel="Save" onCancel={() => setEditing(null)} onSubmit={(input) => save(input, c.id)} />
            ) : (
              <div className="flex items-start gap-3">
                <div className="flex shrink-0 flex-col gap-1">
                  <button type="button" onClick={() => move(i, -1)} disabled={i === 0} aria-label={`Move ${c.name} up`} className="btn-ghost h-6 w-6 px-0">
                    <ArrowUp size={12} />
                  </button>
                  <button type="button" onClick={() => move(i, 1)} disabled={i === items.length - 1} aria-label={`Move ${c.name} down`} className="btn-ghost h-6 w-6 px-0">
                    <ArrowDown size={12} />
                  </button>
                </div>
                <div className="min-w-0 flex-1">
                  <p className="flex flex-wrap items-center gap-1.5 text-sm">
                    <span className="font-medium">{c.name}</span>
                    {c.membersOnly && <span className="chip">Members only</span>}
                    {c.adminPostOnly && <span className="chip">Admins post only</span>}
                    <span className="text-xs text-muted tabular-nums">
                      · {c.threadCount} {c.threadCount === 1 ? "thread" : "threads"}
                    </span>
                  </p>
                  <p className="mt-0.5 text-xs leading-5 text-muted">{c.description || "No description."}</p>
                </div>
                <div className="flex shrink-0 flex-wrap justify-end gap-1.5">
                  <button type="button" onClick={() => setEditing(c.id)} className={small}>
                    <Pencil size={13} /> Edit
                  </button>
                  {c.slug !== "how-to" && <DeleteCategory category={c} onDelete={() => remove(c.id)} />}
                </div>
              </div>
            )}
          </li>
        ))}
      </ul>

      {editing === "new" ? (
        <div className="card p-4">
          <p className="mb-3 text-sm font-semibold">New category</p>
          <CategoryForm initial={BLANK} submitLabel="Add category" onCancel={() => setEditing(null)} onSubmit={(input) => save(input)} />
        </div>
      ) : (
        <button type="button" onClick={() => setEditing("new")} className="btn-ghost">
          <Plus size={15} /> Add category
        </button>
      )}
    </section>
  );
}

/** Delete with a confirmation. A category that still has threads only explains what to do first. */
function DeleteCategory({ category, onDelete }: { category: AdminCategory; onDelete: () => Promise<void> }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [error, setError] = useState<string | null>(null);
  const [deleting, setDeleting] = useState(false);
  const count = category.threadCount;

  async function confirm() {
    if (deleting) return;
    setDeleting(true);
    setError(null);
    try {
      await onDelete(); // the row leaves the list, and this dialog with it
    } catch (err) {
      setError(adminError(err));
      setDeleting(false);
    }
  }

  return (
    <>
      <button
        type="button"
        onClick={() => {
          setError(null);
          dialog.current?.showModal();
        }}
        aria-label={`Delete ${category.name}`}
        className={`${small} text-rose-600 hover:bg-rose-50 dark:text-rose-400 dark:hover:bg-rose-950/40`}
      >
        <Trash2 size={13} /> Delete
      </button>
      <dialog
        ref={dialog}
        onClick={(e) => {
          if (e.target === dialog.current) dialog.current.close(); // click on the backdrop closes
        }}
        className="m-auto w-[min(92vw,380px)] rounded-2xl border border-line bg-surface p-0 text-fg shadow-2xl backdrop:bg-black/50"
      >
        <div className="p-5">
          <h2 className="text-base font-semibold tracking-tight">
            {count > 0 ? "This category is not empty" : "Delete this category?"}
          </h2>
          <p className="mt-2 text-sm leading-6 text-muted">
            {count > 0
              ? `“${category.name}” has ${count} ${count === 1 ? "thread" : "threads"}. Move them to another category first (Edit on each thread), then delete it.`
              : `“${category.name}” will be removed from the sidebar and the post form. You cannot undo this.`}
          </p>
          <ErrorLine>{error}</ErrorLine>
          <div className="mt-4 flex justify-end gap-2">
            <button type="button" onClick={() => dialog.current?.close()} className="btn-ghost">
              {count > 0 ? "Close" : "Cancel"}
            </button>
            {count === 0 && (
              <button type="button" onClick={confirm} disabled={deleting} className="btn bg-rose-600 text-white hover:bg-rose-700">
                {deleting ? "Deleting…" : "Delete category"}
              </button>
            )}
          </div>
        </div>
      </dialog>
    </>
  );
}

function CategoryForm({
  initial,
  submitLabel,
  onSubmit,
  onCancel,
}: {
  initial: CategoryInput;
  submitLabel: string;
  onSubmit: (input: CategoryInput) => Promise<void>;
  onCancel: () => void;
}) {
  const [name, setName] = useState(initial.name);
  const [description, setDescription] = useState(initial.description);
  const [membersOnly, setMembersOnly] = useState(initial.membersOnly);
  const [adminPostOnly, setAdminPostOnly] = useState(initial.adminPostOnly);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (saving) return;
    if (!name.trim()) return setError("Give the category a name.");
    setSaving(true);
    setError(null);
    try {
      await onSubmit({ name: name.trim(), description: description.trim(), membersOnly, adminPostOnly });
    } catch (err) {
      setError(adminError(err));
      setSaving(false);
    }
  }

  const check = "flex cursor-pointer items-start gap-2 text-sm";

  return (
    <form onSubmit={submit} className="flex flex-col gap-3">
      <label className="block">
        <span className="text-xs font-medium">Name</span>
        <input value={name} onChange={(e) => setName(e.target.value)} maxLength={60} className="input mt-1.5" />
      </label>
      <label className="block">
        <span className="text-xs font-medium">Description</span>
        <input value={description} onChange={(e) => setDescription(e.target.value)} maxLength={200} className="input mt-1.5" />
      </label>
      <label className={check}>
        <input type="checkbox" checked={membersOnly} onChange={(e) => setMembersOnly(e.target.checked)} className="mt-1 accent-current" />
        <span>
          Members only <span className="block text-xs text-muted">Visitors do not see this category or its threads.</span>
        </span>
      </label>
      <label className={check}>
        <input type="checkbox" checked={adminPostOnly} onChange={(e) => setAdminPostOnly(e.target.checked)} className="mt-1 accent-current" />
        <span>
          Admins post only <span className="block text-xs text-muted">Members can read and comment, but only admins start threads.</span>
        </span>
      </label>
      <ErrorLine>{error}</ErrorLine>
      <div className="flex justify-end gap-2">
        <button type="button" onClick={onCancel} className="btn-ghost h-8 px-3 text-xs">
          Cancel
        </button>
        <button type="submit" disabled={saving} className="btn-primary h-8 px-3 text-xs">
          {saving ? "Saving…" : submitLabel}
        </button>
      </div>
    </form>
  );
}

// ---- Deleted threads -------------------------------------------------------------------------

function Deleted() {
  const list = usePaged<ThreadRow>("deleted", (page) => adminDeletedThreads(page));

  async function restore(thread: ThreadRow) {
    list.setError(null);
    try {
      await restoreThread(thread.id);
      list.setItems((rows) => rows?.filter((t) => t.id !== thread.id) ?? rows);
    } catch (err) {
      list.setError(adminError(err));
    }
  }

  return (
    <section className="space-y-3">
      <p className="text-xs text-muted">Deleted threads are hidden from everyone but never erased. Restoring one brings back its comments too.</p>
      <ErrorLine>{list.error}</ErrorLine>
      {list.items === null ? (
        <Loading />
      ) : list.items.length === 0 ? (
        <Empty title="No deleted threads" hint="A thread you delete is kept here so it can be restored." />
      ) : (
        <ul className="card divide-y divide-line">
          {list.items.map((t) => (
            <li key={t.id} className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center">
              <div className="min-w-0 flex-1">
                <p className="text-sm font-medium leading-snug">{t.title}</p>
                <p className="mt-0.5 flex flex-wrap items-center gap-x-1.5 text-xs text-muted">
                  <span className="chip">{t.category.name}</span>
                  <span>
                    by <span className="font-medium text-fg">{t.author.username}</span>
                  </span>
                  <span aria-hidden>·</span>
                  <span className="tabular-nums">
                    {t.commentCount} {t.commentCount === 1 ? "comment" : "comments"}
                  </span>
                </p>
              </div>
              <button type="button" onClick={() => restore(t)} className={cx(small, "shrink-0")}>
                <Undo2 size={13} /> Restore
              </button>
            </li>
          ))}
        </ul>
      )}
      <More show={list.hasMore} onClick={list.more} />
    </section>
  );
}

// ---- Activity log ----------------------------------------------------------------------------

// The filter sends the first part of the action name ("thread" matches thread.pin, thread.delete, ...).
const LOG_FILTERS = [
  { value: "", label: "All" },
  { value: "thread", label: "Threads" },
  { value: "comment", label: "Comments" },
  { value: "report", label: "Reports" },
  { value: "member", label: "Members" },
  { value: "category", label: "Categories" },
  { value: "admin", label: "Sign-ins" },
];

const VERB: Record<string, string> = {
  "thread.create": "posted",
  "thread.edit": "edited",
  "thread.pin": "pinned",
  "thread.unpin": "unpinned",
  "thread.lock": "locked",
  "thread.unlock": "unlocked",
  "thread.delete": "deleted the thread",
  "thread.restore": "restored the thread",
  "comment.delete": "deleted a comment by",
  "comment.restore": "restored a comment by",
  "report.dismiss": "dismissed a report on",
  "report.action": "deleted a reported thread:",
  "member.block": "blocked",
  "member.unblock": "unblocked",
  "category.create": "created the category",
  "category.update": "changed the category",
  "category.reorder": "reordered the categories",
  "category.delete": "deleted the category",
  "admin.signin": "signed in",
};

/** What the action was done to, and any extra note, from the small snapshot the backend stores with the log row. */
function logParts(e: LogEntry): { subject?: string; note?: string } {
  const d = (e.detail ?? {}) as Record<string, unknown>;
  const str = (v: unknown) => (Array.isArray(v) ? v.join(", ") : typeof v === "string" ? v : "");
  const quoted = (v: unknown) => (str(v) ? `“${str(v)}”` : undefined);
  const title = d.title ?? d.threadTitle ?? d.newTitle;
  const author = d.authorUsername ?? d.author;
  if (e.action.startsWith("comment.")) {
    const text = d.excerpt ?? d.text; // the prototype's sample data uses "text"
    return { subject: str(author), note: [text && `“${str(text)}”`, title && `in “${str(title)}”`].filter(Boolean).join(" ") };
  }
  if (e.action.startsWith("member.")) return { subject: str(d.username) };
  if (e.action === "category.reorder") return { note: str(d.order) };
  if (e.action.startsWith("category.")) return { subject: str(d.name), note: str(d.changed) && `Changed: ${str(d.changed)}` };
  if (e.action.startsWith("report.")) {
    const reason = str(d.reason);
    return { subject: quoted(title), note: reason && `Reason: ${REASON_LABEL[reason as keyof typeof REASON_LABEL] ?? reason}` };
  }
  if (e.action === "thread.edit") {
    const renamed = d.oldTitle && d.oldTitle !== d.newTitle;
    return { subject: quoted(title), note: [str(d.changed) && `Changed: ${str(d.changed)}`, renamed && `Was “${str(d.oldTitle)}”`].filter(Boolean).join(". ") };
  }
  if (e.action === "thread.create") return { subject: quoted(title), note: str(d.category) && `In ${str(d.category)}` };
  if (e.action.startsWith("thread.")) return { subject: quoted(title), note: str(author) && `Posted by ${str(author)}` };
  return {};
}

function ActivityLog() {
  const [filter, setFilter] = useState("");
  const list = usePaged<LogEntry>(filter, (page) => adminLog(page, filter));

  return (
    <section className="space-y-3">
      <Pills value={filter} options={LOG_FILTERS} onChange={setFilter} />
      <p className="text-xs text-muted">Every admin action is recorded here. Entries cannot be changed or removed.</p>
      <ErrorLine>{list.error}</ErrorLine>
      {list.items === null ? (
        <Loading />
      ) : list.items.length === 0 ? (
        <Empty title="Nothing recorded yet" hint="Admin actions will be listed here, newest first." />
      ) : (
        <ol className="card divide-y divide-line">
          {list.items.map((e) => {
            const { subject, note } = logParts(e);
            return (
              <li key={e.id} className="flex gap-3 p-3.5 sm:p-4">
                <Avatar username={e.admin} size="sm" className="mt-0.5" />
                <div className="min-w-0 flex-1 text-sm leading-6">
                  <p>
                    <span className="font-medium">{e.admin}</span> {VERB[e.action] ?? e.action}
                    {subject && <span className="font-medium"> {subject}</span>}
                  </p>
                  {note && <p className="text-xs leading-5 text-muted">{note}</p>}
                </div>
                <time dateTime={e.createdAt} title={new Date(e.createdAt).toLocaleString()} className="shrink-0 text-xs text-muted" suppressHydrationWarning>
                  {timeAgo(e.createdAt)}
                </time>
              </li>
            );
          })}
        </ol>
      )}
      <More show={list.hasMore} onClick={list.more} />
    </section>
  );
}
