"use client";

import { RotateCwIcon, SearchIcon, XIcon } from "lucide-react";
import { useId } from "react";

import { Measure } from "@/components/measure";
import { type Bounds, ThermalScale } from "@/components/thermal-scale";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { NativeSelect } from "@/components/ui/native-select";
import { Skeleton } from "@/components/ui/skeleton";
import { useSectorOptions } from "@/features/catalog/use-sector-options";
import { formula } from "@/features/products/sheet-format";
import { useCategoryOptions } from "@/features/products/use-category-options";
import type { NumericFacet, SelectorFacets } from "@/lib/api/types";
import { isTemperatureUnit } from "@/lib/units";
import {
  cleanDraft,
  hasFilters,
  numericErrors,
  parseBound,
  type NumericDraft,
  type SelectorFilters,
} from "./selector-filters";
import { FacetGroup, PanelSection } from "./selector-facet-group";
import type { SelectorState } from "./use-selector";

/** The attribute that the working temperature of the order is checked on. */
export function isWorkingTemperature(name: string): boolean {
  return /^temperatura m[aá]xima de uso continuo$/i.test(name.trim());
}

/** "1700 – 1870 °C", or one number when every product has the same. */
function AvailableRange({ facet }: { facet: NumericFacet }) {
  if (facet.min === null || facet.max === null) {
    return "Sin datos";
  }
  const range =
    facet.min === facet.max ? String(facet.min) : `${facet.min} – ${facet.max}`;
  return <Measure value={range} unit={facet.attribute.unit} />;
}

/** The typed bounds, when both read as numbers and agree. */
function typedBounds(draft: NumericDraft): Bounds | undefined {
  if (Object.keys(numericErrors(draft)).length > 0) return undefined;
  const min = parseBound(draft.min);
  const max = parseBound(draft.max);
  return min.ok && max.ok ? { min: min.value, max: max.value } : undefined;
}

/** Placeholder taken from the available range; none when there is no data. */
function example(value: number | null): string | undefined {
  return value === null ? undefined : `Ej.: ${value}`;
}

const EMPTY_DRAFT: NumericDraft = { min: "", max: "" };
/** The API caps the search at 100 characters. */
export const SEARCH_MAX_LENGTH = 100;

type Change = SelectorState["change"];

export function SelectorPanel({
  filters,
  facets,
  change,
  onClear,
  total,
}: {
  filters: SelectorFilters;
  /** Null until the first search answers. */
  facets: SelectorFacets | null;
  change: Change;
  onClear: () => void;
  /** Products of the last search, for the jump to the results. */
  total: number | null;
}) {
  const sectorOptions = useSectorOptions();
  const categoryOptions = useCategoryOptions(filters.sectorId ?? undefined);
  const temperature = facets?.numeric.find((facet) =>
    isWorkingTemperature(facet.attribute.name),
  );
  const otherNumeric =
    facets?.numeric.filter((facet) => facet !== temperature) ?? [];

  return (
    <div className="flex flex-col gap-5">
      {total !== null && (
        // On small screens the results are below a long panel.
        <Button asChild className="h-9 w-fit lg:hidden">
          <a href="#selector-results">Ver resultados ({total})</a>
        </Button>
      )}
      <div className="flex flex-col gap-2">
        <Label htmlFor="selector-search">Buscar</Label>
        <div className="relative">
          <SearchIcon
            aria-hidden="true"
            className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground"
          />
          <Input
            id="selector-search"
            type="search"
            className="h-9 bg-card pl-8"
            placeholder="Nombre o código"
            autoComplete="off"
            maxLength={SEARCH_MAX_LENGTH}
            value={filters.search}
            onChange={(event) => {
              const search = event.target.value;
              change((current) => ({ ...current, search }), true);
            }}
          />
        </div>
      </div>

      <div className="flex flex-col gap-2">
        <Label htmlFor="selector-sector">Sector</Label>
        <NativeSelect
          id="selector-sector"
          className="h-9 bg-card"
          disabled={sectorOptions.sectors === null}
          value={filters.sectorId ?? ""}
          onChange={(event) => {
            const sectorId = event.target.value
              ? Number(event.target.value)
              : null;
            // The category may belong to another sector.
            change((current) => ({ ...current, sectorId, categoryId: null }));
          }}
        >
          <option value="">
            {sectorOptions.sectors !== null
              ? "Todos los sectores"
              : sectorOptions.error
                ? "Sectores no disponibles"
                : "Cargando sectores…"}
          </option>
          {sectorOptions.sectors
            ?.filter(
              (sector) => sector.isActive || sector.id === filters.sectorId,
            )
            .map((sector) => (
              <option key={sector.id} value={sector.id}>
                {sector.name}
              </option>
            ))}
        </NativeSelect>
      </div>

      <div className="flex flex-col gap-2">
        <Label htmlFor="selector-category">Categoría</Label>
        <NativeSelect
          id="selector-category"
          className="h-9 bg-card"
          disabled={categoryOptions.categories === null}
          value={filters.categoryId ?? ""}
          onChange={(event) => {
            const categoryId = event.target.value
              ? Number(event.target.value)
              : null;
            change((current) => ({ ...current, categoryId }));
          }}
        >
          <option value="">
            {categoryOptions.categories !== null
              ? "Todas las categorías"
              : categoryOptions.error
                ? "Categorías no disponibles"
                : "Cargando categorías…"}
          </option>
          {categoryOptions.categories
            ?.filter(
              (category) =>
                category.isActive || category.id === filters.categoryId,
            )
            .map((category) => (
              <option key={category.id} value={category.id}>
                {filters.sectorId === null
                  ? `${category.name} (${category.sector.name})`
                  : category.name}
              </option>
            ))}
        </NativeSelect>
      </div>

      {(sectorOptions.error || categoryOptions.error) && (
        <Button
          variant="outline"
          className="h-9 w-fit"
          title={sectorOptions.error ?? categoryOptions.error ?? undefined}
          onClick={() => {
            if (sectorOptions.error) sectorOptions.retry();
            if (categoryOptions.error) categoryOptions.retry();
          }}
        >
          <RotateCwIcon aria-hidden="true" />
          Reintentar filtros
        </Button>
      )}

      {facets === null ? (
        <div
          role="status"
          aria-label="Cargando filtros…"
          className="flex flex-col gap-3"
        >
          <Skeleton className="h-16 w-full" />
          <Skeleton className="h-24 w-full" />
          <Skeleton className="h-24 w-full" />
        </div>
      ) : (
        <>
          {temperature && (
            <NumericField
              facet={temperature}
              draft={filters.numeric[temperature.attribute.id] ?? EMPTY_DRAFT}
              minLabel="Temperatura de trabajo"
              change={change}
            />
          )}

          {facets.options.map((facet) => (
            <FacetGroup
              key={`option-${facet.attribute.id}`}
              legend={facet.attribute.name}
              items={facet.options.map((option) => ({
                id: option.id,
                label: option.value,
                count: option.count,
              }))}
              selected={filters.options[facet.attribute.id] ?? []}
              onChange={(ids) =>
                change((current) => ({
                  ...current,
                  options: { ...current.options, [facet.attribute.id]: ids },
                }))
              }
            />
          ))}

          {facets.tags
            .filter((facet) => facet.tags.length > 0)
            .map((facet) => (
              <FacetGroup
                key={`dimension-${facet.dimension.id}`}
                legend={facet.dimension.name}
                items={facet.tags.map((tag) => ({
                  id: tag.id,
                  label: tag.name,
                  count: tag.count,
                }))}
                selected={filters.tagIds.filter((id) =>
                  facet.tags.some((tag) => tag.id === id),
                )}
                onChange={(ids) =>
                  change((current) => ({
                    ...current,
                    // Keeps the tags of the other dimensions.
                    tagIds: [
                      ...current.tagIds.filter(
                        (id) => !facet.tags.some((tag) => tag.id === id),
                      ),
                      ...ids,
                    ],
                  }))
                }
              />
            ))}

          {otherNumeric.length > 0 && (
            <OtherProperties
              facets={otherNumeric}
              filters={filters}
              change={change}
            />
          )}
        </>
      )}

      {hasFilters(filters) && (
        // Pinned to the bottom of the panel, which scrolls on its own on
        // large screens, so it stays at hand below long groups.
        <div className="lg:sticky lg:bottom-0 lg:bg-background lg:pt-2 lg:pb-1">
          <Button variant="destructive" className="h-9 w-fit" onClick={onClear}>
            <XIcon aria-hidden="true" />
            Limpiar filtros
          </Button>
        </div>
      )}
    </div>
  );
}

/**
 * The numeric facets other than the working temperature, folded away. It
 * opens by itself only when it mounts with a filter in use; after that the
 * advisor decides, so typing never folds it.
 */
function OtherProperties({
  facets,
  filters,
  change,
}: {
  facets: NumericFacet[];
  filters: SelectorFilters;
  change: Change;
}) {
  const inUse = facets.some((facet) => {
    const draft = filters.numeric[facet.attribute.id];
    return draft !== undefined && Boolean(draft.min.trim() || draft.max.trim());
  });
  return (
    <PanelSection
      summary={`Otras propiedades (${facets.length})`}
      initiallyOpen={inUse}
    >
      <div className="flex flex-col gap-4">
        {facets.map((facet) => (
          <NumericField
            key={facet.attribute.id}
            facet={facet}
            draft={filters.numeric[facet.attribute.id] ?? EMPTY_DRAFT}
            change={change}
          />
        ))}
      </div>
    </PanelSection>
  );
}

function NumericField({
  facet,
  draft,
  minLabel = "Mínimo",
  change,
}: {
  facet: NumericFacet;
  draft: NumericDraft;
  minLabel?: string;
  change: Change;
}) {
  const id = useId();
  const { attribute } = facet;
  const errors = numericErrors(draft);
  const name = formula(attribute.name);
  const update = (bound: keyof NumericDraft, text: string) =>
    change(
      (current) => ({
        ...current,
        numeric: {
          ...current.numeric,
          [attribute.id]: {
            ...(current.numeric[attribute.id] ?? EMPTY_DRAFT),
            [bound]: cleanDraft(text),
          },
        },
      }),
      true,
    );
  const showScale =
    isTemperatureUnit(attribute.unit) &&
    facet.min !== null &&
    facet.max !== null;

  return (
    <fieldset className="flex flex-col gap-2" aria-describedby={`${id}-hint`}>
      <legend className="text-sm font-medium">
        {name}
        {attribute.unit && (
          <span className="font-normal text-muted-foreground">
            {" "}
            ({attribute.unit})
          </span>
        )}
      </legend>
      <p id={`${id}-hint`} className="text-xs text-muted-foreground">
        Disponible: <AvailableRange facet={facet} />
        {facet.missing > 0 && ` · ${facet.missing} sin dato`}
      </p>
      {showScale && (
        <ThermalScale
          range={{ min: facet.min as number, max: facet.max as number }}
          selected={typedBounds(draft)}
        />
      )}
      <div className="grid grid-cols-2 gap-2">
        {(["min", "max"] as const).map((bound) => (
          <div key={bound} className="flex flex-col gap-1">
            <Label htmlFor={`${id}-${bound}`} className="text-xs">
              {bound === "min" ? minLabel : "Máximo"}
            </Label>
            <Input
              id={`${id}-${bound}`}
              inputMode="decimal"
              autoComplete="off"
              // Italic and muted so the example never reads as a typed value.
              className="h-9 bg-card placeholder:text-muted-foreground/70 placeholder:italic"
              placeholder={example(facet[bound])}
              title={`${bound === "min" ? "Mínimo" : "Máximo"} de ${attribute.name}`}
              aria-invalid={errors[bound] ? true : undefined}
              aria-describedby={
                errors[bound] ? `${id}-${bound}-error` : undefined
              }
              value={draft[bound]}
              onChange={(event) => update(bound, event.target.value)}
            />
            {errors[bound] && (
              <p
                id={`${id}-${bound}-error`}
                className="text-xs text-destructive"
              >
                {errors[bound]}
              </p>
            )}
          </div>
        ))}
      </div>
    </fieldset>
  );
}
