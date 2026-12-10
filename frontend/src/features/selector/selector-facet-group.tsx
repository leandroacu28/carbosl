"use client";

import { ChevronDownIcon, SearchIcon } from "lucide-react";
import { useId, useState, type ReactNode } from "react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { normalizeName } from "@/features/catalog/normalize-name";

export const NO_PRODUCTS = "Sin productos con los filtros actuales";
/** Choices shown before "Ver más". */
export const VISIBLE_ITEMS = 5;
/** Groups with this many choices or more get their own search box. */
export const SEARCHABLE_FROM = 11;

export type FacetItem = { id: number; label: string; count: number };

/**
 * A folded section of the panel. It opens by itself only when it mounts
 * with something in use; after that the advisor decides, so choosing or
 * typing never folds it.
 */
export function PanelSection({
  summary,
  initiallyOpen,
  onOpen,
  children,
}: {
  summary: ReactNode;
  initiallyOpen: boolean;
  /** Called each time the advisor opens the section. */
  onOpen?: () => void;
  children: ReactNode;
}) {
  const [open, setOpen] = useState(initiallyOpen);
  return (
    <details
      open={open}
      onToggle={(event) => {
        const next = event.currentTarget.open;
        if (next && !open) onOpen?.();
        setOpen(next);
      }}
      className="group rounded-lg border bg-card shadow-xs transition-colors open:border-primary/30"
    >
      {/* The chevron, not the native triangle, signals it unfolds. */}
      <summary className="flex cursor-pointer list-none items-center justify-between gap-2 rounded-lg p-3 text-sm font-medium transition-colors outline-none select-none group-open:rounded-b-none group-open:bg-muted/60 hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50 [&::-webkit-details-marker]:hidden">
        <span>{summary}</span>
        <ChevronDownIcon
          aria-hidden="true"
          className="size-4 shrink-0 text-muted-foreground transition-transform group-open:rotate-180"
        />
      </summary>
      <div className="border-t p-3">{children}</div>
    </details>
  );
}

/**
 * Chosen first, then the ones with more products; the ones that give no
 * product last. Ties keep the order of the API.
 */
export function orderItems(
  items: FacetItem[],
  selected: readonly number[],
): FacetItem[] {
  const rank = (item: FacetItem) => (selected.includes(item.id) ? 0 : 1);
  return items
    .map((item, index) => ({ item, index }))
    .sort(
      (a, b) =>
        rank(a.item) - rank(b.item) ||
        b.item.count - a.item.count ||
        a.index - b.index,
    )
    .map(({ item }) => item);
}

/**
 * The items in a frozen order: the ones that left the facet drop out and
 * new ones go last, in the order of the API.
 */
function applyOrder(items: FacetItem[], order: readonly number[]): FacetItem[] {
  const byId = new Map(items.map((item) => [item.id, item]));
  const known = new Set(order);
  return [
    ...order.flatMap((id) => byId.get(id) ?? []),
    ...items.filter((item) => !known.has(item.id)),
  ];
}

type Frozen = { order: number[]; limit: number };

function freeze(items: FacetItem[], selected: readonly number[]): Frozen {
  return {
    order: orderItems(items, selected).map((item) => item.id),
    // Every choice made so far fits in the folded view.
    limit: Math.max(VISIBLE_ITEMS, selected.length),
  };
}

const plural = (count: number, one: string, many: string) =>
  `${count} ${count === 1 ? one : many}`;

/**
 * The choices of one attribute or tag dimension. The order is taken when
 * the group mounts or opens, the search changes or "Ver más" is used, never
 * while choosing: a choice stays where it was clicked, and so does the
 * focus.
 */
export function FacetGroup({
  legend,
  items,
  selected: given,
  onChange,
}: {
  legend: string;
  items: FacetItem[];
  selected: number[];
  onChange: (ids: number[]) => void;
}) {
  const id = useId();
  // Ids of other groups or gone from the facet are not shown nor counted.
  const selected = given.filter((value) =>
    items.some((item) => item.id === value),
  );
  const [expanded, setExpanded] = useState(false);
  const [query, setQuery] = useState("");
  const [frozen, setFrozen] = useState(() => freeze(items, selected));
  const refreeze = () => setFrozen(freeze(items, selected));

  const ordered = applyOrder(items, frozen.order);
  const searchable = items.length >= SEARCHABLE_FROM;
  const needle = searchable ? normalizeName(query) : "";
  const searching = needle !== "";
  const matches = (item: FacetItem) =>
    normalizeName(item.label).includes(needle);
  const lastSelected = ordered.findLastIndex((item) =>
    selected.includes(item.id),
  );
  const limit = Math.max(frozen.limit, lastSelected + 1);
  const visible = searching
    ? ordered.filter(matches)
    : expanded
      ? ordered
      : ordered.slice(0, limit);
  const hidden = ordered.length - limit;
  const hiddenSelected = searching
    ? ordered.filter((item) => selected.includes(item.id) && !matches(item))
        .length
    : 0;

  const count = selected.length;
  const summary = (
    <>
      {legend}
      {count > 0 && (
        <>
          <span aria-hidden="true"> ({count})</span>
          <span className="sr-only">
            {count === 1 ? ", 1 elegida" : `, ${count} elegidas`}
          </span>
        </>
      )}
    </>
  );

  return (
    <PanelSection
      summary={summary}
      initiallyOpen={count > 0}
      onOpen={refreeze}
    >
      <fieldset className="flex flex-col gap-2">
        <legend className="sr-only">{legend}</legend>
        <span id={`${id}-none`} hidden>
          {NO_PRODUCTS}
        </span>
        {searchable && (
          <>
            <div className="relative">
              <SearchIcon
                aria-hidden="true"
                className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground"
              />
              <Input
                type="search"
                className="h-8 bg-card pl-8"
                placeholder="Buscar…"
                autoComplete="off"
                aria-label={`Buscar en ${legend}`}
                aria-controls={`${id}-list`}
                value={query}
                onChange={(event) => {
                  setQuery(event.target.value);
                  refreeze();
                }}
              />
            </div>
            {/*
              Rendered before the search, so the count is announced; kept
              out of the layout, not out of the tree, while empty.
            */}
            <p
              role="status"
              className={
                searching ? "text-xs text-muted-foreground" : "sr-only"
              }
            >
              {searching &&
                (visible.length === 0
                  ? "Sin resultados."
                  : plural(visible.length, "resultado", "resultados"))}
            </p>
          </>
        )}
        <div
          id={`${id}-list`}
          className={
            searching
              ? "-mx-1 flex max-h-60 flex-col gap-1.5 overflow-y-auto px-1"
              : "flex flex-col gap-1.5"
          }
        >
          {visible.map((item) => {
            const checked = selected.includes(item.id);
            // A choice that gives no product is shown but cannot be taken.
            const disabled = item.count === 0 && !checked;
            return (
              <label
                key={item.id}
                htmlFor={`${id}-${item.id}`}
                className="flex items-center gap-2 text-sm has-disabled:text-muted-foreground"
                title={disabled ? NO_PRODUCTS : undefined}
              >
                <input
                  id={`${id}-${item.id}`}
                  type="checkbox"
                  value={item.id}
                  className="size-4 accent-primary"
                  checked={checked}
                  disabled={disabled}
                  aria-describedby={disabled ? `${id}-none` : undefined}
                  onChange={(event) =>
                    // From what was given, so ids of other groups are kept.
                    onChange(
                      event.target.checked
                        ? [...given, item.id]
                        : given.filter((value) => value !== item.id),
                    )
                  }
                />
                <span className="flex-1">{item.label}</span>
                <span className="text-xs text-muted-foreground tabular-nums">
                  {item.count}
                  <span className="sr-only">
                    {item.count === 1 ? " producto" : " productos"}
                  </span>
                </span>
              </label>
            );
          })}
        </div>
        {hiddenSelected > 0 && (
          <p className="text-xs text-muted-foreground">
            {hiddenSelected === 1
              ? "1 elegida oculta por la búsqueda"
              : `${hiddenSelected} elegidas ocultas por la búsqueda`}
          </p>
        )}
        {!searching && hidden > 0 && (
          <Button
            type="button"
            variant="link"
            size="sm"
            className="h-auto w-fit p-0"
            aria-expanded={expanded}
            aria-controls={`${id}-list`}
            onClick={() => {
              setExpanded((value) => !value);
              refreeze();
            }}
          >
            {expanded ? "Ver menos" : `Ver más (${hidden})`}
          </Button>
        )}
      </fieldset>
    </PanelSection>
  );
}
