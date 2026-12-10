"use client";

import {
  ArrowLeftIcon,
  CopyPlusIcon,
  PencilIcon,
  SquarePenIcon,
} from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useRef, useState } from "react";

import { ListSkeleton } from "@/components/list/list-parts";
import { StatusBadge } from "@/components/list/list-parts";
import { PageEyebrow } from "@/components/page-eyebrow";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Field, FieldError, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/ui/native-select";
import { LOOKUPS } from "@/features/permission-profiles/sections";
import { useResource } from "@/hooks/use-resource";
import { type Access, can, canReadAll } from "@/lib/access";
import { api, ApiError, UNAVAILABLE_MESSAGE } from "@/lib/api/client";
import type { Product, RevisionSummary } from "@/lib/api/types";
import { displayName, formatDateTime } from "@/lib/format";
import { ProductClassification } from "./product-classification";
import { ProductDialog } from "./product-dialog";
import { detailError, RevisionDetailField } from "./revision-detail-field";
import { MAX_REVISION_NUMBER, revisionDraftHref } from "./revision-draft";
import { SheetContent } from "./sheet-content";
import { formatDate, today } from "./sheet-format";

function errorMessage(error: unknown): string {
  return error instanceof ApiError ? error.message : UNAVAILABLE_MESSAGE;
}

interface SheetViewProps {
  actor: Access;
  productId: number;
}

/** Technical sheet of a product, with its revision history. */
export function SheetView({ actor, productId }: SheetViewProps) {
  // Writing is FULL in Productos; each form also needs to read its lists.
  const canWrite = can(actor, "PRODUCTS", "FULL");
  const canEditData = canWrite && canReadAll(actor, LOOKUPS.productDialog);
  const canEditSheet = canWrite && canReadAll(actor, LOOKUPS.sheetEditor);
  const canClassify = canWrite && canReadAll(actor, LOOKUPS.classification);
  const loadProduct = useCallback(
    (signal: AbortSignal) => api.products.get(productId, signal),
    [productId],
  );
  const loadRevisions = useCallback(
    (signal: AbortSignal) => api.products.revisions(productId, signal),
    [productId],
  );
  const product = useResource(loadProduct);
  const revisions = useResource(loadRevisions);
  /** Null shows the current revision. */
  const [selected, setSelected] = useState<number | null>(null);
  const loadOlder = useCallback(
    (signal: AbortSignal) =>
      api.products.revision(productId, selected as number, signal),
    [productId, selected],
  );
  const older = useResource(selected === null ? null : loadOlder);
  const [editingProduct, setEditingProduct] = useState(false);
  /** The new revision dialog, and the revision it copies when not the current one. */
  const [creatingRevision, setCreatingRevision] = useState<{
    base?: number;
  } | null>(null);
  const editButtonRef = useRef<HTMLButtonElement>(null);
  const revisionButtonRef = useRef<HTMLButtonElement>(null);
  const restoreButtonRef = useRef<HTMLButtonElement>(null);

  if (isNotFound(product.error)) {
    return <ProductNotFound />;
  }
  if (product.error) {
    return (
      <Alert variant="destructive">
        <AlertTitle>No se pudo cargar el producto</AlertTitle>
        <AlertDescription>{errorMessage(product.error)}</AlertDescription>
        <Button
          variant="outline"
          className="mt-2 w-fit text-foreground"
          onClick={product.reload}
        >
          Reintentar
        </Button>
      </Alert>
    );
  }
  if (!product.value) {
    return <ListSkeleton label="Cargando ficha técnica…" />;
  }

  const current = product.value.revision;
  const shown =
    selected === null || selected === current?.number
      ? current
      : older.value?.number === selected
        ? older.value
        : null;
  const isCurrent = shown !== null && shown.number === current?.number;

  return (
    <>
      <Button asChild variant="ghost" className="-ml-2 w-fit">
        <Link href="/catalogo/productos">
          <ArrowLeftIcon aria-hidden="true" />
          Productos
        </Link>
      </Button>

      <div className="mt-3 flex flex-wrap items-start justify-between gap-3">
        <div className="flex flex-col gap-1">
          <PageEyebrow
            section="/catalogo/productos"
            details={["Ficha"]}
            className="mb-0"
          />
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
            <h1 className="text-2xl font-semibold tracking-tight">
              {product.value.name}
            </h1>
            <StatusBadge active={product.value.isActive} />
          </div>
          <p className="text-sm text-muted-foreground">
            Fórmula {product.value.code} · {product.value.category.name} ›{" "}
            {product.value.category.sector.name}
          </p>
        </div>
        {(canEditData || (canEditSheet && current)) && (
          <div className="flex flex-wrap gap-2">
            {canEditData && (
              <Button
                ref={editButtonRef}
                variant="outline"
                onClick={() => setEditingProduct(true)}
              >
                <PencilIcon aria-hidden="true" />
                Editar datos
              </Button>
            )}
            {canEditSheet && current && (
              <>
                <Button asChild variant="outline">
                  <Link href={`/catalogo/productos/${productId}/editar`}>
                    <SquarePenIcon aria-hidden="true" />
                    Editar ficha
                  </Link>
                </Button>
                <Button
                  ref={revisionButtonRef}
                  onClick={() => setCreatingRevision({})}
                >
                  <CopyPlusIcon aria-hidden="true" />
                  Nueva revisión
                </Button>
              </>
            )}
          </div>
        )}
      </div>

      {/* Classification beside the revision picker on wide screens. */}
      <div className="mt-4 grid items-stretch gap-4 lg:grid-cols-2">
        <ProductClassification
          product={product.value}
          canEdit={canClassify}
          onSaved={product.set}
        />
        <section
          aria-labelledby="revision-title"
          className="flex flex-col gap-3 rounded-xl border bg-card p-4"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            {/* The heading holds the label, so the select is named "Revisión". */}
            <h2 id="revision-title" className="font-semibold">
              <label htmlFor="sheet-revision">Revisión</label>
            </h2>
            {shown && (
              <Badge variant={isCurrent ? "default" : "outline"}>
                {isCurrent ? "Vigente" : "Histórica"}
              </Badge>
            )}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <div className="min-w-48 flex-1">
              <NativeSelect
                id="sheet-revision"
                className="h-9 w-full"
                disabled={revisions.value === null}
                value={selected ?? current?.number ?? ""}
                onChange={(event) => {
                  const number = Number(event.target.value);
                  setSelected(number === current?.number ? null : number);
                }}
              >
                {revisions.value === null ? (
                  <option value={current?.number ?? ""}>
                    {revisions.error
                      ? "Historial no disponible"
                      : "Cargando historial…"}
                  </option>
                ) : (
                  revisions.value.map((revision) => (
                    <option key={revision.number} value={revision.number}>
                      {revisionLabel(revision)}
                    </option>
                  ))
                )}
              </NativeSelect>
            </div>
            {/* Restores an older content as a new revision; history stays. */}
            {canEditSheet && current && shown && !isCurrent && (
              <Button
                ref={restoreButtonRef}
                className="h-9 shrink-0"
                title={`Crear una nueva revisión a partir de la Rev.${shown.number}`}
                onClick={() => setCreatingRevision({ base: shown.number })}
              >
                <CopyPlusIcon aria-hidden="true" />
                Usar como base
              </Button>
            )}
          </div>
          {revisions.error && (
            <Button
              variant="outline"
              className="h-9 w-fit"
              onClick={revisions.reload}
            >
              Reintentar historial
            </Button>
          )}
          {/* Number and date are already the selected option's text. */}
          {!isCurrent && shown && (
            <p className="text-sm text-muted-foreground">
              Está viendo una revisión histórica; no se puede modificar.
            </p>
          )}
          {shown && <RevisionInfo revision={shown} />}
        </section>
      </div>

      {/* The technical data plate: an orange top edge sets it apart. */}
      <div className="mt-4 rounded-xl border border-t-2 border-t-primary bg-card p-4">
        {older.error && selected !== null ? (
          <Alert variant="destructive">
            <AlertTitle>No se pudo cargar la revisión</AlertTitle>
            <AlertDescription>{errorMessage(older.error)}</AlertDescription>
            <Button
              variant="outline"
              className="mt-2 w-fit text-foreground"
              onClick={older.reload}
            >
              Reintentar
            </Button>
          </Alert>
        ) : shown ? (
          <SheetContent values={shown.values} />
        ) : current ? (
          <ListSkeleton label="Cargando revisión…" />
        ) : (
          <p className="text-muted-foreground">
            El producto no tiene ficha técnica.
          </p>
        )}
      </div>

      {editingProduct && (
        <ProductDialog
          product={product.value}
          open
          onClose={() => setEditingProduct(false)}
          onSaved={() => {
            setEditingProduct(false);
            product.reload();
          }}
          onRestoreFocus={() => editButtonRef.current?.focus()}
        />
      )}
      {creatingRevision && current && (
        <NewRevisionDialog
          product={product.value}
          currentNumber={current.number}
          base={creatingRevision.base}
          onClose={() => setCreatingRevision(null)}
          onRestoreFocus={() =>
            (creatingRevision.base === undefined
              ? revisionButtonRef
              : restoreButtonRef
            ).current?.focus()
          }
        />
      )}
    </>
  );
}

export function isNotFound(error: unknown): boolean {
  return error instanceof ApiError && error.status === 404;
}

/** A product that does not exist; retrying would not change that. */
export function ProductNotFound() {
  return (
    <Alert>
      <AlertTitle>El producto no existe</AlertTitle>
      <AlertDescription>Puede que el enlace sea incorrecto.</AlertDescription>
      <Button asChild variant="outline" className="mt-2 w-fit">
        <Link href="/catalogo/productos">Ver productos</Link>
      </Button>
    </Alert>
  );
}

/** Why the selected revision exists, and who created and last edited it. */
function RevisionInfo({ revision }: { revision: RevisionSummary }) {
  return (
    <dl
      aria-label="Datos de la revisión"
      className="grid gap-2 border-t pt-3 text-sm"
    >
      <div>
        <dt className="text-muted-foreground">Detalle</dt>
        <dd
          className={
            revision.detail
              ? "break-words whitespace-pre-line"
              : "text-muted-foreground"
          }
        >
          {revision.detail ?? "Sin detalle"}
        </dd>
      </div>
      <div>
        <dt className="text-muted-foreground">Creada por</dt>
        <dd>
          {revision.creator
            ? `${displayName(revision.creator)} · ${formatDateTime(revision.createdAt)}`
            : "Sin registro"}
        </dd>
      </div>
      <div>
        <dt className="text-muted-foreground">Última modificación</dt>
        <dd className={revision.updater ? undefined : "text-muted-foreground"}>
          {revision.updater
            ? `${displayName(revision.updater)} · ${formatDateTime(revision.updatedAt)}`
            : "Sin modificaciones"}
        </dd>
      </div>
    </dl>
  );
}

function revisionLabel(revision: RevisionSummary): string {
  const label = `Rev.${revision.number} · ${formatDate(revision.date)}`;
  return revision.isCurrent ? `${label} (vigente)` : label;
}

interface NewRevisionDialogProps {
  product: Product;
  currentNumber: number;
  /** A historic revision to copy instead of the current one. */
  base?: number;
  onClose: () => void;
  onRestoreFocus: () => void;
}

/**
 * Asks for the number, date and detail of a new revision and opens the sheet
 * editor with a copy of the current one, or of `base`. Nothing is created on
 * the server until the user saves it there.
 */
function NewRevisionDialog({
  product,
  currentNumber,
  base,
  onClose,
  onRestoreFocus,
}: NewRevisionDialogProps) {
  const router = useRouter();
  const [number, setNumber] = useState(String(currentNumber + 1));
  const [date, setDate] = useState(today());
  const [detail, setDetail] = useState(
    base === undefined ? "" : `Basada en la Rev.${base}`,
  );
  const [error, setError] = useState<{
    field: "number" | "date" | "detail";
    message: string;
  } | null>(null);
  const [opening, setOpening] = useState(false);

  function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const parsed = Number(number);
    if (
      !/^[0-9]+$/.test(number) ||
      parsed <= currentNumber ||
      parsed > MAX_REVISION_NUMBER
    ) {
      setError({
        field: "number",
        message:
          parsed > MAX_REVISION_NUMBER
            ? `El número no puede superar ${MAX_REVISION_NUMBER}.`
            : `El número debe ser mayor que ${currentNumber}.`,
      });
      return;
    }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
      setError({ field: "date", message: "Ingrese la fecha de la revisión." });
      return;
    }
    const invalidDetail = detailError(detail, true);
    if (invalidDetail) {
      setError({ field: "detail", message: invalidDetail });
      return;
    }
    setOpening(true);
    router.push(
      revisionDraftHref(product.id, {
        number: parsed,
        date,
        detail: detail.trim(),
        ...(base === undefined ? {} : { base }),
      }),
    );
  }

  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open && !opening) onClose();
      }}
    >
      <DialogContent
        className="sm:max-w-md"
        onInteractOutside={(event) => event.preventDefault()}
        onCloseAutoFocus={(event) => {
          event.preventDefault();
          onRestoreFocus();
        }}
      >
        <DialogHeader className="border-b pr-12">
          <DialogTitle>
            {base === undefined
              ? "Nueva revisión"
              : `Nueva revisión a partir de la Rev.${base}`}
          </DialogTitle>
          <DialogDescription>
            {`Parte de una copia de la Rev.${base ?? currentNumber}. Se crea recién al guardar la ficha.`}
          </DialogDescription>
        </DialogHeader>
        <form noValidate onSubmit={submit} className="flex flex-col">
          <div className="flex flex-col gap-4 p-4">
            <Field data-invalid={error?.field === "number"}>
              <FieldLabel htmlFor="revision-number">
                Número de revisión
              </FieldLabel>
              <Input
                id="revision-number"
                inputMode="numeric"
                value={number}
                aria-invalid={error?.field === "number"}
                onChange={(event) => setNumber(event.target.value)}
              />
              {error?.field === "number" && (
                <FieldError>{error.message}</FieldError>
              )}
            </Field>
            <Field data-invalid={error?.field === "date"}>
              <FieldLabel htmlFor="revision-date">Fecha</FieldLabel>
              <Input
                id="revision-date"
                type="date"
                value={date}
                aria-invalid={error?.field === "date"}
                onChange={(event) => setDate(event.target.value)}
              />
              {error?.field === "date" && (
                <FieldError>{error.message}</FieldError>
              )}
            </Field>
            <RevisionDetailField
              id="revision-detail"
              required
              description="Motivo de la nueva revisión."
              value={detail}
              onChange={setDetail}
              error={error?.field === "detail" ? error.message : undefined}
            />
          </div>
          <DialogFooter className="border-t">
            <div className="flex justify-end gap-2">
              <Button
                type="button"
                variant="outline"
                size="lg"
                disabled={opening}
                onClick={onClose}
              >
                Cancelar
              </Button>
              <Button type="submit" size="lg" disabled={opening}>
                {opening ? "Abriendo…" : "Continuar"}
              </Button>
            </div>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
