"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { Controller, useForm } from "react-hook-form";
import { toast } from "sonner";
import { z } from "zod";

import { FormDialog } from "@/components/list/form-dialog";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import {
  Field,
  FieldDescription,
  FieldError,
  FieldGroup,
  FieldLabel,
} from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { useSessionExpired } from "@/hooks/use-session-expired";
import { api, ApiError, UNAVAILABLE_MESSAGE } from "@/lib/api/client";
import type { TagRow, TagRowInput } from "@/lib/api/types";
import {
  DimensionCombobox,
  type DimensionOption,
  findDimension,
  sameName,
} from "./dimension-combobox";

const schema = z.object({
  dimension: z
    .string()
    .trim()
    .min(1, "Elija o escriba una dimensión.")
    .max(100, "La dimensión no puede superar los 100 caracteres."),
  name: z
    .string()
    .trim()
    .min(1, "Ingrese el nombre.")
    .max(100, "El nombre no puede superar los 100 caracteres."),
  isActive: z.boolean(),
});

type Values = z.infer<typeof schema>;

const INACTIVE_DIMENSION_MESSAGE =
  "La dimensión seleccionada está inactiva. Elija una dimensión activa.";

export interface DimensionOptions {
  /** Null while loading or after a failure. */
  dimensions: DimensionOption[] | null;
  error: string | null;
  retry: () => void;
}

interface TagFormDialogProps {
  item: TagRow | null;
  dimensionOptions: DimensionOptions;
  open: boolean;
  onClose: () => void;
  onSaved: () => void;
  onRestoreFocus: () => void;
}

/**
 * Creates or edits a tag together with its dimension: an existing dimension
 * is chosen from the list, and a new name creates the dimension on save.
 * Choosing another dimension moves the tag there.
 */
export function TagFormDialog({
  item,
  dimensionOptions,
  open,
  onClose,
  onSaved,
  onRestoreFocus,
}: TagFormDialogProps) {
  const handleSessionExpired = useSessionExpired();
  const initial: Values = {
    dimension: item?.dimension.name ?? "",
    name: item?.name ?? "",
    isActive: item?.isActive ?? true,
  };
  const {
    control,
    register,
    handleSubmit,
    setError,
    formState: { errors, isSubmitting },
  } = useForm<Values>({
    resolver: zodResolver(schema),
    defaultValues: initial,
  });
  const dimensions = dimensionOptions.dimensions;

  async function onSubmit(values: Values) {
    // Matching ignores case and accents, like the database does.
    const existing = findDimension(dimensions ?? [], values.dimension);
    // A tag may stay in its inactive dimension, but none can be added to one.
    if (existing && !existing.isActive && existing.id !== item?.dimension.id) {
      setError(
        "dimension",
        { message: INACTIVE_DIMENSION_MESSAGE },
        { shouldFocus: true },
      );
      return;
    }
    const dimension: Pick<TagRowInput, "dimensionId" | "dimensionName"> =
      existing
        ? { dimensionId: existing.id }
        : { dimensionName: values.dimension };
    try {
      if (item) {
        // The current dimension counts as unchanged even when the loaded list
        // is stale, so it is never created again.
        const moved =
          !sameName(values.dimension, item.dimension.name) &&
          existing?.id !== item.dimension.id;
        const changes: Partial<TagRowInput> = {
          ...(moved && dimension),
          ...(values.name !== item.name && { name: values.name }),
          ...(values.isActive !== item.isActive && {
            isActive: values.isActive,
          }),
        };
        if (Object.keys(changes).length === 0) {
          toast.info("No hay cambios para guardar.");
          onClose();
          return;
        }
        await api.tags.update(item.id, changes);
      } else {
        await api.tags.create({
          name: values.name,
          isActive: true,
          ...dimension,
        });
      }
    } catch (error) {
      if (!handleSessionExpired(error)) {
        showError(error);
      }
      return;
    }
    toast.success(
      item
        ? "Etiqueta actualizada correctamente."
        : existing
          ? "Etiqueta creada correctamente."
          : "Etiqueta y dimensión creadas correctamente.",
    );
    onSaved();
  }

  function showError(error: unknown) {
    if (!(error instanceof ApiError)) {
      setError("root", { message: UNAVAILABLE_MESSAGE });
      return;
    }
    if (error.field === "name") {
      setError("name", { message: error.message }, { shouldFocus: true });
      return;
    }
    if (error.field === "dimensionId" || error.field === "dimensionName") {
      setError("dimension", { message: error.message }, { shouldFocus: true });
      // Someone else created (or changed) that dimension: with a fresh list
      // the next save resolves the name to the existing one.
      dimensionOptions.retry();
      return;
    }
    setError("root", { message: [error.message, ...error.details].join(" ") });
  }

  const describedBy = (field: keyof Values, ...ids: string[]) =>
    [...ids, errors[field] && `tag-${field}-error`].filter(Boolean).join(" ") ||
    undefined;

  return (
    <FormDialog
      open={open}
      title={item ? "Editar etiqueta" : "Nueva etiqueta"}
      description={
        item
          ? `Modifique los datos de ${item.name}.`
          : "Elija la dimensión o escriba una nueva, y el nombre de la etiqueta."
      }
      errorTitle="No se pudo guardar la etiqueta"
      error={errors.root?.message}
      submitting={isSubmitting}
      // Without the list, an existing dimension could be created again.
      submitDisabled={dimensions === null}
      onSubmit={handleSubmit(onSubmit)}
      onClose={onClose}
      onRestoreFocus={onRestoreFocus}
    >
      <FieldGroup>
        <Field data-invalid={!!errors.dimension}>
          <FieldLabel htmlFor="tag-dimension">Dimensión</FieldLabel>
          <Controller
            control={control}
            name="dimension"
            render={({ field }) => (
              <DimensionCombobox
                id="tag-dimension"
                ref={field.ref}
                name={field.name}
                options={dimensions ?? []}
                currentId={item?.dimension.id}
                disabled={dimensions === null}
                placeholder={
                  dimensions !== null
                    ? "Ej.: Industria"
                    : dimensionOptions.error
                      ? "Dimensiones no disponibles"
                      : "Cargando dimensiones…"
                }
                value={field.value}
                onChange={field.onChange}
                onBlur={field.onBlur}
                aria-invalid={!!errors.dimension}
                aria-describedby={describedBy(
                  "dimension",
                  "tag-dimension-hint",
                  ...(dimensionOptions.error ? ["tag-dimension-status"] : []),
                )}
              />
            )}
          />
          <FieldDescription id="tag-dimension-hint">
            {item
              ? "Elegir otra dimensión mueve la etiqueta al final de esa dimensión."
              : "Si la dimensión no existe, se crea al guardar."}
          </FieldDescription>
          {dimensionOptions.error && (
            <Alert id="tag-dimension-status" variant="destructive">
              <AlertTitle>No se pudieron cargar las dimensiones</AlertTitle>
              <AlertDescription>{dimensionOptions.error}</AlertDescription>
              <Button
                type="button"
                variant="outline"
                className="mt-2 w-fit text-foreground"
                onClick={dimensionOptions.retry}
              >
                Reintentar
              </Button>
            </Alert>
          )}
          <FieldError id="tag-dimension-error" errors={[errors.dimension]} />
        </Field>
        <Field data-invalid={!!errors.name}>
          <FieldLabel htmlFor="tag-name">Nombre</FieldLabel>
          <Input
            id="tag-name"
            className="h-9"
            autoComplete="off"
            placeholder="Ej.: Siderurgia"
            aria-invalid={!!errors.name}
            aria-describedby={describedBy("name")}
            {...register("name")}
          />
          <FieldError id="tag-name-error" errors={[errors.name]} />
        </Field>
        {/* New tags are always active. */}
        {item && (
          <Field orientation="horizontal">
            <input
              id="tag-isActive"
              type="checkbox"
              className="size-4 shrink-0 accent-primary outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
              {...register("isActive")}
            />
            <FieldLabel htmlFor="tag-isActive">Activa</FieldLabel>
          </Field>
        )}
      </FieldGroup>
    </FormDialog>
  );
}
