// Thread addresses. A thread lives at /t/<words from its title>-<id>, for example
// /t/reject-79-refill-too-soon-on-a-vacation-supply-0d3f…. Only the id at the end finds the thread,
// so older addresses (just the id, or words from a title that was edited since) still work: the
// thread page sends them on to the current address with a permanent redirect.

const MOCK = process.env.NEXT_PUBLIC_USE_MOCK === "true" || !process.env.NEXT_PUBLIC_API_BASE_URL;
const ID_AT_END = /([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$/i;
const MAX_WORDS = 60; // characters of title words, so the address stays readable

/** "Reject 79: Refill Too Soon?" -> "reject-79-refill-too-soon". Cut at a word, never mid-word. */
export function titleWords(title: string): string {
  const words = title
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "") // é -> e
    .toLowerCase()
    .replace(/&/g, " and ")
    .replace(/['’]/g, "") // what's -> whats
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
  if (words.length <= MAX_WORDS) return words;
  const cut = words.slice(0, MAX_WORDS + 1);
  const lastBreak = cut.lastIndexOf("-");
  return (lastBreak > 20 ? cut.slice(0, lastBreak) : words.slice(0, MAX_WORDS)).replace(/-+$/, "");
}

/** The thread's own address. The prototype's sample ids are not real ids, so it keeps plain ids. */
export function threadPath(thread: { id: string; title?: string | null }): string {
  const words = MOCK || !thread.title ? "" : titleWords(thread.title);
  return words ? `/t/${words}-${thread.id}` : `/t/${thread.id}`;
}

/** The thread id inside an address segment, whatever words come before it. */
export function threadIdFrom(segment: string): string {
  if (MOCK) return segment;
  return segment.match(ID_AT_END)?.[1].toLowerCase() ?? segment;
}
