import { Suspense } from "react";
import AdminPanel from "@/components/AdminPanel";
import { AdminOnly, PageTitle } from "@/components/MemberBits";
import { NO_INDEX } from "@/lib/seo";

// Admin page: kept out of search results (also blocked in robots.txt).
export const metadata = { title: "Admin", robots: NO_INDEX };

export default function Page() {
  return (
    <div className="space-y-3">
      <PageTitle title="Admin" hint="Reports, members, categories, deleted threads, and the activity log." />
      <AdminOnly>
        {/* The open tab is read from the address, so the panel streams in behind Suspense. */}
        <Suspense fallback={<div className="h-96 animate-pulse rounded-lg bg-line" />}>
          <AdminPanel />
        </Suspense>
      </AdminOnly>
    </div>
  );
}
