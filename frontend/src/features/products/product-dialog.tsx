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
  FieldDescription,
  FieldError,
  FieldGroup,
  FieldLabel,
} from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/ui/native-select";
import { useSessionExpired } from "@/hooks/use-session-expired";
import { api, ApiError, UNAVAILABLE_MESSAGE } from "@/lib/api/client";
import type { Product, UpdateProductInput } from "@/lib/api/types";
import { useCategoryOptions } from "./use-category-options";

export const productFields = {
  name: z
    .string()
    .trim()
    .min(1, "Ingrese el nombre.")
    .max(100, "El nombre no puede superar los 100 caracteres."),
  code: z
    .string()
    .trim()
    .min(1, "Ingrese el código.")
    .max(20, "El código no puede superar los 20 caracteres."),
  categoryId: z.string().regex(/^[0-9]+$/, "Seleccione una categoría."),
};

const schema = z.object({ ...productFields, isActive: z.boolean() });

type Values = z.infer<typeof schema>;
type Field = keyof Values;

interface ProductDialogProps {
  product: Product;
  open: boolean;
  onClose: () => void;
  onSaved: (product: Product) => void;
  onRestoreFocus: () => void;
}

/** Edits the product data; the sheet has its own editor. */
export function ProductDialog({
  product,
  open,
  onClose,
  onSaved,
  onRestoreFocus,
}: ProductDialogProps) {
  const handleSessionExpired = useSessionExpired();
  // The template comes from the sector, so the category stays in it.
  const options = useCategoryOptions(product.category.sector.id);
  const categories = options.categories && [
    ...options.categories,
    ...(options.categories.some(({ id }) => id === product.category.id)
      ? []
      : [{ ...product.category, isActive: true }]),
  ];
  const initial: Values = {
    name: product.name,
    code: product.code,
    categoryId: String(product.category.id),
    isActive: product.isActive,
  };
  const {
    register,
    handleSubmit,
    setError,
    formState: { errors, isSubmitting },
  } = useForm<Values>({ resolver: zodResolver(schema), defaultValues: initial });

  async function onSubmit(values: Values) {
    const changes: UpdateProductInput = {};
    if (values.name !== initial.name) changes.name = values.name;
    if (values.code !== initial.code) changes.code = values.code;
    if (values.categoryId !== initial.categoryId) {
      changes.categoryId = Number(values.categoryId);
    }
    if (values.isActive !== initial.isActive) changes.isActive = values.isActive;
    if (Object.keys(changes).length === 0) {
      toast.info("No hay cambios para guardar.");
      onClose();
      return;
    }
    let saved: Product;
    try {
      saved = await api.products.update(product.id, changes);
    } catch (error) {
      if (handleSessionExpired(error)) return;
      if (
        error instanceof ApiError &&
        (error.field === "name" ||
          error.field === "code" ||
          error.field === "categoryId")
      ) {
        setError(error.field, { message: error.message }, { shouldFocus: true });
      } else {
        setError("root", {
          message:
            error instanceof ApiError ? error.message : UNAVAILABLE_MESSAGE,
        });
      }
      return;
    }
    toast.success("Producto actualizado.");
    onSaved(saved);
  }

  function control(name: Field) {
    return {
      id: `product-${name}`,
      "aria-invalid": !!errors[name],
      "aria-describedby": errors[name] ? `product-${name}-error` : undefined,
      ...register(name),
    };
  }

  return (
    <FormDialog
      open={open}
      title="Editar producto"
      description={`Modifique los datos de ${product.name}.`}
      errorTitle="No se pudo guardar el producto"
      error={errors.root?.message}
      submitting={isSubmitting}
      onSubmit={handleSubmit(onSubmit)}
      onClose={onClose}
      onRestoreFocus={onRestoreFocus}
    >
      <FieldGroup>
        <Field data-invalid={!!errors.name}>
          <FieldLabel htmlFor="product-name">Nombre</FieldLabel>
          <Input placeholder="Ej.: SUPERFLOW 80 FM" {...control("name")} />
          <FieldError id="product-name-error" errors={[errors.name]} />
        </Field>
        <Field data-invalid={!!errors.code}>
          <FieldLabel htmlFor="product-code">Código de fórmula</FieldLabel>
          <Input placeholder="Ej.: M584" {...control("code")} />
          <FieldError id="product-code-error" errors={[errors.code]} />
        </Field>
        <Field data-invalid={!!errors.categoryId}>
          <FieldLabel htmlFor="product-categoryId">Categoría</FieldLabel>
          {categories ? (
            <NativeSelect {...control("categoryId")}>
              {categories.map((category) => (
                <option key={category.id} value={category.id}>
                  {category.isActive
                    ? category.name
                    : `${category.name} (inactiva)`}
                </option>
              ))}
            </NativeSelect>
          ) : (
            // Rendering the select before its options would show the wrong one.
            <NativeSelect id="product-categoryId" disabled>
              <option>
                {options.error
                  ? "Categorías no disponibles"
                  : "Cargando categorías…"}
              </option>
            </NativeSelect>
          )}
          <FieldDescription>
            Solo categorías de {product.category.sector.name}, porque la ficha
            sigue la plantilla del sector.
          </FieldDescription>
          <FieldError id="product-categoryId-error" errors={[errors.categoryId]} />
          {options.error && (
            <Alert variant="destructive">
              <AlertTitle>No se pudieron cargar las categorías</AlertTitle>
              <AlertDescription>{options.error}</AlertDescription>
              <Button
                type="button"
                variant="outline"
                className="mt-2 w-fit text-foreground"
                onClick={options.retry}
              >
                Reintentar
              </Button>
            </Alert>
          )}
        </Field>
        <Field orientation="horizontal">
          <input
            type="checkbox"
            className="size-4 shrink-0 accent-primary"
            {...control("isActive")}
          />
          <FieldLabel htmlFor="product-isActive">Activo</FieldLabel>
        </Field>
      </FieldGroup>
    </FormDialog>
  );
}
