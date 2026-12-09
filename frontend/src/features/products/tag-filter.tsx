"use client";

import { ChevronDownIcon, RotateCwIcon, SearchIcon } from "lucide-react";
import { Popover as PopoverPrimitive } from "radix-ui";
import { useCallback, useEffect, useId, useRef, useState } from "react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { normalizeName } from "@/features/catalog/normalize-name";
import { useResource } from "@/hooks/use-resource";
import { api } from "@/lib/api/client";
import type { TagDimension } from "@/lib/api/types";

/** Tags that the API accepts in one product filter. */
const MAX_FILTER_TAGS = 20;
const HINT = "Coinciden todas las etiquetas elegidas.";

interface TagFilterProps {
  value: number[];
  onChange: (tagIds: number[]) => void;
}

/**
 * The dimensions with the tags that match the search: a dimension whose name
 * matches keeps all its tags. Dimensions left without tags are dropped.
 */
function filterDimensions(
  dimensions: TagDimension[],
  search: string,
): TagDimension[] {
  const term = normalizeName(search);
  return dimensions.flatMap((dimension) => {
    const tags =
      term === "" || normalizeName(dimension.name).includes(term)
        ? dimension.tags
        : dimension.tags.filter((tag) =>
            normalizeName(tag.name).includes(term),
          );
    return tags.length === 0 ? [] : [{ ...dimension, tags }];
  });
}

/** Product filter by classification tags; products must have all of them. */
export function TagFilter({ value, onChange }: TagFilterProps) {
  const id = useId();
  const hintId = `${id}-hint`;
  const searchRef = useRef<HTMLInputElement>(null);
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState("");

  const load = useCallback(
    (signal: AbortSignal) => api.tags.list(false, signal),
    [],
  );
  const dimensions = useResource(load);
  const offered = dimensions.value;

  // A tag deactivated since it was chosen is no longer offered, so it could
  // not be unticked: it leaves the filter.
  useEffect(() => {
    if (!offered) return;
    const ids = new Set(
      offered.flatMap((dimension) => dimension.tags.map((tag) => tag.id)),
    );
    const kept = value.filter((tagId) => ids.has(tagId));
    if (kept.length !== value.length) onChange(kept);
  }, [offered, value, onChange]);

  if (dimensions.error && !offered) {
    return (
      <Button
        variant="outline"
        className="h-9"
        title={dimensions.error.message}
        onClick={dimensions.reload}
      >
        <RotateCwIcon aria-hidden="true" />
        Reintentar etiquetas
      </Button>
    );
  }

  const selected = new Set(value);
  const full = value.length >= MAX_FILTER_TAGS;
  const shown = offered ? filterDimensions(offered, search) : [];

  function toggle(tagId: number, checked: boolean) {
    onChange(
      checked ? [...value, tagId] : value.filter((item) => item !== tagId),
    );
  }

  return (
    <PopoverPrimitive.Root
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        // Each opening starts with the whole list.
        if (!next) setSearch("");
      }}
    >
      <p id={hintId} className="sr-only">
        {HINT}
      </p>
      <PopoverPrimitive.Trigger asChild>
        <Button
          variant="outline"
          className="h-9 justify-between"
          disabled={offered === null}
          aria-describedby={hintId}
        >
          {offered === null ? (
            "Cargando etiquetas…"
          ) : (
            <span>
              <span className="sr-only">Filtrar por</span>{" "}
              {value.length === 0 ? "Etiquetas" : `Etiquetas (${value.length})`}
            </span>
          )}
          <ChevronDownIcon aria-hidden="true" />
        </Button>
      </PopoverPrimitive.Trigger>
      <PopoverPrimitive.Portal>
        <PopoverPrimitive.Content
          align="start"
          sideOffset={4}
          collisionPadding={8}
          aria-describedby={hintId}
          className="z-50 flex w-72 flex-col rounded-md border bg-popover text-sm text-popover-foreground shadow-md"
          onOpenAutoFocus={(event) => {
            event.preventDefault();
            searchRef.current?.focus();
          }}
        >
          {/* Pinned above the scrolling options. */}
          <div className="border-b p-2">
            <div className="relative">
              <SearchIcon
                aria-hidden="true"
                className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground"
              />
              <Input
                ref={searchRef}
                type="search"
                aria-label="Buscar etiqueta"
                placeholder="Buscar etiqueta…"
                autoComplete="off"
                className="pl-8"
                value={search}
                onChange={(event) => setSearch(event.target.value)}
              />
            </div>
            <p aria-hidden="true" className="px-1 pt-1.5 text-xs text-muted-foreground">
              {HINT}
            </p>
          </div>
          <div className="max-h-72 overflow-y-auto p-1">
            {shown.length === 0 ? (
              <p className="px-2 py-1.5 text-muted-foreground">Sin resultados.</p>
            ) : (
              shown.map((dimension) => {
                const labelId = `${id}-dimension-${dimension.id}`;
                return (
                  <div
                    key={dimension.id}
                    role="group"
                    aria-labelledby={labelId}
                    className="not-first:mt-1 not-first:border-t not-first:pt-1"
                  >
                    <p
                      id={labelId}
                      className="px-2 py-1.5 text-xs font-medium text-muted-foreground"
                    >
                      {dimension.name}
                    </p>
                    {dimension.tags.map((tag) => {
                      const checked = selected.has(tag.id);
                      const disabled = full && !checked;
                      return (
                        <label
                          key={tag.id}
                          className="flex cursor-pointer items-center gap-2 rounded-sm px-2 py-1.5 hover:bg-accent hover:text-accent-foreground has-disabled:cursor-not-allowed has-disabled:opacity-50 has-disabled:hover:bg-transparent"
                        >
                          <input
                            type="checkbox"
                            className="size-4 shrink-0 accent-primary"
                            checked={checked}
                            disabled={disabled}
                            onChange={(event) =>
                              toggle(tag.id, event.target.checked)
                            }
                          />
                          <span className="truncate">{tag.name}</span>
                        </label>
                      );
                    })}
                  </div>
                );
              })
            )}
          </div>
        </PopoverPrimitive.Content>
      </PopoverPrimitive.Portal>
    </PopoverPrimitive.Root>
  );
}
