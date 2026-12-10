"use client";

import Link from "next/link";
import type { ReactNode } from "react";

import { Measure } from "@/components/measure";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { formatDate } from "@/features/products/sheet-format";
import { useResource } from "@/hooks/use-resource";
import { api } from "@/lib/api/client";
import type { DashboardSummary } from "@/lib/api/types";
import { displayName, formatDateTime } from "@/lib/format";
import { cn } from "@/lib/utils";

// Stable, so the resource loads once; it reads `api` on each call.
const loadSummary = (signal: AbortSignal) => api.dashboard.summary(signal);

/** The technical data "plate": an orange top edge sets it apart. */
const PLATE = "rounded-xl border border-t-2 border-t-primary bg-card p-4";

const productHref = (id: number) => `/catalogo/productos/${id}`;

/** Plant control board: catalog figures for users who can read products. */
export function DashboardView() {
  const summary = useResource(loadSummary);

  if (summary.value === null) {
    return summary.error ? (
      <Alert variant="destructive" className="mt-6">
        <AlertTitle>No se pudo cargar el tablero</AlertTitle>
        <AlertDescription>{summary.error.message}</AlertDescription>
        <Button
          variant="outline"
          className="mt-2 w-fit text-foreground"
          onClick={summary.reload}
        >
          Reintentar
        </Button>
      </Alert>
    ) : (
      <DashboardSkeleton />
    );
  }

  const data = summary.value;
  return (
    <div className="mt-6 flex flex-col gap-6">
      <Indicators data={data} />
      <div className="grid gap-6 lg:grid-cols-5">
        <RecentActivity
          revisions={data.recentRevisions}
          className="lg:col-span-3"
        />
        <ProductsBySector sectors={data.bySector} className="lg:col-span-2" />
      </div>
    </div>
  );
}

function DashboardSkeleton() {
  return (
    <div role="status" className="mt-6 flex flex-col gap-6">
      <span className="sr-only">Cargando tablero…</span>
      <div className="grid gap-4 sm:grid-cols-2">
        {Array.from({ length: 2 }, (_, index) => (
          <Skeleton key={index} className="h-28 w-full rounded-xl" />
        ))}
      </div>
      <div className="grid gap-6 lg:grid-cols-5">
        <Skeleton className="h-64 w-full rounded-xl lg:col-span-3" />
        <Skeleton className="h-64 w-full rounded-xl lg:col-span-2" />
      </div>
    </div>
  );
}

/** Change against the previous month, without judging it. */
function monthDelta(current: number, previous: number): string {
  const delta = current - previous;
  if (delta === 0) return "Igual que el mes anterior";
  return `${delta > 0 ? "+" : "−"}${Math.abs(delta)} vs. mes anterior`;
}

function Indicators({ data }: { data: DashboardSummary }) {
  return (
    <section aria-labelledby="indicators-title">
      <h2 id="indicators-title" className="sr-only">
        Indicadores
      </h2>
      <dl className="grid gap-4 sm:grid-cols-2">
        <Tile
          label="Productos activos"
          value={data.products.active}
          note={`${data.products.inactive} ${data.products.inactive === 1 ? "inactivo" : "inactivos"}`}
        />
        <Tile
          label="Fichas actualizadas este mes"
          value={data.revisionsThisMonth}
          note={monthDelta(data.revisionsThisMonth, data.revisionsLastMonth)}
        />
      </dl>
    </section>
  );
}

interface TileProps {
  label: string;
  value: number;
  note: string;
}

function Tile({ label, value, note }: TileProps) {
  return (
    <div className={cn(PLATE, "flex flex-col gap-1")}>
      <dt className="font-mono text-[11px] tracking-[0.14em] text-muted-foreground uppercase">
        {label}
      </dt>
      <dd className="text-3xl leading-tight">
        <Measure value={value} />
      </dd>
      <dd className="text-sm text-muted-foreground tabular-nums">{note}</dd>
    </div>
  );
}

interface PanelProps {
  id: string;
  title: string;
  className?: string;
  children: ReactNode;
}

function Panel({ id, title, className, children }: PanelProps) {
  return (
    <section aria-labelledby={id} className={cn(PLATE, className)}>
      <h2 id={id} className="mb-3 font-semibold tracking-tight">
        {title}
      </h2>
      {children}
    </section>
  );
}

function ProductsBySector({
  sectors,
  className,
}: {
  sectors: DashboardSummary["bySector"];
  className?: string;
}) {
  // The longest bar fills the track; the others are relative to it.
  const max = Math.max(1, ...sectors.map((sector) => sector.active));
  return (
    <Panel
      id="sectors-title"
      title="Productos por sector"
      className={className}
    >
      {sectors.length === 0 ? (
        <p className="text-sm text-muted-foreground">
          No hay sectores activos.
        </p>
      ) : (
        <ul className="flex flex-col gap-3">
          {sectors.map((sector) => (
            <li key={sector.sectorId} className="flex flex-col gap-1">
              <div className="flex items-baseline justify-between gap-2 text-sm">
                <span className="truncate">{sector.name}</span>
                <Measure value={sector.active} className="shrink-0" />
              </div>
              {/* The name and count above carry the data; the bar only
                  draws it. */}
              <div aria-hidden="true" className="h-2 rounded-sm bg-muted">
                <div
                  className="h-full rounded-sm bg-primary"
                  style={{ width: `${(sector.active / max) * 100}%` }}
                />
              </div>
            </li>
          ))}
        </ul>
      )}
    </Panel>
  );
}

function RecentActivity({
  revisions,
  className,
}: {
  revisions: DashboardSummary["recentRevisions"];
  className?: string;
}) {
  return (
    <Panel id="activity-title" title="Actividad reciente" className={className}>
      {revisions.length === 0 ? (
        <p className="text-sm text-muted-foreground">
          Aún no hay revisiones de fichas.
        </p>
      ) : (
        <ol className="divide-y">
          {revisions.map((revision) => (
            <li
              key={`${revision.productId}-${revision.number}`}
              className="flex flex-wrap items-baseline gap-x-3 gap-y-1 py-2 text-sm first:pt-0 last:pb-0"
            >
              <Link
                href={productHref(revision.productId)}
                className="font-medium underline-offset-4 hover:underline"
              >
                {revision.productName}
                <span className="ml-2 font-mono text-xs text-muted-foreground">
                  {revision.code}
                </span>
              </Link>
              <span className="font-mono text-xs tabular-nums">
                Rev.{revision.number} · {formatDate(revision.date)}
              </span>
              <span className="text-muted-foreground sm:ml-auto">
                {revision.author ? displayName(revision.author) : "—"} ·{" "}
                <time
                  dateTime={revision.createdAt}
                  className="font-mono text-xs tabular-nums"
                >
                  {formatDateTime(revision.createdAt)}
                </time>
              </span>
            </li>
          ))}
        </ol>
      )}
    </Panel>
  );
}
