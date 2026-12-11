import { Suspense } from "react";
import EditPost from "@/components/EditPost";
import { AdminOnly, PageTitle } from "@/components/MemberBits";
import { getCategories } from "@/lib/api";
import { NO_INDEX } from "@/lib/seo";

// Admin page: kept out of search results.
export const metadata = { title: "Edit post", robots: NO_INDEX };

export default function Page() {
  return (
    <div className="space-y-3">
      <PageTitle title="Edit post" hint="Members see the change at once. The post is marked as edited." />
      <AdminOnly>
        {/* The thread id comes from the address and the categories from the API, so this streams in. */}
        <Suspense fallback={<div className="h-96 animate-pulse rounded-lg bg-line" />}>
          <Form />
        </Suspense>
      </AdminOnly>
    </div>
  );
}

async function Form() {
  return <EditPost categories={await getCategories()} />;
}
