"use client";

import { FileTextIcon, FlaskConicalIcon, InfoIcon } from "lucide-react";
import Link from "next/link";

import { ListFooter } from "@/components/list/list-footer";
import { ListSkeleton } from "@/components/list/list-parts";
import { Measure } from "@/components/measure";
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
import { cn } from "@/lib/utils";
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
        [
          facet.attribute.id,
          { name: facet.attribute.name, unit: null },
        ] as const,
    ),
  ]);
}

/** As printed on the sheet: "1870 °C", "> 99 %", "cerámica". */
function ValueText({
  value,
  unit,
}: {
  value: SelectorValue;
  unit: string | null;
}) {
  if (value.option) return value.option.value;
  return <Measure value={value.text ?? ""} unit={unit} />;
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
      {result === null ? (
        error === null &&
        invalid === null && <ListSkeleton label="Buscando productos…" />
      ) : (
        <Results
          result={result}
          // After a failed search, these are the results of an earlier one.
          stale={error !== null || invalid !== null}
          loading={loading}
          filtered={filtered}
          footer={
            <Pager
              total={result.total}
              paging={state.paging}
              loading={loading}
              onPage={onPage}
              onPageSize={state.changePageSize}
            />
          }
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
  footer,
}: {
  result: SelectorResult;
  stale: boolean;
  loading: boolean;
  filtered: boolean;
  /** The paginator, shown in the same block as the products. */
  footer: React.ReactNode;
}) {
  const attributes = attributeInfo(result.facets);
  const dimensions = dimensionInfo(result.facets);
  const notes = result.excludedForMissingData.filter(
    (entry) => entry.count > 0,
  );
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
        // One block for the products and their paginator, like the catalog lists.
        <div className="overflow-hidden rounded-xl border bg-card">
          <ul aria-label="Productos que cumplen" className="divide-y">
            {result.items.map((item) => (
              <ResultCard
                key={item.id}
                item={item}
                attributes={attributes}
                dimensions={dimensions}
              />
            ))}
          </ul>
          <div className="border-t">{footer}</div>
        </div>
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

type ItemTag = SelectorItem["tags"][number];

/** Tags split by dimension, keeping the order the API sends them in. */
function groupTags(tags: ItemTag[]): [number, ItemTag[]][] {
  const groups = new Map<number, ItemTag[]>();
  for (const tag of tags) {
    const group = groups.get(tag.dimensionId);
    if (group) group.push(tag);
    else groups.set(tag.dimensionId, [tag]);
  }
  return [...groups];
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
  const headingId = `selector-item-${item.id}`;
  return (
    <li className="p-4 transition-colors hover:bg-muted/40">
      <article aria-labelledby={headingId}>
        {/* Plate header: where the product sits, its name, then its stamps. */}
        <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-2">
          <div className="min-w-0">
            <p className="font-mono text-[11px] tracking-wider text-muted-foreground uppercase">
              {item.sector.name} / {item.category.name}
            </p>
            <h2 id={headingId} className="mt-0.5 font-medium">
              <Link
                href={`/catalogo/productos/${item.id}`}
                className="underline-offset-4 hover:underline"
              >
                {item.name}
              </Link>
            </h2>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <span
              className={cn(
                "rounded border px-1.5 py-0.5 font-mono text-[11px] tracking-wide uppercase",
                item.currentRevision
                  ? "border-border text-muted-foreground"
                  : "border-dashed border-border bg-muted text-muted-foreground",
              )}
            >
              {item.currentRevision
                ? `Rev.${item.currentRevision.number} · ${formatDate(item.currentRevision.date)}`
                : "Sin ficha"}
            </span>
            {/* The formula code is what the advisor quotes, so it stands out. */}
            <span
              title="Código de fórmula"
              className="inline-flex items-center gap-1.5 rounded-md border border-primary/25 bg-primary/10 px-2 py-1 text-sm text-primary dark:border-primary/40 dark:bg-primary/20"
            >
              <FlaskConicalIcon aria-hidden="true" className="size-4" />
              <span className="font-medium">Fórmula {item.code}</span>
            </span>
          </div>
        </div>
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
                    <ValueText value={value} unit={attribute?.unit ?? null} />
                  </dd>
                </div>
              );
            })}
          </dl>
        )}
        {item.tags.length > 0 && (
          <div
            role="group"
            aria-label="Clasificación"
            className="mt-3 flex flex-col gap-1.5"
          >
            {groupTags(item.tags).map(([dimensionId, tags]) => {
              const dimension = dimensions.get(dimensionId);
              const labelId = `${headingId}-dimension-${dimensionId}`;
              return (
                <div
                  key={dimensionId}
                  className="grid grid-cols-1 items-baseline gap-x-3 gap-y-1 sm:grid-cols-[10.5rem_minmax(0,1fr)]"
                >
                  <span
                    id={labelId}
                    className="font-mono text-[11px] tracking-wider text-muted-foreground uppercase"
                  >
                    {dimension?.name ?? "Otras"}
                  </span>
                  <ul aria-labelledby={labelId} className="flex flex-wrap gap-1.5">
                    {tags.map((tag) => (
                      <li key={tag.id}>
                        <Badge
                          variant="outline"
                          className={dimension?.tone}
                          title={
                            dimension
                              ? `${dimension.name}: ${tag.name}`
                              : undefined
                          }
                        >
                          {tag.name}
                        </Badge>
                      </li>
                    ))}
                  </ul>
                </div>
              );
            })}
          </div>
        )}
        <div className="mt-3 flex justify-end border-t border-dashed pt-3">
          <Button
            variant="outline"
            size="sm"
            asChild
            className="h-auto gap-1.5 rounded-md px-2 py-1 text-sm [&_svg]:size-4"
          >
            <Link
              href={`/catalogo/productos/${item.id}`}
              aria-label={`Ficha técnica de ${item.name}`}
            >
              <FileTextIcon aria-hidden="true" />
              Ficha técnica
            </Link>
          </Button>
        </div>
      </article>
    </li>
  );
}
