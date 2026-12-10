import { MISSING } from "@/components/list/list-parts";
import { Measure } from "@/components/measure";
import { ThermalScale } from "@/components/thermal-scale";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { BLOCK_LABELS, BLOCKS } from "@/features/catalog/attribute-labels";
import type { SheetValue } from "@/lib/api/types";
import { displayUnit } from "@/lib/units";
import { cn } from "@/lib/utils";
import {
  attributeLabel,
  formatValue,
  temperatureReading,
  TYPICAL_VALUES_NOTE,
} from "./sheet-format";

/** Values of one revision, laid out like the printed technical sheet. */
export function SheetContent({ values }: { values: SheetValue[] }) {
  const inTemplate = values.filter((value) => value.position !== null);
  const outside = values.filter((value) => value.position === null);

  return (
    <div className="flex flex-col gap-6">
      {BLOCKS.map((block) => {
        const rows = inTemplate.filter(
          (value) => value.attribute.block === block,
        );
        if (rows.length === 0) return null;
        return (
          <section key={block} aria-labelledby={`block-${block}`}>
            <h2
              id={`block-${block}`}
              className="mb-2 rounded-md bg-muted px-3 py-1.5 text-center text-sm font-semibold"
            >
              {BLOCK_LABELS[block]}
            </h2>
            {block === "CHEMICAL_COMPOSITION" ? (
              <ChemicalTable values={rows} />
            ) : (
              <ValueList values={rows} />
            )}
          </section>
        );
      })}
      {outside.length > 0 && (
        <section aria-labelledby="block-outside">
          <h2
            id="block-outside"
            className="mb-2 rounded-md bg-muted px-3 py-1.5 text-center text-sm font-semibold"
          >
            Otros valores (fuera de plantilla)
          </h2>
          <ValueList values={outside} />
        </section>
      )}
      <p className="border-t pt-3 text-xs text-muted-foreground">
        {TYPICAL_VALUES_NOTE}
      </p>
    </div>
  );
}

/** One row of oxides, as on the printed sheet. */
function ChemicalTable({ values }: { values: SheetValue[] }) {
  return (
    <div
      role="region"
      aria-label="Composición química (% en peso)"
      tabIndex={0}
      className="overflow-x-auto rounded-lg border outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
    >
      <Table>
        <TableHeader>
          <TableRow>
            {values.map((value) => (
              <TableHead
                key={value.attribute.id}
                scope="col"
                className="text-center"
              >
                {attributeLabel(value.attribute.name, value.attribute.block)}
              </TableHead>
            ))}
          </TableRow>
        </TableHeader>
        <TableBody>
          <TableRow>
            {values.map((value) => (
              <TableCell key={value.attribute.id} className="text-center">
                {value.text ? <Measure value={value.text} /> : MISSING}
                {value.condition && (
                  <span className="block text-xs text-muted-foreground">
                    @ {value.condition}
                  </span>
                )}
              </TableCell>
            ))}
          </TableRow>
        </TableBody>
      </Table>
      <p className="px-3 py-1.5 text-xs text-muted-foreground">% en peso</p>
    </div>
  );
}

/**
 * Values as a spec-sheet grid: one column on phones, two from `sm`, three
 * from `xl`. Items that need room span the whole row (see `spansFullRow`).
 */
function ValueList({ values }: { values: SheetValue[] }) {
  return (
    <dl className="grid grid-cols-1 gap-x-6 sm:grid-cols-2 xl:grid-cols-3">
      {values.map((value) => {
        const series = isTemperatureSeries(value);
        const text = series ? "" : formatValue(value);
        const fullRow = spansFullRow(value, text);
        return (
          <div
            key={value.attribute.id}
            data-full-row={fullRow || undefined}
            className={cn(
              "flex min-w-0 flex-col gap-0.5 border-b border-border/60 px-1 py-2.5",
              fullRow && "col-span-full",
            )}
          >
            <dt className="text-xs text-muted-foreground">
              {attributeLabel(value.attribute.name, value.attribute.block)}
            </dt>
            <dd className="text-sm font-medium break-words whitespace-pre-line">
              {series ? (
                <SeriesTable value={value} />
              ) : text ? (
                <ValueText value={value} />
              ) : (
                MISSING
              )}
            </dd>
          </div>
        );
      })}
    </dl>
  );
}

/**
 * One value as printed, with the numbers styled as measures. Temperatures
 * also get their place on the thermal scale.
 */
function ValueText({ value }: { value: SheetValue }) {
  const { attribute } = value;
  if (attribute.valueType === "SERIES") {
    // Series with test temperatures are tables; these have none.
    return value.points.map((point, index) => (
      <span key={point.position}>
        {index > 0 && " · "}
        <Measure value={point.text} unit={attribute.unit} />
      </span>
    ));
  }
  if (attribute.valueType !== "NUMBER") {
    return formatValue(value);
  }
  const reading = temperatureReading(value);
  const unit = attribute.unit ? displayUnit(attribute.unit) : "";
  return (
    <>
      <Measure value={value.text ?? ""} unit={attribute.unit} />
      {value.condition && (
        <span className="font-normal text-muted-foreground">
          {" "}
          @ {value.condition}
        </span>
      )}
      {reading?.kind === "value" && (
        <ThermalScale
          className="mt-2"
          value={reading.value}
          label={`${value.text} ${unit}`.trim()}
        />
      )}
      {reading?.kind === "range" && (
        <ThermalScale
          className="mt-2"
          range={reading}
          rangeName="Escala térmica"
        />
      )}
    </>
  );
}

/** Texts longer than this many characters take a whole row. */
export const FULL_ROW_TEXT_LENGTH = 80;

/**
 * Temperature series (a table) and long or multi-line texts span the full
 * row of the grid; everything else takes one cell.
 */
export function spansFullRow(value: SheetValue, text: string): boolean {
  return (
    isTemperatureSeries(value) ||
    text.includes("\n") ||
    text.length > FULL_ROW_TEXT_LENGTH
  );
}

function isTemperatureSeries(value: SheetValue): boolean {
  return (
    value.attribute.valueType === "SERIES" &&
    value.points.some((point) => point.temperature !== null)
  );
}

/** Temperatures as columns, like "quemado a @110°C @816°C". */
function SeriesTable({ value }: { value: SheetValue }) {
  const name = value.attribute.name;
  return (
    <div className="w-fit max-w-full overflow-x-auto rounded-lg border">
      <Table aria-label={name}>
        <TableHeader>
          <TableRow>
            <TableHead scope="col">
              {value.attribute.unit ? `(${value.attribute.unit})` : "Ensayo"}
            </TableHead>
            {value.points.map((point) => (
              <TableHead
                key={point.position}
                scope="col"
                className="text-center"
              >
                {point.temperature === null
                  ? "Sin temp."
                  : `@${point.temperature} °C`}
              </TableHead>
            ))}
          </TableRow>
        </TableHeader>
        <TableBody>
          <TableRow>
            <TableHead
              scope="row"
              className="font-normal text-muted-foreground"
            >
              Valor
            </TableHead>
            {value.points.map((point) => (
              <TableCell key={point.position} className="text-center">
                <Measure value={point.text} />
              </TableCell>
            ))}
          </TableRow>
        </TableBody>
      </Table>
      {value.condition && (
        <p className="px-3 py-1.5 text-xs text-muted-foreground">
          {value.condition}
        </p>
      )}
    </div>
  );
}
