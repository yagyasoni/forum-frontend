import { getCategories } from "@/lib/api";
import SidebarNav from "./SidebarNav";

/** Left column: loads the categories, the client nav highlights the active one. */
export default async function Sidebar() {
  const categories = await getCategories();

  return (
    /*
      The sidebar (Home, categories, and for visitors the Join card) sticks under the top bar and
      stays exactly where it is while the threads scroll. Nothing in it moves on scroll.
    */
    <aside className="hidden w-60 shrink-0 md:flex md:flex-col">
      <div className="sticky top-20">
        <SidebarNav categories={categories} />
      </div>
    </aside>
  );
}
