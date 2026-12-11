import { Suspense } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import FilterStrip from "@/components/FilterStrip";
import LookupBox from "@/components/LookupBox";
import { HomeIntro, LocalPosts } from "@/components/MemberBits";
import MemberCategory from "@/components/MemberCategory";
import ThreadList from "@/components/ThreadList";
import { getCategories, getThreads } from "@/lib/api";
import type { Tab, ThreadQuery } from "@/lib/types";
import { homeHref } from "@/lib/utils";
import { HOME_DESCRIPTION, HOME_TITLE, jsonLd, openGraph, siteJsonLd } from "@/lib/seo";

export default function Page(props: PageProps<"/">) {
  // searchParams is request data, so the part that reads it streams in behind Suspense.
  return (
    <>
      {/* Structured data: who runs the site, and its search. Part of the static shell. */}
      <script type="application/ld+json" dangerouslySetInnerHTML={jsonLd(siteJsonLd())} />
      <Suspense fallback={<HomeSkeleton />}>
        <Home searchParams={props.searchParams} />
      </Suspense>
    </>
  );
}

/**
 * Title, description and canonical address for each view of the list. Search results, the
 * Top/Unanswered tabs and members-only categories are kept out of the index (see next.config.ts),
 * so they get no canonical link.
 */
export async function generateMetadata(props: PageProps<"/">): Promise<Metadata> {
  const query = parseQuery(await props.searchParams);
  const pageSuffix = query.page > 1 ? ` (page ${query.page})` : "";

  if (query.q) return { title: `Search: ${query.q}`, robots: { index: false, follow: true } };

  const indexable = query.tab === "latest";
  const canonical = homeHref({ category: query.category, page: query.page });

  if (query.category) {
    const category = (await getCategories().catch(() => [])).find((c) => c.slug === query.category);
    if (!category) return { robots: { index: false, follow: true } };
    const title = `${category.name}: questions and answers from independent pharmacies${pageSuffix}`;
    const description = `${category.description} Questions and answers from independent pharmacy owners, pharmacists, and technicians.`;
    return {
      title: { absolute: title },
      description,
      ...(indexable ? { alternates: { canonical } } : { robots: { index: false, follow: true } }),
      openGraph: openGraph({ title, description, url: canonical }),
    };
  }

  const title = `${HOME_TITLE}${pageSuffix}`;
  return {
    title: { absolute: title },
    description: HOME_DESCRIPTION,
    ...(indexable ? { alternates: { canonical } } : { robots: { index: false, follow: true } }),
    openGraph: openGraph({ title, description: HOME_DESCRIPTION, url: canonical }),
  };
}

async function Home({ searchParams }: { searchParams: PageProps<"/">["searchParams"] }) {
  const query = parseQuery(await searchParams);
  await connection(); // "5h ago" labels use the current time, so render this at request time
  // Announcements used to be a category here; it is its own read-only page now.
  if (query.category === "announcements") redirect("/announcements");
  const [categories, threads] = await Promise.all([getCategories(), getThreads(query)]);
  if (query.category && !query.q && !categories.some((c) => c.slug === query.category)) {
    // Not one of the public categories, so it is members-only (How To) or does not exist. The server
    // never sees the member's login, so the member's browser loads the list.
    return (
      <div className="space-y-3">
        <FilterStrip query={query} categories={categories} />
        <MemberCategory query={query} />
      </div>
    );
  }
  const isHome = !query.category && !query.q; // the welcome card and lookup show here only

  const category = categories.find((c) => c.slug === query.category);

  return (
    <div className="space-y-3">
      {/* One heading per view for search engines and screen readers. Home's is in the welcome card. */}
      {query.q ? (
        <h1 className="sr-only">Search results for {query.q}</h1>
      ) : category ? (
        <h1 className="sr-only">{category.name}</h1>
      ) : null}

      {isHome && (
        /* Two cards, one row: community on the left, payer lookup on the right. Stacked below laptop width. */
        <div className="grid gap-3 lg:grid-cols-[minmax(0,1fr)_300px]">
          <HomeIntro />
          <LookupBox />
        </div>
      )}

      <FilterStrip query={query} categories={categories} />

      {query.q && (
        <p className="flex items-center justify-between gap-3 text-sm text-muted">
          <span>
            Results for <strong className="text-fg">“{query.q}”</strong>
          </span>
          <Link href={homeHref({ ...query, q: undefined, page: 1 })} className="hover:text-fg">
            Clear search
          </Link>
        </p>
      )}

      {/* Threads the member posted since this list was loaded, so they show without a reload. */}
      {query.tab === "latest" && query.page === 1 && !query.q && (
        <LocalPosts category={query.category} alreadyListed={threads.items.map((t) => t.id)} />
      )}

      {threads.items.length > 0 ? (
        <ThreadList page={threads} query={query} />
      ) : threads.total > 0 ? (
        // The page number is past the last page, for example an old link after threads were removed.
        <div className="card px-6 py-12 text-center">
          <p className="font-medium">Nothing on page {query.page}</p>
          <p className="mt-1 text-sm text-muted">
            There are {threads.total} threads here, on {Math.ceil(threads.total / threads.pageSize)}{" "}
            {Math.ceil(threads.total / threads.pageSize) === 1 ? "page" : "pages"}.
          </p>
          <Link href={homeHref({ ...query, page: 1 })} className="btn-primary mt-4 h-8 px-3 text-xs">
            Go to page 1
          </Link>
        </div>
      ) : (
        <div className="card px-6 py-12 text-center">
          <p className="font-medium">No threads here yet</p>
          <p className="mt-1 text-sm text-muted">
            {query.q ? "Try a different word or clear the search." : "Try another tab or category."}
          </p>
        </div>
      )}
    </div>
  );
}

const TABS: Tab[] = ["latest", "top", "unanswered"];

/** Turn the URL query string into a typed query with safe defaults. */
function parseQuery(sp: Record<string, string | string[] | undefined>): ThreadQuery {
  const first = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? "";
  const tab = first(sp.tab) as Tab;
  const page = Number.parseInt(first(sp.page), 10);
  return {
    tab: TABS.includes(tab) ? tab : "latest",
    category: first(sp.category) || undefined,
    q: first(sp.q).trim() || undefined,
    page: Number.isFinite(page) && page > 0 ? page : 1,
  };
}

function HomeSkeleton() {
  return (
    <div className="animate-pulse space-y-4">
      <div className="h-24 rounded-xl bg-line" />
      <div className="h-9 w-64 rounded-lg bg-line" />
      <div className="h-28 rounded-xl bg-line" />
      <div className="card divide-y divide-line">
        {Array.from({ length: 6 }, (_, i) => (
          <div key={i} className="h-16" />
        ))}
      </div>
    </div>
  );
}
