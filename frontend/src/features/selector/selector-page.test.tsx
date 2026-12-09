import { render, screen, waitFor } from "@testing-library/react";
import type { ReactElement } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import SelectorPage from "@/app/(protected)/catalogo/selector/page";
import { api } from "@/lib/api/client";
import type { SelectorResult, SelectorSearchInput } from "@/lib/api/types";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }),
  redirect: vi.fn(),
}));
vi.mock("@/lib/api/server", () => ({
  getSession: () =>
    Promise.resolve({
      status: "authenticated",
      user: { id: 1, username: "lacuna", role: "MASTER" },
    }),
}));

const empty: SelectorResult = {
  items: [],
  total: 0,
  facets: { tags: [], options: [], numeric: [] },
  excludedForMissingData: [],
  page: 1,
  pageSize: 20,
};

const page = (query: Record<string, string>) =>
  SelectorPage({ searchParams: Promise.resolve(query) }) as Promise<ReactElement>;

const requests = () =>
  vi
    .mocked(api.selector.search)
    .mock.calls.map(([input]) => input as SelectorSearchInput);

/** Filters sent, without the page. */
const bodies = () =>
  requests().map((input) => {
    const filters = { ...input };
    delete filters.page;
    delete filters.pageSize;
    return filters;
  });

beforeEach(() => {
  vi.restoreAllMocks();
  window.history.replaceState(null, "", "/catalogo/selector");
  vi.spyOn(api.sectors, "list").mockResolvedValue({
    items: [],
    total: 0,
    page: 1,
    pageSize: 100,
  });
  vi.spyOn(api.categories, "list").mockResolvedValue({
    items: [],
    total: 0,
    page: 1,
    pageSize: 100,
  });
  vi.spyOn(api.selector, "search").mockResolvedValue(empty);
});

describe("SelectorPage", () => {
  it("reads the filters from the URL", async () => {
    render(await page({ q: "carbo", tags: "6" }));
    await waitFor(() =>
      expect(bodies().at(-1)).toEqual({ search: "carbo", tagIds: [6] }),
    );
    expect(screen.getByLabelText("Buscar")).toHaveValue("carbo");
  });

  it("reads the page from the URL", async () => {
    vi.mocked(api.selector.search).mockResolvedValue({
      ...empty,
      total: 120,
      page: 2,
      pageSize: 50,
    });
    render(await page({ tags: "6", page: "2", pageSize: "50" }));
    await waitFor(() =>
      expect(requests().at(-1)).toEqual({ tagIds: [6], page: 2, pageSize: 50 }),
    );
    expect(window.location.search).toBe("?tags=6&page=2&pageSize=50");
  });

  it("falls back to the first 20 for an invalid page", async () => {
    render(await page({ page: "-1", pageSize: "10" }));
    await waitFor(() =>
      expect(requests().at(-1)).toEqual({ page: 1, pageSize: 20 }),
    );
    expect(window.location.search).toBe("");
  });

  it("starts over on every navigation, even to the same address", async () => {
    const first = await page({});
    const second = await page({});
    expect(first.key).not.toBe(second.key);

    const view = render(await page({ q: "carbo" }));
    await waitFor(() => expect(bodies().at(-1)).toEqual({ search: "carbo" }));
    // The sidebar link to the bare page.
    view.rerender(await page({}));
    await waitFor(() => expect(bodies().at(-1)).toEqual({}));
    expect(screen.getByLabelText("Buscar")).toHaveValue("");
  });
});
