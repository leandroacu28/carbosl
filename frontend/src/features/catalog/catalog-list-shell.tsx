"use client";

import { PlusIcon, SearchIcon, XIcon } from "lucide-react";

import { ListFooter } from "@/components/list/list-footer";
import { ListSkeleton } from "@/components/list/list-parts";
import { PageEyebrow } from "@/components/page-eyebrow";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import type { Page, PageParams } from "@/lib/api/types";

/** The part of usePagedList that the shell uses. */
interface ListState<T> {
  query: string;
  setQuery: (query: string) => void;
  filter: PageParams;
  changeFilter: (changes: { pageSize: number }) => void;
  goToPage: (page: number) => void;
  data: Page<T> | null;
  error: string | null;
  loading: boolean;
  pageCount: number;
  reload: () => void;
}

interface CatalogListShellProps<T> {
  /** Prefix for element ids. */
  id: string;
  /** Path of the list's section, for the eyebrow above the title. */
  section: string;
  title: string;
  /** Singular and plural, lowercase: ["sector", "sectores"]. */
  nouns: readonly [string, string];
  list: ListState<T>;
  /** Omitted when the user cannot create. */
  create?: {
    label: string;
    onClick: (trigger: HTMLElement) => void;
  };
  createRef: React.Ref<HTMLButtonElement>;
  search: {
    label: string;
    placeholder: string;
  };
  searchRef: React.Ref<HTMLInputElement>;
  /** Filters shown next to the search. */
  filters?: React.ReactNode;
  /** Whether a filter other than the search is applied. */
  filtered: boolean;
  onClear: () => void;
  emptyText: string;
  table: React.ReactNode;
}

/** Title, filters, table and pagination of a catalog list. */
export function CatalogListShell<T>({
  id,
  section,
  title,
  nouns,
  list,
  create,
  createRef,
  search,
  searchRef,
  filters,
  filtered,
  onClear,
  emptyText,
  table,
}: CatalogListShellProps<T>) {
  const { query, setQuery, filter, data, error, loading, pageCount } = list;
  const anyFilter = query.trim() !== "" || filtered;

  return (
    <>
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <PageEyebrow section={section} />
          <h1 className="text-2xl font-semibold tracking-tight">{title}</h1>
        </div>
        {create && (
          <Button
            ref={createRef}
            size="lg"
            onClick={(event) => create.onClick(event.currentTarget)}
          >
            <PlusIcon aria-hidden="true" />
            {create.label}
          </Button>
        )}
      </div>

      <div className="mt-4 flex flex-wrap gap-3">
        <div className="relative w-full sm:max-w-sm">
          <SearchIcon
            aria-hidden="true"
            className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground"
          />
          <Input
            ref={searchRef}
            type="search"
            className="h-9 bg-card pl-8"
            aria-label={search.label}
            placeholder={search.placeholder}
            autoComplete="off"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
          />
        </div>
        {filters}
        {anyFilter && (
          <Button variant="destructive" className="h-9" onClick={onClear}>
            <XIcon aria-hidden="true" />
            Limpiar
          </Button>
        )}
      </div>

      <div className="mt-4 flex min-w-0 flex-col gap-4">
        {error !== null && (
          <Alert variant="destructive">
            <AlertTitle>No se pudo cargar la lista de {nouns[1]}</AlertTitle>
            <AlertDescription>{error}</AlertDescription>
            <Button
              variant="outline"
              className="mt-2 w-fit text-foreground"
              onClick={list.reload}
            >
              Reintentar
            </Button>
          </Alert>
        )}
        {error === null && data === null && (
          <ListSkeleton label={`Cargando ${nouns[1]}…`} />
        )}
        {error === null && data !== null && (
          <div className="overflow-hidden rounded-xl border bg-card">
            {data.items.length === 0 ? (
              <div
                aria-busy={loading}
                className="p-8 text-center text-muted-foreground aria-busy:opacity-60"
              >
                {filter.search || filtered
                  ? `No se encontraron ${nouns[1]} con los filtros aplicados.`
                  : emptyText}
              </div>
            ) : (
              table
            )}
            <ListFooter
              id={id}
              total={data.total}
              nouns={nouns}
              page={filter.page}
              pageCount={pageCount}
              pageSize={filter.pageSize}
              loading={loading}
              onPageSize={(pageSize) => list.changeFilter({ pageSize })}
              onPage={list.goToPage}
            />
          </div>
        )}
      </div>
    </>
  );
}
