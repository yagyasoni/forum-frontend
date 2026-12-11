import { Suspense } from "react";
import { AnnouncementView } from "@/components/Announcements";
import { MembersOnly } from "@/components/MemberBits";
import { NO_INDEX } from "@/lib/seo";

// Members-only page: kept out of search results (also blocked in robots.txt).
export const metadata = { title: "Announcement", robots: NO_INDEX };

export default function Page() {
  return (
    <MembersOnly title="Announcements are for members">
      {/* The announcement id is read from the address in the browser, so this streams in. */}
      <Suspense fallback={<div className="h-64 animate-pulse rounded-lg bg-line" />}>
        <AnnouncementView />
      </Suspense>
    </MembersOnly>
  );
}
