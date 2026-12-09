"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useForm } from "react-hook-form";
import { toast } from "sonner";
import { z } from "zod";

import { FormDialog } from "@/components/list/form-dialog";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import {
  Field,
  FieldError,
  FieldGroup,
  FieldLabel,
} from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/ui/native-select";
import { useSessionExpired } from "@/hooks/use-session-expired";
import { api, ApiError, UNAVAILABLE_MESSAGE } from "@/lib/api/client";
import type { Category, Sector } from "@/lib/api/types";
import type { SectorOptions } from "./use-sector-options";

type SectorOption = Pick<Sector, "id" | "name"> & { isActive?: boolean };

/**
 * The sector of the edited category is always an option, even when it is
 * missing from the loaded list.
 */
function withCurrentSector(
  sectors: Sector[],
  current: Category["sector"] | undefined,
): SectorOption[] {
  return current && !sectors.some(({ id }) => id === current.id)
    ? [...sectors, current]
    : sectors;
}

const schema = (kind: Kind) =>
  z.object({
    sectorId:
      kind === "category"
        ? z.string().regex(/^[0-9]+$/, "Seleccione un sector.")
        : z.string(),
    name: z
      .string()
      .trim()
      .min(1, "Ingrese el nombre.")
      .max(100, "El nombre no puede superar los 100 caracteres."),
    isActive: z.boolean(),
  });

type Values = z.infer<ReturnType<typeof schema>>;
type Kind = "sector" | "category";

const TEXT = {
  sector: {
    noun: "sector",
    create: "Nuevo sector",
    edit: "Editar sector",
    intro: "Complete los datos del nuevo sector.",
    placeholder: "Ej.: Terminados Monolíticos",
    created: "Sector creado correctamente.",
    updated: "Sector actualizado correctamente.",
    failed: "No se pudo guardar el sector",
  },
  category: {
    noun: "categoría",
    create: "Nueva categoría",
    edit: "Editar categoría",
    intro: "Complete los datos de la nueva categoría.",
    placeholder: "Ej.: Aislantes",
    created: "Categoría creada correctamente.",
    updated: "Categoría actualizada correctamente.",
    failed: "No se pudo guardar la categoría",
  },
} as const;

type CatalogFormDialogProps = {
  open: boolean;
  onClose: () => void;
  onSaved: () => void;
  onRestoreFocus: () => void;
} & (
  | { kind: "sector"; item: Sector | null }
  | {
      kind: "category";
      item: Category | null;
      /** Options of the sector select. */
      sectorOptions: SectorOptions;
    }
);

/** Creates or edits a sector or a category. */
export function CatalogFormDialog(props: CatalogFormDialogProps) {
  const { kind, item, open, onClose, onSaved, onRestoreFocus } = props;
  const text = TEXT[kind];
  const handleSessionExpired = useSessionExpired();
  const initial: Values = {
    sectorId: kind === "category" && props.item ? String(props.item.sector.id) : "",
    name: item?.name ?? "",
    isActive: item?.isActive ?? true,
  };
  const {
    register,
    handleSubmit,
    setError,
    formState: { errors, isSubmitting },
  } = useForm<Values>({
    resolver: zodResolver(schema(kind)),
    defaultValues: initial,
  });

  async function onSubmit(values: Values) {
    const input = {
      name: values.name,
      isActive: values.isActive,
      ...(kind === "category" && { sectorId: Number(values.sectorId) }),
    };
    try {
      if (item) {
        const changes = Object.fromEntries(
          Object.entries(input).filter(
            ([field, value]) =>
              String(value) !== String(initial[field as keyof Values]),
          ),
        );
        if (Object.keys(changes).length === 0) {
          toast.info("No hay cambios para guardar.");
          onClose();
          return;
        }
        await (kind === "sector"
          ? api.sectors.update(item.id, changes)
          : api.categories.update(item.id, changes));
      } else if (kind === "sector") {
        await api.sectors.create(input);
      } else {
        await api.categories.create({ ...input, sectorId: Number(values.sectorId) });
      }
    } catch (error) {
      if (!handleSessionExpired(error)) {
        showError(error);
      }
      return;
    }
    toast.success(item ? text.updated : text.created);
    onSaved();
  }

  function showError(error: unknown) {
    if (!(error instanceof ApiError)) {
      setError("root", { message: UNAVAILABLE_MESSAGE });
      return;
    }
    if (error.field === "name" || error.field === "sectorId") {
      setError(error.field, { message: error.message }, { shouldFocus: true });
      return;
    }
    setError("root", { message: [error.message, ...error.details].join(" ") });
  }

  /** Props shared by every registered control. */
  function control(name: keyof Values) {
    return {
      id: `${kind}-${name}`,
      "aria-invalid": !!errors[name],
      "aria-describedby": errors[name] ? `${kind}-${name}-error` : undefined,
      ...register(name),
    };
  }

  return (
    <FormDialog
      open={open}
      title={item ? text.edit : text.create}
      description={item ? `Modifique los datos de ${item.name}.` : text.intro}
      errorTitle={text.failed}
      error={errors.root?.message}
      submitting={isSubmitting}
      onSubmit={handleSubmit(onSubmit)}
      onClose={onClose}
      onRestoreFocus={onRestoreFocus}
    >
      <FieldGroup>
        {props.kind === "category" && (
          <Field data-invalid={!!errors.sectorId}>
            <FieldLabel htmlFor="category-sectorId">Sector</FieldLabel>
            {props.sectorOptions.sectors === null ? (
              // Rendered only with its options, so the select never shows a
              // sector other than the one held by the form.
              <NativeSelect
                id="category-sectorId"
                className="h-9"
                disabled
                aria-describedby="category-sectorId-status"
              >
                <option>
                  {props.sectorOptions.error
                    ? "Sectores no disponibles"
                    : "Cargando sectores…"}
                </option>
              </NativeSelect>
            ) : (
              <NativeSelect className="h-9" {...control("sectorId")}>
                <option value="" disabled>
                  Seleccione un sector
                </option>
                {withCurrentSector(
                  props.sectorOptions.sectors,
                  props.item?.sector,
                ).map((sector) => (
                  <option key={sector.id} value={sector.id}>
                    {sector.isActive === false
                      ? `${sector.name} (inactivo)`
                      : sector.name}
                  </option>
                ))}
              </NativeSelect>
            )}
            {props.sectorOptions.error && (
              <Alert id="category-sectorId-status" variant="destructive">
                <AlertTitle>No se pudieron cargar los sectores</AlertTitle>
                <AlertDescription>{props.sectorOptions.error}</AlertDescription>
                <Button
                  type="button"
                  variant="outline"
                  className="mt-2 w-fit text-foreground"
                  onClick={props.sectorOptions.retry}
                >
                  Reintentar
                </Button>
              </Alert>
            )}
            <FieldError id="category-sectorId-error" errors={[errors.sectorId]} />
          </Field>
        )}
        <Field data-invalid={!!errors.name}>
          <FieldLabel htmlFor={`${kind}-name`}>Nombre</FieldLabel>
          <Input
            className="h-9"
            autoComplete="off"
            placeholder={text.placeholder}
            {...control("name")}
          />
          <FieldError id={`${kind}-name-error`} errors={[errors.name]} />
        </Field>
        {/* New items are always active. */}
        {item && (
          <Field orientation="horizontal">
            <input
              type="checkbox"
              className="size-4 shrink-0 accent-primary outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
              {...control("isActive")}
            />
            <FieldLabel htmlFor={`${kind}-isActive`}>Activo</FieldLabel>
          </Field>
        )}
      </FieldGroup>
    </FormDialog>
  );
}
