"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import {
  ArrowDownIcon,
  ArrowUpIcon,
  PlusIcon,
  Trash2Icon,
} from "lucide-react";
import { useFieldArray, useForm, useWatch } from "react-hook-form";
import { toast } from "sonner";
import { z } from "zod";

import { FormDialog } from "@/components/list/form-dialog";
import { Button } from "@/components/ui/button";
import {
  Field,
  FieldDescription,
  FieldError,
  FieldGroup,
  FieldLabel,
  FieldLegend,
  FieldSet,
} from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/ui/native-select";
import { useSessionExpired } from "@/hooks/use-session-expired";
import { api, ApiError, UNAVAILABLE_MESSAGE } from "@/lib/api/client";
import type { Attribute, AttributeInput } from "@/lib/api/types";
import {
  BLOCK_LABELS,
  BLOCKS,
  VALUE_TYPE_LABELS,
  VALUE_TYPES,
} from "./attribute-labels";

/** Same comparison as the database, which ignores case and accents. */
function comparable(value: string): string {
  return value
    .trim()
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLocaleLowerCase("es");
}

const schema = z
  .object({
    name: z
      .string()
      .trim()
      .min(1, "Ingrese el nombre.")
      .max(100, "El nombre no puede superar los 100 caracteres."),
    unit: z
      .string()
      .trim()
      .max(30, "La unidad no puede superar los 30 caracteres."),
    block: z.enum(BLOCKS, "Seleccione un bloque."),
    valueType: z.enum(VALUE_TYPES, "Seleccione un tipo de valor."),
    filterable: z.boolean(),
    isActive: z.boolean(),
    options: z.array(
      z.object({
        /** Absent for a new option. */
        optionId: z.number().optional(),
        // Checked below, and only for option lists: rows left over after
        // switching to another type are hidden and must not block the save.
        value: z.string().trim(),
        isActive: z.boolean(),
      }),
    ),
  })
  .superRefine((values, context) => {
    if (values.valueType !== "OPTION") return;
    let valid = true;
    for (const [index, option] of values.options.entries()) {
      const message =
        option.value === ""
          ? "Ingrese la opción."
          : option.value.length > 100
            ? "La opción no puede superar los 100 caracteres."
            : null;
      if (message) {
        valid = false;
        context.addIssue({
          code: "custom",
          path: ["options", index, "value"],
          message,
        });
      }
    }
    if (!valid) return;
    if (!values.options.some((option) => option.isActive)) {
      context.addIssue({
        code: "custom",
        path: ["options"],
        message: "Agregue al menos una opción activa.",
      });
      return;
    }
    const keys = values.options.map((option) => comparable(option.value));
    if (new Set(keys).size !== keys.length) {
      context.addIssue({
        code: "custom",
        path: ["options"],
        message: "Las opciones no pueden repetirse.",
      });
    }
  });

type FormInput = z.input<typeof schema>;
type Values = z.output<typeof schema>;

interface AttributeFormDialogProps {
  item: Attribute | null;
  open: boolean;
  onClose: () => void;
  onSaved: () => void;
  onRestoreFocus: () => void;
}

function initialValues(item: Attribute | null): FormInput {
  return {
    name: item?.name ?? "",
    unit: item?.unit ?? "",
    block: item?.block ?? ("" as never),
    valueType: item?.valueType ?? ("" as never),
    filterable: item?.filterable ?? false,
    isActive: item?.isActive ?? true,
    options:
      item?.options.map((option) => ({
        optionId: option.id,
        value: option.value,
        isActive: option.isActive,
      })) ?? [],
  };
}

function toInput(values: Values): AttributeInput {
  return {
    name: values.name,
    unit: values.unit,
    block: values.block,
    valueType: values.valueType,
    filterable: values.filterable,
    isActive: values.isActive,
    options:
      values.valueType === "OPTION"
        ? values.options.map(({ optionId, value, isActive }) => ({
            ...(optionId !== undefined && { id: optionId }),
            value,
            isActive,
          }))
        : [],
  };
}

const CHECKBOX =
  "size-4 shrink-0 accent-primary outline-none focus-visible:ring-3 focus-visible:ring-ring/50";

/** Creates or edits an attribute and its options. */
export function AttributeFormDialog({
  item,
  open,
  onClose,
  onSaved,
  onRestoreFocus,
}: AttributeFormDialogProps) {
  const handleSessionExpired = useSessionExpired();
  const initial = initialValues(item);
  // Options are never deleted, so the type of an attribute with options is
  // fixed.
  const typeLocked = (item?.options.length ?? 0) > 0;
  const {
    control: formControl,
    register,
    handleSubmit,
    setError,
    formState: { errors, isSubmitting },
  } = useForm<FormInput, unknown, Values>({
    resolver: zodResolver(schema),
    defaultValues: initial,
  });
  const options = useFieldArray({
    control: formControl,
    name: "options",
    keyName: "key",
  });
  const valueType = useWatch({ control: formControl, name: "valueType" });
  const optionValues = useWatch({ control: formControl, name: "options" });

  async function onSubmit(values: Values) {
    const input = toInput(values);
    try {
      if (item) {
        const before = toInput(initialValues(item) as Values);
        const changes: Partial<AttributeInput> = Object.fromEntries(
          Object.entries(input).filter(
            ([field, value]) =>
              JSON.stringify(value) !==
              JSON.stringify(before[field as keyof AttributeInput]),
          ),
        );
        // The API rejects options on other types, and keeps the existing
        // ones, so they are only sent for option lists.
        if (input.valueType !== "OPTION") delete changes.options;
        if (Object.keys(changes).length === 0) {
          toast.info("No hay cambios para guardar.");
          onClose();
          return;
        }
        await api.attributes.update(item.id, changes);
      } else {
        await api.attributes.create(input);
      }
    } catch (error) {
      if (!handleSessionExpired(error)) {
        showError(error);
      }
      return;
    }
    toast.success(
      item ? "Atributo actualizado correctamente." : "Atributo creado correctamente.",
    );
    onSaved();
  }

  function showError(error: unknown) {
    if (!(error instanceof ApiError)) {
      setError("root", { message: UNAVAILABLE_MESSAGE });
      return;
    }
    if (error.field === "name" || error.field === "valueType") {
      setError(error.field, { message: error.message }, { shouldFocus: true });
      return;
    }
    if (error.field === "options") {
      setError("options", { message: error.message });
      return;
    }
    setError("root", { message: [error.message, ...error.details].join(" ") });
  }

  /** Props shared by the registered top-level controls. */
  function control(name: "name" | "unit" | "block" | "valueType") {
    return {
      id: `attribute-${name}`,
      "aria-invalid": !!errors[name],
      "aria-describedby": errors[name] ? `attribute-${name}-error` : undefined,
      ...register(name),
    };
  }

  const optionsError = errors.options?.message ?? errors.options?.root?.message;

  return (
    <FormDialog
      open={open}
      title={item ? "Editar atributo" : "Nuevo atributo"}
      description={
        item
          ? `Modifique los datos de ${item.name}.`
          : "Complete los datos del nuevo atributo."
      }
      errorTitle="No se pudo guardar el atributo"
      error={errors.root?.message}
      submitting={isSubmitting}
      onSubmit={handleSubmit(onSubmit)}
      onClose={onClose}
      onRestoreFocus={onRestoreFocus}
    >
      <FieldGroup>
        <Field data-invalid={!!errors.name}>
          <FieldLabel htmlFor="attribute-name">Nombre</FieldLabel>
          <Input
            className="h-9"
            autoComplete="off"
            placeholder="Ej.: Densidad aparente"
            {...control("name")}
          />
          <FieldError id="attribute-name-error" errors={[errors.name]} />
        </Field>
        <Field data-invalid={!!errors.unit}>
          <FieldLabel htmlFor="attribute-unit">Unidad</FieldLabel>
          <Input
            className="h-9"
            autoComplete="off"
            placeholder="Ej.: g/cm³ (opcional)"
            {...control("unit")}
          />
          <FieldError id="attribute-unit-error" errors={[errors.unit]} />
        </Field>
        <Field data-invalid={!!errors.block}>
          <FieldLabel htmlFor="attribute-block">Bloque</FieldLabel>
          <NativeSelect className="h-9" {...control("block")}>
            <option value="" disabled>
              Seleccione un bloque
            </option>
            {BLOCKS.map((value) => (
              <option key={value} value={value}>
                {BLOCK_LABELS[value]}
              </option>
            ))}
          </NativeSelect>
          <FieldError id="attribute-block-error" errors={[errors.block]} />
        </Field>
        <Field data-invalid={!!errors.valueType}>
          <FieldLabel htmlFor="attribute-valueType">Tipo de valor</FieldLabel>
          <NativeSelect
            className="h-9"
            disabled={typeLocked}
            {...control("valueType")}
            aria-describedby={
              errors.valueType
                ? "attribute-valueType-error"
                : typeLocked
                  ? "attribute-valueType-hint"
                  : undefined
            }
          >
            <option value="" disabled>
              Seleccione un tipo
            </option>
            {VALUE_TYPES.map((value) => (
              <option key={value} value={value}>
                {VALUE_TYPE_LABELS[value]}
              </option>
            ))}
          </NativeSelect>
          {typeLocked && (
            <FieldDescription id="attribute-valueType-hint">
              El tipo de un atributo con opciones no se puede cambiar.
            </FieldDescription>
          )}
          <FieldError id="attribute-valueType-error" errors={[errors.valueType]} />
        </Field>

        {valueType === "OPTION" && (
          <FieldSet data-invalid={!!optionsError}>
            <FieldLegend variant="label">Opciones</FieldLegend>
            <FieldDescription>
              Las opciones existentes no se eliminan; desactívelas si ya no
              se usan.
            </FieldDescription>
            <ol className="flex flex-col gap-2">
              {options.fields.map((field, index) => {
                const label = optionValues[index]?.value.trim() || `opción ${index + 1}`;
                const fieldError = errors.options?.[index]?.value;
                return (
                  <li key={field.key} className="flex flex-col gap-1">
                    <div className="flex items-center gap-1.5">
                      <Input
                        className="h-9 flex-1"
                        autoComplete="off"
                        aria-label={`Opción ${index + 1}`}
                        placeholder="Ej.: hidráulica"
                        aria-invalid={!!fieldError}
                        aria-describedby={
                          fieldError ? `attribute-option-${index}-error` : undefined
                        }
                        {...register(`options.${index}.value`)}
                      />
                      {field.optionId !== undefined && (
                        <label className="flex items-center gap-1.5 px-1 text-sm">
                          <input
                            type="checkbox"
                            className={CHECKBOX}
                            {...register(`options.${index}.isActive`)}
                          />
                          Activa
                        </label>
                      )}
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon-sm"
                        aria-label={`Subir ${label}`}
                        disabled={index === 0}
                        onClick={() => options.move(index, index - 1)}
                      >
                        <ArrowUpIcon aria-hidden="true" />
                      </Button>
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon-sm"
                        aria-label={`Bajar ${label}`}
                        disabled={index === options.fields.length - 1}
                        onClick={() => options.move(index, index + 1)}
                      >
                        <ArrowDownIcon aria-hidden="true" />
                      </Button>
                      {field.optionId === undefined && (
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon-sm"
                          aria-label={`Quitar ${label}`}
                          onClick={() => options.remove(index)}
                        >
                          <Trash2Icon aria-hidden="true" />
                        </Button>
                      )}
                    </div>
                    <FieldError
                      id={`attribute-option-${index}-error`}
                      errors={[fieldError]}
                    />
                  </li>
                );
              })}
            </ol>
            <Button
              type="button"
              variant="outline"
              className="w-fit"
              onClick={() => options.append({ value: "", isActive: true })}
            >
              <PlusIcon aria-hidden="true" />
              Agregar opción
            </Button>
            {optionsError && (
              <FieldError id="attribute-options-error">{optionsError}</FieldError>
            )}
          </FieldSet>
        )}

        <Field orientation="horizontal">
          <input
            id="attribute-filterable"
            type="checkbox"
            className={CHECKBOX}
            {...register("filterable")}
          />
          <FieldLabel htmlFor="attribute-filterable">
            Filtrable en la búsqueda de productos
          </FieldLabel>
        </Field>
        {/* New items are always active. */}
        {item && (
          <Field orientation="horizontal">
            <input
              id="attribute-isActive"
              type="checkbox"
              className={CHECKBOX}
              {...register("isActive")}
            />
            <FieldLabel htmlFor="attribute-isActive">Activo</FieldLabel>
          </Field>
        )}
      </FieldGroup>
    </FormDialog>
  );
}
