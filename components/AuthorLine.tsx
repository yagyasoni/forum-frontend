import { BadgeCheck, ShieldCheck } from "lucide-react";
import { ROLE_LABEL, type Author } from "@/lib/types";

/** The Admin badge. An admin shows this in place of a role label. */
export function AdminBadge() {
  return (
    <span className="inline-flex items-center gap-0.5 rounded bg-fg px-1.5 py-px text-[10.5px] font-semibold text-bg">
      <ShieldCheck size={11} /> Admin
    </span>
  );
}

/** Role label for a member, the Admin badge for an admin. */
export function RoleTag({ author }: { author: Pick<Author, "role" | "admin"> }) {
  return author.admin ? <AdminBadge /> : <span className="text-muted">{ROLE_LABEL[author.role]}</span>;
}

/** Username, role (or the Admin badge), and the Verified Pharmacy mark. */
export default function AuthorLine({ author }: { author: Author }) {
  return (
    <span className="inline-flex flex-wrap items-center gap-1.5">
      <span className="font-medium text-fg">{author.username}</span>
      <RoleTag author={author} />
      {author.verified && !author.admin && (
        <span className="inline-flex items-center gap-0.5 text-xs text-accent">
          <BadgeCheck size={13} /> Verified Pharmacy
        </span>
      )}
    </span>
  );
}
