// Shapes shared by the API client, the mock data, and every component.
// They match the JSON the forum-backend returns.

export type Tab = "latest" | "top" | "unanswered";

export type Role = "owner" | "pharmacist" | "technician" | "consultant" | "student" | "other";

export const ROLE_LABEL: Record<Role, string> = {
  owner: "Pharmacy Owner",
  pharmacist: "Pharmacist",
  technician: "Technician",
  consultant: "Consultant",
  student: "Student",
  other: "Other",
};

export type Category = {
  id: string;
  slug: string;
  name: string;
  description: string;
  threadCount: number;
  membersOnly?: boolean; // only signed-in members see it
  adminPostOnly?: boolean; // only admins can post in it (How To)
};

export type Author = {
  username: string;
  role: Role;
  verified: boolean; // true when the AuditProRx account has a pharmacy on file
  admin?: boolean; // an AuditProRx admin: shown with an Admin badge in place of the role
};

export type ThreadRow = {
  id: string;
  title: string;
  excerpt: string; // first ~180 characters of the body as plain text
  imageUrl?: string; // optional picture attached to the post
  category: Pick<Category, "slug" | "name">;
  author: Author;
  isPinned: boolean;
  isLocked: boolean;
  viewCount: number;
  commentCount: number;
  likeCount: number;
  lastActivityAt: string; // ISO date
  createdAt: string; // ISO date
  editedAt?: string | null; // set when an admin edited the thread
};

export type Comment = {
  id: string;
  author: Author;
  body: string; // sanitized HTML
  likeCount: number;
  likedByMe?: boolean;
  createdAt: string;
};

export type ThreadDetail = {
  thread: ThreadRow & { body: string }; // sanitized HTML
  comments: Comment[];
};

export type ThreadQuery = {
  tab: Tab;
  category?: string; // category slug
  q?: string; // search text
  page: number;
};

export type ThreadPage = {
  items: ThreadRow[];
  page: number;
  pageSize: number;
  total: number; // all matching threads, for the pagination bar
  hasMore: boolean;
};

export type LookupInput = { bin?: string; pcn?: string; group?: string };

export type LookupMatch = {
  bin: string;
  pcn: string;
  group: string;
  pbmName: string;
  payerType: string;
};

// ---- admin view ------------------------------------------------------------------------------

/** A page of rows, the shape every admin list returns. */
export type Paged<T> = { items: T[]; page: number; pageSize: number; total: number; hasMore: boolean };

export type ReportReason = "phi" | "spam" | "harassment" | "other";

export const REASON_LABEL: Record<ReportReason, string> = {
  phi: "Patient information (PHI)",
  spam: "Spam or advertising",
  harassment: "Harassment or abuse",
  other: "Something else",
};

export type ReportStatus = "open" | "dismissed" | "actioned";

export type Report = {
  id: string;
  threadId: string;
  threadTitle: string;
  reason: ReportReason;
  reporter: string; // username
  openCount: number; // open reports on the same thread
  status: ReportStatus;
  createdAt: string;
};

export type AdminMember = {
  id: string;
  username: string;
  role: Role;
  admin: boolean;
  status: "active" | "inactive"; // inactive = blocked on the forum only
  joinedAt: string;
  threadCount: number;
  commentCount: number;
};

export type AdminCategory = Category & { membersOnly: boolean; adminPostOnly: boolean };

export type CategoryInput = { name: string; description: string; membersOnly: boolean; adminPostOnly: boolean };

export type LogEntry = {
  id: string;
  admin: string; // username
  action: string; // for example "thread.pin"
  targetType: "thread" | "comment" | "report" | "member" | "category" | "admin";
  targetId: string;
  detail: Record<string, unknown>; // what the backend stored; keys depend on the action
  createdAt: string;
};

/** A published AuditProRx announcement. Read only on the forum. */
export type Announcement = {
  id: string;
  title: string;
  category: string;
  excerpt: string;
  content?: string; // sanitized HTML, only on the single-item route
  createdAt: string;
  updatedAt: string;
};
