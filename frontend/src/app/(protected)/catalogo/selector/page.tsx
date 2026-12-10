import type { Metadata } from "next";
import { redirect } from "next/navigation";

import { Forbidden } from "@/components/forbidden";
import {
  fromQuery,
  pagingFromQuery,
  toPagedQuery,
} from "@/features/selector/selector-filters";
import { SelectorView } from "@/features/selector/selector-view";
import { can } from "@/lib/access";
import { getSession } from "@/lib/api/server";

export const metadata: Metadata = { title: "Selector de productos" };

export default async function SelectorPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const query = await searchParams;
  const filters = fromQuery(query);
  const paging = pagingFromQuery(query);
  // Layouts are not re-rendered on client navigation, so pages check too. The
  // lookup is memoized within a single request.
  const session = await getSession();
  if (session.status === "unauthenticated") {
    const search = toPagedQuery(filters, paging);
    const path = `/catalogo/selector${search ? `?${search}` : ""}`;
    redirect(`/login?next=${encodeURIComponent(path)}`);
  }
  if (session.status === "unavailable") {
    return null;
  }
  if (!can(session.user, "SELECTOR", "READ")) {
    return <Forbidden />;
  }
  // Every server render is a real navigation, such as the sidebar link, and
  // starts over from the URL. Filter changes only replace the URL on the
  // client, which renders nothing here, and the URL always holds the applied
  // filters, so a refresh restores the same search.
  return (
    <SelectorView
      key={crypto.randomUUID()}
      initialFilters={filters}
      initialPaging={paging}
    />
  );
}
