"use client";

import {
  ArrowDownIcon,
  ArrowLeftIcon,
  ArrowUpIcon,
  PlusIcon,
  RotateCwIcon,
  Trash2Icon,
} from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { toast } from "sonner";

import { ListSkeleton, MISSING } from "@/components/list/list-parts";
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
import { NativeSelect } from "@/components/ui/native-select";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { useResource } from "@/hooks/use-resource";
import { useSessionExpired } from "@/hooks/use-session-expired";
import { type Access, can } from "@/lib/access";
import { api, ApiError, UNAVAILABLE_MESSAGE } from "@/lib/api/client";
import type {
  AttributeSummary,
  SectorTemplate,
  TemplateRow,
} from "@/lib/api/types";
import { BLOCK_LABELS, BLOCKS, VALUE_TYPE_LABELS } from "./attribute-labels";

const CHECKBOX =
  "size-4 shrink-0 accent-primary outline-none focus-visible:ring-3 focus-visible:ring-ring/50";

function errorMessage(error: unknown): string {
  return error instanceof ApiError ? error.message : UNAVAILABLE_MESSAGE;
}

/** Rows in the order shown: by block, then by template position. */
function displayOrder(items: TemplateRow[]): TemplateRow[] {
  return BLOCKS.flatMap((block) =>
    items.filter((row) => row.attribute.block === block),
  );
}

interface SectorTemplateViewProps {
  actor: Access;
  sectorId: number;
}

/** Technical sheet template of a sector, editable by MASTER and ADMIN. */
export function SectorTemplateView({
  actor,
  sectorId,
}: SectorTemplateViewProps) {
  const canEdit = can(actor, "SECTORS", "FULL");
  const handleSessionExpired = useSessionExpired();
  const loadTemplate = useCallback(
    (signal: AbortSignal) => api.templates.get(sectorId, signal),
    [sectorId],
  );
  const loadAvailable = useCallback(
    (signal: AbortSignal) => api.templates.available(sectorId, signal),
    [sectorId],
  );
  const template = useResource(loadTemplate);
  const available = useResource(canEdit ? loadAvailable : null);
  const [busy, setBusy] = useState(false);
  const [announcement, setAnnouncement] = useState("");
  const [removing, setRemoving] = useState<TemplateRow | null>(null);
  const headingRef = useRef<HTMLHeadingElement>(null);
  /** Button to focus once the template re-renders after a move. */
  const pendingFocus = useRef<{ id: number; direction: "up" | "down" } | null>(
    null,
  );

  useEffect(() => {
    const target = pendingFocus.current;
    if (!target) return;
    pendingFocus.current = null;
    const button = (direction: string) =>
      document.querySelector<HTMLButtonElement>(
        `[data-move="${target.id}-${direction}"]`,
      );
    const preferred = button(target.direction);
    // At the edge of its block the same button is disabled.
    (preferred && !preferred.disabled
      ? preferred
      : button(target.direction === "up" ? "down" : "up")
    )?.focus();
  }, [template.value]);

  async function change(
    action: () => Promise<SectorTemplate>,
    done: string,
    { notify = false } = {},
  ): Promise<boolean> {
    setBusy(true);
    try {
      template.set(await action());
      available.reload();
      setAnnouncement(done);
      if (notify) toast.success(done);
      return true;
    } catch (error) {
      if (handleSessionExpired(error)) return false;
      toast.error(errorMessage(error));
      // Someone else changed the template: show its current state.
      if (error instanceof ApiError && [400, 404, 409].includes(error.status)) {
        template.reload();
        available.reload();
      }
      return false;
    } finally {
      setBusy(false);
    }
  }

  if (template.value === null) {
    return (
      <>
        <BackLink />
        {template.error ? (
          <Alert variant="destructive" className="mt-4">
            <AlertTitle>No se pudo cargar la plantilla</AlertTitle>
            <AlertDescription>{template.error.message}</AlertDescription>
            {!(
              template.error instanceof ApiError &&
              template.error.status === 404
            ) && (
              <Button
                variant="outline"
                className="mt-2 w-fit text-foreground"
                onClick={template.reload}
              >
                Reintentar
              </Button>
            )}
          </Alert>
        ) : (
          <div className="mt-4">
            <ListSkeleton label="Cargando plantilla…" />
          </div>
        )}
      </>
    );
  }

  const { sector, items } = template.value;
  const rows = displayOrder(items);
  // While the template reloads, e.g. after someone else changed it, its rows
  // may be stale, so they cannot be edited.
  const locked = busy || template.loading;

  function move(row: TemplateRow, direction: "up" | "down") {
    const index = rows.indexOf(row);
    const other = rows[direction === "up" ? index - 1 : index + 1];
    if (!other) return;
    const order = rows.map((current) =>
      current === row ? other : current === other ? row : current,
    );
    pendingFocus.current = { id: row.attribute.id, direction };
    void change(
      () =>
        api.templates.reorder(
          sector.id,
          order.map((current) => current.attribute.id),
        ),
      `${row.attribute.name} se movió ${direction === "up" ? "arriba" : "abajo"}.`,
    );
  }

  async function confirmRemoval() {
    if (!removing) return;
    const row = removing;
    const removed = await change(
      () => api.templates.remove(sector.id, row.attribute.id),
      `${row.attribute.name} se quitó de la plantilla.`,
      { notify: true },
    );
    if (removed) setRemoving(null);
  }

  return (
    <>
      <BackLink />
      <PageEyebrow
        section="/catalogo/sectores"
        details={["Plantilla"]}
        className="mt-3"
      />
      <div className="flex flex-wrap items-center gap-3">
        <h1
          ref={headingRef}
          tabIndex={-1}
          className="text-2xl font-semibold tracking-tight outline-none"
        >
          Plantilla de {sector.name}
        </h1>
        {!sector.isActive && (
          <Badge variant="destructive">Sector inactivo</Badge>
        )}
      </div>
      <p className="mt-1 text-sm text-muted-foreground">
        Atributos de la ficha técnica que comparten los productos del sector.
      </p>
      <p role="status" className="sr-only">
        {announcement}
      </p>

      {template.error && (
        <Alert variant="destructive" className="mt-4">
          <AlertTitle>No se pudo actualizar la plantilla</AlertTitle>
          <AlertDescription>{template.error.message}</AlertDescription>
          <Button
            variant="outline"
            className="mt-2 w-fit text-foreground"
            onClick={template.reload}
          >
            Reintentar
          </Button>
        </Alert>
      )}

      {canEdit && (
        <AddAttributeForm
          available={available}
          busy={locked}
          onAdd={(attribute, required) =>
            change(
              () => api.templates.add(sector.id, attribute.id, required),
              `${attribute.name} se agregó a la plantilla.`,
              { notify: true },
            )
          }
        />
      )}

      {items.length === 0 ? (
        <div className="mt-4 rounded-xl border bg-card p-8 text-center text-muted-foreground">
          La plantilla aún no tiene atributos.
        </div>
      ) : (
        <div className="mt-4 flex flex-col gap-6" aria-busy={locked}>
          {BLOCKS.map((block) => {
            const blockRows = rows.filter(
              (row) => row.attribute.block === block,
            );
            if (blockRows.length === 0) return null;
            const headingId = `template-${block}`;
            return (
              <section key={block} aria-labelledby={headingId}>
                <h2 id={headingId} className="mb-2 text-base font-semibold">
                  {BLOCK_LABELS[block]}{" "}
                  <span className="font-normal text-muted-foreground">
                    ({blockRows.length})
                  </span>
                </h2>
                <div className="overflow-x-auto rounded-xl border bg-card">
                  {/* Fixed widths keep the columns aligned across blocks. */}
                  <Table className="min-w-[40rem] table-fixed">
                    <TableHeader>
                      <TableRow>
                        <TableHead scope="col">Atributo</TableHead>
                        <TableHead scope="col" className="w-32">
                          Unidad
                        </TableHead>
                        <TableHead scope="col" className="w-48">
                          Tipo
                        </TableHead>
                        <TableHead scope="col" className="w-28 text-center">
                          Obligatorio
                        </TableHead>
                        {canEdit && (
                          <TableHead scope="col" className="w-32 text-center">
                            Acciones
                          </TableHead>
                        )}
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {blockRows.map((row, index) => {
                        const { attribute } = row;
                        return (
                          <TableRow key={attribute.id}>
                            <TableCell className="whitespace-normal">
                              <span className="flex items-center gap-2">
                                {attribute.name}
                                {!attribute.isActive && (
                                  <Badge variant="destructive">Inactivo</Badge>
                                )}
                              </span>
                            </TableCell>
                            <TableCell>{attribute.unit ?? MISSING}</TableCell>
                            <TableCell>
                              {VALUE_TYPE_LABELS[attribute.valueType]}
                            </TableCell>
                            <TableCell className="text-center">
                              {canEdit ? (
                                <input
                                  type="checkbox"
                                  className={CHECKBOX}
                                  aria-label={`Obligatorio: ${attribute.name}`}
                                  checked={row.required}
                                  disabled={locked}
                                  onChange={(event) =>
                                    void change(
                                      () =>
                                        api.templates.setRequired(
                                          sector.id,
                                          attribute.id,
                                          event.target.checked,
                                        ),
                                      `${attribute.name} ${
                                        event.target.checked
                                          ? "ahora es obligatorio"
                                          : "ya no es obligatorio"
                                      }.`,
                                    )
                                  }
                                />
                              ) : row.required ? (
                                "Sí"
                              ) : (
                                "No"
                              )}
                            </TableCell>
                            {canEdit && (
                              <TableCell className="text-center whitespace-nowrap">
                                <Button
                                  variant="ghost"
                                  size="icon-sm"
                                  aria-label={`Subir ${attribute.name}`}
                                  data-move={`${attribute.id}-up`}
                                  disabled={locked || index === 0}
                                  onClick={() => move(row, "up")}
                                >
                                  <ArrowUpIcon aria-hidden="true" />
                                </Button>
                                <Button
                                  variant="ghost"
                                  size="icon-sm"
                                  aria-label={`Bajar ${attribute.name}`}
                                  data-move={`${attribute.id}-down`}
                                  disabled={
                                    locked || index === blockRows.length - 1
                                  }
                                  onClick={() => move(row, "down")}
                                >
                                  <ArrowDownIcon aria-hidden="true" />
                                </Button>
                                <Button
                                  variant="ghost"
                                  size="icon-sm"
                                  aria-label={`Quitar ${attribute.name}`}
                                  disabled={locked}
                                  onClick={() => setRemoving(row)}
                                >
                                  <Trash2Icon aria-hidden="true" />
                                </Button>
                              </TableCell>
                            )}
                          </TableRow>
                        );
                      })}
                    </TableBody>
                  </Table>
                </div>
              </section>
            );
          })}
        </div>
      )}

      <Dialog
        open={removing !== null}
        onOpenChange={(open) => {
          if (!open && !busy) setRemoving(null);
        }}
      >
        <DialogContent
          className="sm:max-w-md"
          onCloseAutoFocus={(event) => {
            // The row may be gone, so the heading takes the focus.
            event.preventDefault();
            headingRef.current?.focus();
          }}
        >
          <DialogHeader className="border-b pr-12">
            <DialogTitle>Quitar atributo</DialogTitle>
            <DialogDescription>
              ¿Quitar {removing?.attribute.name} de la plantilla de{" "}
              {sector.name}? La ficha técnica del sector dejará de incluirlo.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter className="border-t">
            <div className="flex justify-end gap-2">
              <Button
                variant="outline"
                size="lg"
                disabled={locked}
                onClick={() => setRemoving(null)}
              >
                Cancelar
              </Button>
              <Button
                variant="destructive"
                size="lg"
                disabled={locked}
                onClick={() => void confirmRemoval()}
              >
                Quitar
              </Button>
            </div>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}

function BackLink() {
  return (
    <Button asChild variant="ghost" className="-ml-2 w-fit">
      <Link href="/catalogo/sectores">
        <ArrowLeftIcon aria-hidden="true" />
        Volver a sectores
      </Link>
    </Button>
  );
}

interface AddAttributeFormProps {
  available: {
    value: AttributeSummary[] | null;
    error: Error | null;
    reload: () => void;
  };
  busy: boolean;
  onAdd: (attribute: AttributeSummary, required: boolean) => Promise<boolean>;
}

function AddAttributeForm({ available, busy, onAdd }: AddAttributeFormProps) {
  const [selected, setSelected] = useState("");
  const [required, setRequired] = useState(false);
  const attributes = available.value;
  // A reload may drop the selected attribute, e.g. after it was added.
  const choice = attributes?.find(({ id }) => String(id) === selected);

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!choice) return;
    if (await onAdd(choice, required)) {
      setSelected("");
      setRequired(false);
    }
  }

  const placeholder =
    attributes === null
      ? available.error
        ? "Atributos no disponibles"
        : "Cargando atributos…"
      : attributes.length === 0
        ? "No hay atributos para agregar"
        : "Seleccione un atributo";

  return (
    <form
      aria-label="Agregar atributo"
      className="mt-4 flex flex-wrap items-center gap-3 rounded-xl border bg-card p-3"
      onSubmit={(event) => void submit(event)}
    >
      <div className="w-full sm:w-80">
        <NativeSelect
          className="h-9"
          aria-label="Atributo a agregar"
          disabled={!attributes?.length}
          value={choice ? selected : ""}
          onChange={(event) => setSelected(event.target.value)}
        >
          <option value="">{placeholder}</option>
          {BLOCKS.map((block) => {
            const group = attributes?.filter(
              (attribute) => attribute.block === block,
            );
            return group?.length ? (
              <optgroup key={block} label={BLOCK_LABELS[block]}>
                {group.map((attribute) => (
                  <option key={attribute.id} value={attribute.id}>
                    {attribute.unit
                      ? `${attribute.name} (${attribute.unit})`
                      : attribute.name}
                  </option>
                ))}
              </optgroup>
            ) : null;
          })}
        </NativeSelect>
      </div>
      <label className="flex items-center gap-2 text-sm">
        <input
          type="checkbox"
          className={CHECKBOX}
          checked={required}
          onChange={(event) => setRequired(event.target.checked)}
        />
        Obligatorio
      </label>
      <Button type="submit" className="h-9" disabled={busy || !choice}>
        <PlusIcon aria-hidden="true" />
        Agregar
      </Button>
      {available.error && (
        <Button
          type="button"
          variant="outline"
          className="h-9"
          title={available.error.message}
          onClick={available.reload}
        >
          <RotateCwIcon aria-hidden="true" />
          Reintentar atributos
        </Button>
      )}
    </form>
  );
}
