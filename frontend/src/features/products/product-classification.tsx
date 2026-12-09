"use client";

import { TagIcon } from "lucide-react";
import { useCallback, useRef, useState } from "react";
import { toast } from "sonner";

import { FormDialog } from "@/components/list/form-dialog";
import { ListSkeleton } from "@/components/list/list-parts";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { dimensionTone } from "@/features/catalog/dimension-tone";
import { Button } from "@/components/ui/button";
import { useResource } from "@/hooks/use-resource";
import { useSessionExpired } from "@/hooks/use-session-expired";
import { api, ApiError, UNAVAILABLE_MESSAGE } from "@/lib/api/client";
import type { ProductDetail, TagDimension } from "@/lib/api/types";
import { cn } from "@/lib/utils";

const CHECKBOX =
  "size-4 shrink-0 accent-primary outline-none focus-visible:ring-3 focus-visible:ring-ring/50";

interface ProductClassificationProps {
  product: ProductDetail;
  canEdit: boolean;
  onSaved: (product: ProductDetail) => void;
  className?: string;
}

/** Classification tags of a product, grouped by dimension. */
export function ProductClassification({
  product,
  canEdit,
  onSaved,
  className,
}: ProductClassificationProps) {
  const [editing, setEditing] = useState(false);
  const buttonRef = useRef<HTMLButtonElement>(null);

  return (
    <section
      aria-labelledby="classification-title"
      className={cn("flex flex-col rounded-xl border bg-card p-4", className)}
    >
      <h2 id="classification-title" className="font-semibold">
        Clasificación
      </h2>
      {product.tags.length === 0 ? (
        <p className="mt-2 text-sm text-muted-foreground">
          El producto no tiene etiquetas.
        </p>
      ) : (
        <dl className="mt-2 flex flex-col gap-2">
          {product.tags.map((group) => (
            <div
              key={group.dimension.id}
              className="flex flex-wrap items-baseline gap-2"
            >
              <dt className="text-sm text-muted-foreground">
                {group.dimension.name}
                {!group.dimension.isActive && " (inactiva)"}:
              </dt>
              {group.tags.map((tag) => (
                <dd key={tag.id}>
                  <Badge
                    variant="outline"
                    className={dimensionTone(group.dimension.id)}
                  >
                    {tag.name}
                    {!tag.isActive && " (inactiva)"}
                  </Badge>
                </dd>
              ))}
            </div>
          ))}
        </dl>
      )}
      {/* mt-auto pins the action to the bottom of the stretched card. */}
      {canEdit && (
        <div className="mt-auto flex justify-center pt-4">
          <Button ref={buttonRef} onClick={() => setEditing(true)}>
            <TagIcon aria-hidden="true" />
            Editar clasificación
          </Button>
        </div>
      )}
      {editing && (
        <ClassificationDialog
          product={product}
          onClose={() => setEditing(false)}
          onSaved={(saved) => {
            setEditing(false);
            onSaved(saved);
          }}
          onRestoreFocus={() => buttonRef.current?.focus()}
        />
      )}
    </section>
  );
}

interface ClassificationDialogProps {
  product: ProductDetail;
  onClose: () => void;
  onSaved: (product: ProductDetail) => void;
  onRestoreFocus: () => void;
}

/**
 * Tags offered per dimension: the active ones plus every checked or
 * already-assigned tag, so an inactive one can still be unticked.
 */
function choices(dimensions: TagDimension[], kept: Set<number>) {
  return dimensions
    .map((dimension) => ({
      dimension,
      tags: dimension.tags.filter(
        (tag) =>
          kept.has(tag.id) || (tag.isActive && dimension.isActive),
      ),
    }))
    .filter((group) => group.tags.length > 0);
}

function ClassificationDialog({
  product,
  onClose,
  onSaved,
  onRestoreFocus,
}: ClassificationDialogProps) {
  const handleSessionExpired = useSessionExpired();
  const load = useCallback(
    (signal: AbortSignal) => api.tags.list(true, signal),
    [],
  );
  const dimensions = useResource(load);
  const [selected, setSelected] = useState(
    () =>
      new Set(product.tags.flatMap((group) => group.tags.map((tag) => tag.id))),
  );
  const [assigned] = useState(() => new Set(selected));
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string>();

  function toggle(id: number, checked: boolean) {
    setSelected((current) => {
      const next = new Set(current);
      if (checked) next.add(id);
      else next.delete(id);
      return next;
    });
  }

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!dimensions.value) return;
    setSubmitting(true);
    setError(undefined);
    try {
      const saved = await api.products.setTags(product.id, [...selected]);
      toast.success("La clasificación se guardó.");
      onSaved(saved);
    } catch (caught) {
      if (handleSessionExpired(caught)) return;
      setError(
        caught instanceof ApiError ? caught.message : UNAVAILABLE_MESSAGE,
      );
      // An inactive or missing tag means the list is stale.
      if (caught instanceof ApiError && caught.status === 400) {
        dimensions.reload();
      }
    } finally {
      setSubmitting(false);
    }
  }

  const groups = dimensions.value
    ? choices(dimensions.value, new Set([...assigned, ...selected]))
    : null;

  return (
    <FormDialog
      open
      title="Editar clasificación"
      description={`Etiquetas de ${product.name}.`}
      errorTitle="No se pudo guardar la clasificación"
      error={error}
      submitting={submitting}
      submitDisabled={dimensions.value === null}
      onSubmit={submit}
      onClose={onClose}
      onRestoreFocus={onRestoreFocus}
    >
      {dimensions.error && !dimensions.value ? (
        <Alert variant="destructive">
          <AlertTitle>No se pudieron cargar las etiquetas</AlertTitle>
          <AlertDescription>{dimensions.error.message}</AlertDescription>
          <Button
            type="button"
            variant="outline"
            className="mt-2 w-fit text-foreground"
            onClick={dimensions.reload}
          >
            Reintentar
          </Button>
        </Alert>
      ) : groups === null ? (
        <ListSkeleton label="Cargando etiquetas…" />
      ) : groups.length === 0 ? (
        <p className="text-muted-foreground">No hay etiquetas activas.</p>
      ) : (
        <div className="flex flex-col gap-4">
          {groups.map(({ dimension, tags }) => (
            <fieldset key={dimension.id} className="flex flex-col gap-2">
              <legend className="mb-1 font-medium">
                {dimension.name}
                {!dimension.isActive && " (inactiva)"}
              </legend>
              {tags.map((tag) => (
                <label key={tag.id} className="flex items-center gap-2 text-sm">
                  <input
                    type="checkbox"
                    className={CHECKBOX}
                    checked={selected.has(tag.id)}
                    onChange={(event) => toggle(tag.id, event.target.checked)}
                  />
                  {tag.name}
                  {!tag.isActive && " (inactiva)"}
                </label>
              ))}
            </fieldset>
          ))}
        </div>
      )}
    </FormDialog>
  );
}
