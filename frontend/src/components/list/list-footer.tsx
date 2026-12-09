import { Button } from "@/components/ui/button";
import { NativeSelect } from "@/components/ui/native-select";
import { cn } from "@/lib/utils";

export const PAGE_SIZES: readonly number[] = [10, 20, 50, 100];

interface ListFooterProps {
  /** Prefix for the ids of the controls, unique within the page. */
  id: string;
  total: number;
  /** Singular and plural of the listed items, e.g. ["sector", "sectores"]. */
  nouns: readonly [string, string];
  page: number;
  pageCount: number;
  pageSize: number;
  /** Choices of "Por página"; PAGE_SIZES when omitted. */
  pageSizes?: readonly number[];
  loading: boolean;
  onPageSize: (pageSize: number) => void;
  onPage: (page: number) => void;
  className?: string;
}

/** Total, page size and paging controls shown at the end of a list. */
export function ListFooter({
  id,
  total,
  nouns: [singular, plural],
  page,
  pageCount,
  pageSize,
  pageSizes = PAGE_SIZES,
  loading,
  onPageSize,
  onPage,
  className,
}: ListFooterProps) {
  return (
    <div
      className={cn(
        "flex flex-wrap items-center justify-between gap-3 border-t px-3 py-2.5 text-sm",
        className,
      )}
    >
      <p role="status" className="text-muted-foreground">
        {total === 1 ? `1 ${singular}` : `${total} ${plural}`}
      </p>
      <div className="flex items-center gap-2">
        <label htmlFor={`${id}-page-size`}>Por página</label>
        <NativeSelect
          id={`${id}-page-size`}
          value={pageSize}
          onChange={(event) => onPageSize(Number(event.target.value))}
        >
          {pageSizes.map((size) => (
            <option key={size} value={size}>
              {size}
            </option>
          ))}
        </NativeSelect>
      </div>
      <nav aria-label="Paginación" className="flex items-center gap-3">
        <Button
          variant="outline"
          disabled={loading || page <= 1}
          onClick={() => onPage(page - 1)}
        >
          Anterior
        </Button>
        <span>
          Página {Math.min(page, pageCount)} de {pageCount}
        </span>
        <Button
          variant="outline"
          disabled={loading || page >= pageCount}
          onClick={() => onPage(page + 1)}
        >
          Siguiente
        </Button>
      </nav>
    </div>
  );
}
