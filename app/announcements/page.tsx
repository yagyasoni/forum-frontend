import { AnnouncementList } from "@/components/Announcements";
import { MembersOnly, PageTitle } from "@/components/MemberBits";
import { NO_INDEX } from "@/lib/seo";

// Members-only page: kept out of search results (also blocked in robots.txt).
export const metadata = { title: "Announcements", robots: NO_INDEX };

export default function Page() {
  return (
    <div className="space-y-3">
      <PageTitle title="Announcements" hint="News from AuditProRx. Read only." />
      <MembersOnly title="Announcements are for members">
        <AnnouncementList />
      </MembersOnly>
    </div>
  );
}
