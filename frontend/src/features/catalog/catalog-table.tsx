import { ArrowDownIcon, ArrowUpDownIcon, ArrowUpIcon } from "lucide-react";

import {
  MISSING,
  STICKY_ACTIONS,
  StatusBadge,
} from "@/components/list/list-parts";
import {
  type RowLink,
  RowActionsMenu,
} from "@/components/list/row-actions-menu";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import type { Sector } from "@/lib/api/types";
import { displayName } from "@/lib/format";

export interface Column<T> {
  header: string;
  value: (item: T) => string | null | undefined;
  /** Sort key sent to the server when the header is clicked. */
  sortKey?: string;
}

/** Server-side sorting; the table only shows it and reports clicks. */
export interface TableSort {
  by: string;
  dir: "asc" | "desc";
  onSort: (by: string) => void;
}

interface CatalogTableProps<T extends Sector> {
  label: string;
  /** Columns before the status, creator and actions. */
  columns: Column<T>[];
  items: T[];
  /** Distinguishes the item in accessible names; the name by default. */
  describe?: (item: T) => string;
  busy: boolean;
  /** Omitted when the user cannot edit. */
  onEdit?: (item: T, trigger: HTMLElement) => void;
  /** Pages about each row, offered in its actions menu. */
  links?: (item: T) => RowLink[];
  /** Read-only details of a row, offered to every role. */
  onInfo?: (item: T, trigger: HTMLElement) => void;
  /** Deactivates or reactivates a row; omitted when the user cannot edit. */
  onToggleActive?: (item: T) => void;
  /** Whether to show the "Creado por" column; shown by default. */
  showCreator?: boolean;
  /**
   * Adds a first "N.º" column numbering the rows from offset + 1, so the
   * numbers continue across pages in whatever order is shown.
   */
  numbering?: { offset: number; sortKey?: string };
  /** Makes the headers with a sortKey clickable. */
  sort?: TableSort;
}

// A muted header row. Set on every cell so that it also covers the sticky
// actions header's own bg-card.
const TINTED_HEADER = "[&_th]:bg-muted";

/** Table of sectors or categories, with status, creator and actions. */
export function CatalogTable<T extends Sector>({
  label,
  columns,
  items,
  describe = (item) => item.name,
  busy,
  onEdit,
  links,
  onInfo,
  onToggleActive,
  showCreator = true,
  numbering,
  sort,
}: CatalogTableProps<T>) {
  const actions =
    onEdit !== undefined ||
    links !== undefined ||
    onInfo !== undefined ||
    onToggleActive !== undefined;
  return (
    // Focusable so that it can also be scrolled with the keyboard.
    <div
      role="region"
      aria-label={label}
      aria-busy={busy}
      tabIndex={0}
      className="relative overflow-x-auto outline-none focus-visible:inset-ring-3 focus-visible:inset-ring-ring/50 aria-busy:opacity-60"
    >
      <Table>
        <TableHeader className={TINTED_HEADER}>
          <TableRow>
            {numbering && (
              <SortableHead
                header="N.º"
                sortKey={numbering.sortKey}
                sort={sort}
                className="w-16"
              />
            )}
            {columns.map(({ header, sortKey }) => (
              <SortableHead
                key={header}
                header={header}
                sortKey={sortKey}
                sort={sort}
              />
            ))}
            <TableHead scope="col">Estado</TableHead>
            {showCreator && <TableHead scope="col">Creado por</TableHead>}
            {actions && (
              <TableHead scope="col" className={STICKY_ACTIONS}>
                Acciones
              </TableHead>
            )}
          </TableRow>
        </TableHeader>
        <TableBody>
          {items.map((item, index) => (
            <TableRow key={item.id}>
              {numbering && (
                <TableCell className="text-muted-foreground tabular-nums">
                  {numbering.offset + index + 1}
                </TableCell>
              )}
              {columns.map(({ header, value }) => (
                <TextCell key={header} value={value(item)} />
              ))}
              <TableCell>
                <StatusBadge active={item.isActive} />
              </TableCell>
              {showCreator && (
                <TextCell
                  value={item.creator ? displayName(item.creator) : null}
                />
              )}
              {actions && (
                <TableCell className={STICKY_ACTIONS}>
                  <RowActionsMenu
                    label={`Acciones de ${describe(item)}`}
                    onEdit={onEdit && ((trigger) => onEdit(item, trigger))}
                    links={links?.(item)}
                    onInfo={onInfo && ((trigger) => onInfo(item, trigger))}
                    onToggleActive={
                      onToggleActive && (() => onToggleActive(item))
                    }
                    active={item.isActive}
                  />
                </TableCell>
              )}
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  );
}

const ARIA_SORT = { asc: "ascending", desc: "descending" } as const;

/** A header that sorts by its key when clicked, if the table sorts. */
function SortableHead({
  header,
  sortKey,
  sort,
  className,
}: {
  header: string;
  sortKey?: string;
  sort?: TableSort;
  className?: string;
}) {
  if (!sort || sortKey === undefined) {
    return (
      <TableHead scope="col" className={className}>
        {header}
      </TableHead>
    );
  }
  const active = sort.by === sortKey;
  const Icon = !active
    ? ArrowUpDownIcon
    : sort.dir === "asc"
      ? ArrowUpIcon
      : ArrowDownIcon;
  return (
    <TableHead
      scope="col"
      aria-sort={active ? ARIA_SORT[sort.dir] : "none"}
      className={className}
    >
      <button
        type="button"
        className="-mx-1 inline-flex items-center gap-1 rounded-sm px-1 outline-none hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50"
        onClick={() => sort.onSort(sortKey)}
      >
        {header}
        <Icon
          aria-hidden="true"
          className={active ? "size-3.5" : "size-3.5 text-muted-foreground"}
        />
      </button>
    </TableHead>
  );
}

function TextCell({ value }: { value: string | null | undefined }) {
  return (
    <TableCell className="max-w-72 truncate" title={value ?? undefined}>
      {value ?? MISSING}
    </TableCell>
  );
}
