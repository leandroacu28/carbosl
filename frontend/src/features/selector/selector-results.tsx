"use client";

import { InfoIcon } from "lucide-react";
import Link from "next/link";

import { ListFooter } from "@/components/list/list-footer";
import { ListSkeleton } from "@/components/list/list-parts";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { dimensionTone } from "@/features/catalog/dimension-tone";
import { formatDate, formula } from "@/features/products/sheet-format";
import type {
  SelectorFacets,
  SelectorItem,
  SelectorResult,
  SelectorValue,
} from "@/lib/api/types";
import {
  isPageSize,
  SELECTOR_PAGE_SIZES,
  type SelectorPaging,
} from "./selector-filters";
import type { SelectorState } from "./use-selector";

interface AttributeInfo {
  name: string;
  unit: string | null;
}

interface DimensionInfo {
  name: string;
  tone: string;
}

/** Name and pill color of each classification dimension, by id. */
function dimensionInfo(facets: SelectorFacets): Map<number, DimensionInfo> {
  return new Map(
    facets.tags.map(
      ({ dimension }) =>
        [
          dimension.id,
          { name: dimension.name, tone: dimensionTone(dimension.id) },
        ] as const,
    ),
  );
}

/** Names and units of the facet attributes, by id. */
function attributeInfo(facets: SelectorFacets): Map<number, AttributeInfo> {
  return new Map<number, AttributeInfo>([
    ...facets.numeric.map(
      (facet) => [facet.attribute.id, facet.attribute] as const,
    ),
    ...facets.options.map(
      (facet) =>
        [facet.attribute.id, { name: facet.attribute.name, unit: null }] as const,
    ),
  ]);
}

/** As printed on the sheet: "1870 ºC", "> 99 %", "cerámica". */
function formatValue(value: SelectorValue, unit: string | null): string {
  if (value.option) return value.option.value;
  const text = value.text ?? "";
  return unit && text.trim() !== "--" ? `${text} ${unit}` : text;
}

/** "1 producto quedó afuera…" or "3 productos quedaron afuera…". */
export function missingDataNote(count: number, attribute: string): string {
  return count === 1
    ? `1 producto quedó afuera por no tener cargado ${attribute}.`
    : `${count} productos quedaron afuera por no tener cargado ${attribute}.`;
}

/** "Se muestran 21–40." when the matches take more than one page. */
export function shownRange(result: {
  total: number;
  page: number;
  pageSize: number;
  items: unknown[];
}): string | null {
  if (result.total <= result.pageSize || result.items.length === 0) {
    return null;
  }
  const first = (result.page - 1) * result.pageSize + 1;
  return `Se muestran ${first}–${first + result.items.length - 1}.`;
}

export function SelectorResults({
  state,
  filtered,
  onPage,
}: {
  state: SelectorState;
  /** Whether any filter is applied, for the empty state. */
  filtered: boolean;
  /** Goes to another page of the results. */
  onPage: (page: number) => void;
}) {
  const { result, error, invalid, loading } = state;

  return (
    <div className="flex min-w-0 flex-col gap-4">
      {invalid !== null && (
        <Alert variant="destructive">
          <AlertTitle>Algunos filtros ya no son válidos</AlertTitle>
          <AlertDescription>{invalid.message}</AlertDescription>
          <Button
            variant="outline"
            className="mt-2 w-fit text-foreground"
            onClick={state.recover}
          >
            Recargar
          </Button>
        </Alert>
      )}
      {error !== null && (
        <Alert variant="destructive">
          <AlertTitle>No se pudo buscar productos</AlertTitle>
          <AlertDescription>{error}</AlertDescription>
          <Button
            variant="outline"
            className="mt-2 w-fit text-foreground"
            onClick={state.retry}
          >
            Reintentar
          </Button>
        </Alert>
      )}
      {result === null
        ? error === null &&
          invalid === null && <ListSkeleton label="Buscando productos…" />
        : (
            <Results
              result={result}
              // After a failed search, these are the results of an earlier one.
              stale={error !== null || invalid !== null}
              loading={loading}
              filtered={filtered}
            />
          )}
      {result !== null && result.total > 0 && (
        <Pager
          total={result.total}
          paging={state.paging}
          loading={loading}
          onPage={onPage}
          onPageSize={state.changePageSize}
        />
      )}
    </div>
  );
}

function Results({
  result,
  stale,
  loading,
  filtered,
}: {
  result: SelectorResult;
  stale: boolean;
  loading: boolean;
  filtered: boolean;
}) {
  const attributes = attributeInfo(result.facets);
  const dimensions = dimensionInfo(result.facets);
  const notes = result.excludedForMissingData.filter((entry) => entry.count > 0);
  const range = shownRange(result);

  return (
    <div
      aria-busy={loading}
      data-stale={stale || undefined}
      className="flex flex-col gap-4 transition-opacity aria-busy:opacity-60 data-stale:opacity-50"
    >
      <p
        role={stale ? undefined : "status"}
        className="text-sm text-muted-foreground"
      >
        {stale && "Resultados de la búsqueda anterior: "}
        {result.total === 1
          ? "1 producto cumple con los filtros."
          : `${result.total} productos cumplen con los filtros.`}
        {range && ` ${range}`}
      </p>

      {notes.map((note) => (
        <Alert key={note.attributeId}>
          <InfoIcon aria-hidden="true" />
          <AlertDescription>
            {missingDataNote(
              note.count,
              attributes.get(note.attributeId)?.name ?? "el dato filtrado",
            )}
          </AlertDescription>
        </Alert>
      ))}

      {result.items.length === 0 ? (
        <div className="rounded-xl border bg-card p-8 text-center text-muted-foreground">
          {filtered
            ? "Ningún producto cumple con los filtros aplicados."
            : "Aún no hay productos."}
        </div>
      ) : (
        <ul aria-label="Productos que cumplen" className="flex flex-col gap-3">
          {result.items.map((item) => (
            <ResultCard
              key={item.id}
              item={item}
              attributes={attributes}
              dimensions={dimensions}
            />
          ))}
        </ul>
      )}
    </div>
  );
}

/** The paginator of the catalog lists, with the selector's page sizes. */
function Pager({
  total,
  paging,
  loading,
  onPage,
  onPageSize,
}: {
  total: number;
  /** The page requested, which may still be loading. */
  paging: SelectorPaging;
  loading: boolean;
  onPage: (page: number) => void;
  onPageSize: SelectorState["changePageSize"];
}) {
  return (
    <ListFooter
      id="selector"
      className="rounded-xl border bg-card"
      total={total}
      nouns={["producto", "productos"]}
      page={paging.page}
      pageCount={Math.max(1, Math.ceil(total / paging.pageSize))}
      pageSize={paging.pageSize}
      pageSizes={SELECTOR_PAGE_SIZES}
      loading={loading}
      onPage={onPage}
      onPageSize={(size) => {
        if (isPageSize(size)) onPageSize(size);
      }}
    />
  );
}

function ResultCard({
  item,
  attributes,
  dimensions,
}: {
  item: SelectorItem;
  attributes: Map<number, AttributeInfo>;
  dimensions: Map<number, DimensionInfo>;
}) {
  return (
    <li className="rounded-xl border bg-card p-4 transition-shadow hover:shadow-md">
      <article aria-labelledby={`selector-item-${item.id}`}>
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 id={`selector-item-${item.id}`} className="font-medium">
            <Link
              href={`/catalogo/productos/${item.id}`}
              className="underline-offset-4 hover:underline"
            >
              {item.name}
            </Link>
          </h2>
          <span className="rounded-md bg-muted px-1.5 py-0.5 font-mono text-xs text-muted-foreground">
            {item.code}
          </span>
        </div>
        <p className="mt-1 text-sm text-muted-foreground">
          {item.sector.name} › {item.category.name}
          {" · "}
          {item.currentRevision
            ? `Rev.${item.currentRevision.number} · ${formatDate(item.currentRevision.date)}`
            : "Sin ficha técnica"}
        </p>
        {item.values.length > 0 && (
          <dl className="mt-3 grid grid-cols-1 gap-x-6 gap-y-1 text-sm sm:grid-cols-2">
            {item.values.map((value) => {
              const attribute = attributes.get(value.attributeId);
              return (
                <div key={value.attributeId} className="flex gap-2">
                  <dt className="text-muted-foreground">
                    {attribute ? formula(attribute.name) : "Atributo"}:
                  </dt>
                  <dd className="font-medium">
                    {formatValue(value, attribute?.unit ?? null)}
                  </dd>
                </div>
              );
            })}
          </dl>
        )}
        {item.tags.length > 0 && (
          <ul aria-label="Clasificación" className="mt-3 flex flex-wrap gap-1.5">
            {item.tags.map((tag) => {
              const dimension = dimensions.get(tag.dimensionId);
              return (
                <li key={tag.id}>
                  <Badge
                    variant="outline"
                    className={dimension?.tone}
                    title={
                      dimension ? `${dimension.name}: ${tag.name}` : undefined
                    }
                  >
                    {/* The color alone does not say the dimension. */}
                    {dimension && (
                      <span className="sr-only">{dimension.name}: </span>
                    )}
                    {tag.name}
                  </Badge>
                </li>
              );
            })}
          </ul>
        )}
      </article>
    </li>
  );
}
