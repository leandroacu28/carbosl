"use client";

import { ArrowLeftIcon, PlusIcon, Trash2Icon } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";

import { ListSkeleton } from "@/components/list/list-parts";
import { PageEyebrow } from "@/components/page-eyebrow";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import {
  Field,
  FieldDescription,
  FieldError,
  FieldLabel,
} from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/ui/native-select";
import { Spinner } from "@/components/ui/spinner";
import { BLOCK_LABELS, BLOCKS } from "@/features/catalog/attribute-labels";
import { useSectorOptions } from "@/features/catalog/use-sector-options";
import { useResource } from "@/hooks/use-resource";
import { useSessionExpired } from "@/hooks/use-session-expired";
import { api, ApiError, UNAVAILABLE_MESSAGE } from "@/lib/api/client";
import type {
  AttributeOption,
  ProductDetail,
  Revision,
  SheetValue,
  SheetValueInput,
  TemplateRow,
} from "@/lib/api/types";
import {
  attributeLabel,
  GRAIN_SIZE_HINT,
  isGrainSize,
  isLongText,
  today,
} from "./sheet-format";
import { productFields } from "./product-dialog";
import { detailError, RevisionDetailField } from "./revision-detail-field";
import { MAX_REVISION_NUMBER, type RevisionDraft } from "./revision-draft";
import { isNotFound, ProductNotFound } from "./sheet-view";
import { useCategoryOptions } from "./use-category-options";

/** The API caps a page at 100; sheets use a handful of option lists. */
const MAX_OPTION_ATTRIBUTES = 100;
const NUMBER_PLACEHOLDER = "Ej.: > 99, < 0.5, 5.0 - 6.5, --";
const INACTIVE_OPTION_ERROR =
  "La opción seleccionada está inactiva; elija otra o deje el campo sin valor.";
/** Bounds the API accepts. */
const MIN_TEMPERATURE = -273;
const MAX_TEMPERATURE = 5000;
const TEXTAREA =
  "min-h-20 w-full rounded-lg border border-input bg-transparent px-2.5 py-1.5 text-base outline-none placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 aria-invalid:border-destructive aria-invalid:ring-3 aria-invalid:ring-destructive/20 md:text-sm dark:bg-input/30";

interface PointState {
  /** Keeps React keys stable while rows are added and removed. */
  key: number;
  temperature: string;
  text: string;
}

interface ValueState {
  text: string;
  optionId: string;
  condition: string;
  points: PointState[];
}

const EMPTY: ValueState = { text: "", optionId: "", condition: "", points: [] };

let nextPointKey = 1;
function newPoint(temperature = "", text = ""): PointState {
  return { key: nextPointKey++, temperature, text };
}

function toState(value: SheetValue): ValueState {
  return {
    text: value.text ?? "",
    optionId: value.option ? String(value.option.id) : "",
    condition: value.condition ?? "",
    points: value.points.map((point) =>
      newPoint(
        point.temperature === null ? "" : String(point.temperature),
        point.text,
      ),
    ),
  };
}

type Errors = Record<string, string>;
const valueKey = (attributeId: number) => `values.${attributeId}`;

/**
 * Builds the request values from the form, in template order. Returns the
 * errors found instead when some value is incomplete.
 */
export function buildValues(
  rows: TemplateRow[],
  state: Record<number, ValueState>,
): { values: SheetValueInput[] } | { errors: Errors } {
  const values: SheetValueInput[] = [];
  const errors: Errors = {};
  for (const { attribute, required } of rows) {
    const value = state[attribute.id] ?? EMPTY;
    const key = valueKey(attribute.id);
    const condition = value.condition.trim();
    let input: SheetValueInput | null = null;
    switch (attribute.valueType) {
      case "TEXT":
        if (value.text.trim()) input = { attributeId: attribute.id, text: value.text.trim() };
        break;
      case "OPTION":
        if (value.optionId) {
          input = { attributeId: attribute.id, optionId: Number(value.optionId) };
        }
        break;
      case "NUMBER":
        if (value.text.trim()) {
          input = { attributeId: attribute.id, text: value.text.trim() };
        }
        break;
      case "SERIES": {
        const points = value.points.filter(
          (point) => point.temperature.trim() || point.text.trim(),
        );
        if (points.some((point) => !point.text.trim())) {
          errors[key] = "Ingrese el valor de cada temperatura.";
          continue;
        }
        if (
          points.some(
            (point) =>
              point.temperature.trim() &&
              !/^-?[0-9]+$/.test(point.temperature.trim()),
          )
        ) {
          errors[key] = "La temperatura debe ser un número entero de °C.";
          continue;
        }
        const temperatures = points.map((point) => point.temperature.trim());
        if (
          temperatures.some(
            (temperature) =>
              temperature &&
              (Number(temperature) < MIN_TEMPERATURE ||
                Number(temperature) > MAX_TEMPERATURE),
          )
        ) {
          errors[key] =
            `La temperatura debe estar entre ${MIN_TEMPERATURE} y ${MAX_TEMPERATURE} °C.`;
          continue;
        }
        // A value without temperature also counts once.
        if (
          new Set(temperatures.map((temperature) => (temperature ? Number(temperature) : null)))
            .size < temperatures.length
        ) {
          errors[key] = "Cada temperatura de ensayo puede aparecer una sola vez.";
          continue;
        }
        if (points.length > 0) {
          input = {
            attributeId: attribute.id,
            points: points.map((point) => ({
              temperature: point.temperature.trim()
                ? Number(point.temperature.trim())
                : null,
              text: point.text.trim(),
            })),
          };
        }
        break;
      }
    }
    if (input === null) {
      if (condition) {
        errors[key] = "Ingrese el valor al que corresponde la condición.";
      } else if (required) {
        errors[key] = "Este valor es obligatorio.";
      }
      continue;
    }
    if (condition && (attribute.valueType === "NUMBER" || attribute.valueType === "SERIES")) {
      input.condition = condition;
    }
    values.push(input);
  }
  return Object.keys(errors).length > 0 ? { errors } : { values };
}

/** Field names of the API, without the "revision." prefix of creation. */
function errorField(error: ApiError): string {
  return (error.field ?? "").replace(/^revision\./, "");
}

type SheetEditorProps =
  | { mode: "create" }
  | {
      mode: "edit";
      productId: number;
      /**
       * Edits a new revision that starts as a copy of the current one (or of
       * `draft.base`) and is created only on save; without it, the current
       * revision is edited.
       */
      draft?: RevisionDraft;
    };

export function SheetEditor(props: SheetEditorProps) {
  const router = useRouter();
  const productId = props.mode === "edit" ? props.productId : null;
  const draft = props.mode === "edit" ? props.draft : undefined;
  const baseNumber = draft?.base;
  const loadProduct = useCallback(
    (signal: AbortSignal) => api.products.get(productId as number, signal),
    [productId],
  );
  const product = useResource(productId === null ? null : loadProduct);
  const loadBase = useCallback(
    (signal: AbortSignal) =>
      api.products.revision(productId as number, baseNumber as number, signal),
    [productId, baseNumber],
  );
  const base = useResource(
    productId === null || baseNumber === undefined ? null : loadBase,
  );
  // A draft copying a revision the product does not have is a malformed
  // link, like the ones the page itself sends back to the product.
  const unknownBase = isNotFound(base.error) && !isNotFound(product.error);
  useEffect(() => {
    if (unknownBase) router.replace(`/catalogo/productos/${productId}`);
  }, [unknownBase, productId, router]);

  if (productId === null) {
    return <EditorForm product={null} />;
  }
  if (isNotFound(product.error)) {
    return <ProductNotFound />;
  }
  if (unknownBase) {
    return <ListSkeleton label="Cargando ficha técnica…" />;
  }
  if (product.error) {
    return (
      <LoadError
        title="No se pudo cargar el producto"
        error={product.error}
        retry={product.reload}
      />
    );
  }
  if (base.error) {
    return (
      <LoadError
        title="No se pudo cargar la revisión"
        error={base.error}
        retry={base.reload}
      />
    );
  }
  if (!product.value || (baseNumber !== undefined && !base.value)) {
    return <ListSkeleton label="Cargando ficha técnica…" />;
  }
  if (!product.value.revision) {
    return <p className="text-muted-foreground">El producto no tiene ficha técnica.</p>;
  }
  return (
    <EditorForm
      key={`${product.value.revision.id}-${base.value?.id ?? ""}`}
      product={product.value}
      draft={draft ?? null}
      source={base.value}
      onReload={() => {
        product.reload();
        if (baseNumber !== undefined) base.reload();
      }}
    />
  );
}

function LoadError({
  title,
  error,
  retry,
}: {
  title: string;
  error: Error;
  retry: () => void;
}) {
  return (
    <Alert variant="destructive">
      <AlertTitle>{title}</AlertTitle>
      <AlertDescription>
        {error instanceof ApiError ? error.message : UNAVAILABLE_MESSAGE}
      </AlertDescription>
      <Button
        type="button"
        variant="outline"
        className="mt-2 w-fit text-foreground"
        onClick={retry}
      >
        Reintentar
      </Button>
    </Alert>
  );
}

/** Product fields on creation, then the values of the sector template. */
function EditorForm({
  product,
  draft = null,
  source = null,
  onReload,
}: {
  product: ProductDetail | null;
  /** A new revision copied from the current one, not created yet. */
  draft?: RevisionDraft | null;
  /** The revision a draft copies its values from, if not the current one. */
  source?: Revision | null;
  /** Loads the product again; a newer revision remounts the form. */
  onReload?: () => void;
}) {
  const router = useRouter();
  const handleSessionExpired = useSessionExpired();
  /** The revision being edited, or the current one a draft follows. */
  const revision = product?.revision ?? null;
  /** The revision whose values fill the form. */
  const copied = source ?? revision;
  /** Number of the revision the values are saved to. */
  const targetNumber = draft ? draft.number : revision?.number;

  const [name, setName] = useState("");
  const [code, setCode] = useState("");
  const [sectorId, setSectorId] = useState<number | undefined>(
    product?.category.sector.id,
  );
  const [categoryId, setCategoryId] = useState("");
  const [number, setNumber] = useState(
    draft ? String(draft.number) : revision ? String(revision.number) : "1",
  );
  const [date, setDate] = useState(draft?.date ?? revision?.date ?? today());
  const [detail, setDetail] = useState(draft?.detail ?? revision?.detail ?? "");
  const [state, setState] = useState<Record<number, ValueState>>(() =>
    Object.fromEntries(
      (copied?.values ?? []).map((value) => [value.attribute.id, toState(value)]),
    ),
  );
  const [errors, setErrors] = useState<Errors>({});
  const [formError, setFormError] = useState<string | null>(null);
  /** The data changed on the server; the form must be reloaded. */
  const [stale, setStale] = useState(false);
  const [confirmingOutside, setConfirmingOutside] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  const sectorOptions = useSectorOptions();
  const categoryOptions = useCategoryOptions(sectorId);
  const loadTemplate = useCallback(
    (signal: AbortSignal) => api.templates.get(sectorId as number, signal),
    [sectorId],
  );
  const template = useResource(sectorId === undefined ? null : loadTemplate);
  const loadOptions = useCallback(
    (signal: AbortSignal) =>
      api.attributes
        .list(
          {
            page: 1,
            pageSize: MAX_OPTION_ATTRIBUTES,
            search: "",
            valueType: "OPTION",
          },
          signal,
        )
        .then(
          (page) =>
            new Map(page.items.map((attribute) => [attribute.id, attribute.options])),
        ),
    [],
  );
  const options = useResource(loadOptions);

  // The template of a previous sector is not this one's.
  const rows =
    template.value && template.value.sector.id === sectorId
      ? template.value.items
      : null;
  const outside =
    copied && rows
      ? copied.values.filter(
          (value) => !rows.some((row) => row.attribute.id === value.attribute.id),
        )
      : [];

  /** The option the copied revision has for the attribute, if any. */
  function copiedOption(attributeId: number) {
    return (
      copied?.values.find((value) => value.attribute.id === attributeId)?.option ??
      null
    );
  }

  /**
   * Values whose option was deactivated since it was chosen; the API rejects
   * them, so all of them are marked before sending instead of one per try.
   */
  function inactiveOptionErrors(): Errors {
    const found: Errors = {};
    for (const { attribute } of rows ?? []) {
      if (attribute.valueType !== "OPTION") continue;
      const optionId = state[attribute.id]?.optionId;
      const option = options.value
        ?.get(attribute.id)
        ?.find((item) => String(item.id) === optionId);
      if (option && !option.isActive) {
        found[valueKey(attribute.id)] = INACTIVE_OPTION_ERROR;
      }
    }
    return found;
  }

  function update(attributeId: number, changes: Partial<ValueState>) {
    setState((current) => ({
      ...current,
      [attributeId]: { ...(current[attributeId] ?? EMPTY), ...changes },
    }));
  }

  function focusFirstError(found: Errors) {
    const first = Object.keys(found)[0];
    if (!first) return;
    // Runs after the errors render, so the field is already marked.
    setTimeout(() =>
      document
        .getElementById(fieldId(first))
        ?.focus(),
    );
  }

  /** Fields shown in the form, so an API error can point at them. */
  function renderedFields(): Set<string> {
    const fields = new Set(["date", "detail"]);
    if (!product) {
      for (const field of ["name", "code", "categoryId", "number"]) {
        fields.add(field);
      }
    }
    if (draft) fields.add("number");
    for (const row of rows ?? []) fields.add(valueKey(row.attribute.id));
    return fields;
  }

  function validateProduct(): Errors {
    const found: Errors = {};
    if (draft && revision) {
      if (
        !/^[0-9]+$/.test(number) ||
        Number(number) <= revision.number ||
        Number(number) > MAX_REVISION_NUMBER
      ) {
        found.number = `El número debe ser mayor que ${revision.number} y no superar ${MAX_REVISION_NUMBER}.`;
      }
      return found;
    }
    if (product) return found;
    const checks = [
      ["name", productFields.name.safeParse(name)],
      ["code", productFields.code.safeParse(code)],
      ["categoryId", productFields.categoryId.safeParse(categoryId)],
    ] as const;
    for (const [field, result] of checks) {
      if (!result.success) found[field] = result.error.issues[0]?.message ?? "";
    }
    if (!/^[0-9]+$/.test(number) || Number(number) > MAX_REVISION_NUMBER) {
      found.number = `Ingrese un número de revisión entre 0 y ${MAX_REVISION_NUMBER}.`;
    }
    return found;
  }

  function reloadAll() {
    setStale(false);
    setFormError(null);
    setErrors({});
    template.reload();
    options.reload();
    onReload?.();
  }

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    await save(false);
  }

  /** `confirmed` once the user accepted dropping the values outside the template. */
  async function save(confirmed: boolean) {
    if (!rows) return;
    const found = validateProduct();
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) found.date = "Ingrese la fecha.";
    const invalidDetail = detailError(detail, draft !== null);
    if (invalidDetail) found.detail = invalidDetail;
    Object.assign(found, inactiveOptionErrors());
    const built = buildValues(rows, state);
    const all = "errors" in built ? { ...found, ...built.errors } : found;
    setErrors(all);
    setFormError(null);
    setStale(false);
    if ("errors" in built || Object.keys(all).length > 0) {
      setFormError("Revise los valores marcados.");
      focusFirstError(all);
      return;
    }
    if (outside.length > 0 && !confirmed) {
      setConfirmingOutside(true);
      return;
    }
    setConfirmingOutside(false);

    setSubmitting(true);
    let savedId: number;
    try {
      if (product && draft) {
        await api.products.newRevision(product.id, {
          number: Number(number),
          date,
          detail: detail.trim(),
          values: built.values,
        });
        savedId = product.id;
      } else if (product && revision) {
        await api.products.saveRevision(product.id, revision.number, {
          date,
          values: built.values,
          detail: detail.trim() || null,
        });
        savedId = product.id;
      } else {
        const created = await api.products.create({
          name: name.trim(),
          code: code.trim(),
          categoryId: Number(categoryId),
          isActive: true,
          revision: {
            number: Number(number),
            date,
            values: built.values,
            ...(detail.trim() ? { detail: detail.trim() } : {}),
          },
        });
        savedId = created.id;
      }
    } catch (error) {
      setSubmitting(false);
      if (handleSessionExpired(error)) return;
      if (!(error instanceof ApiError)) {
        setFormError(UNAVAILABLE_MESSAGE);
        return;
      }
      const field = errorField(error);
      if (renderedFields().has(field)) {
        const next = { [field]: error.message };
        setErrors(next);
        setFormError("Revise los valores marcados.");
        focusFirstError(next);
        return;
      }
      setFormError([error.message, ...error.details].join(" "));
      // A newer revision or a changed template: the form no longer matches.
      setStale(error.status === 409 || field.startsWith("values."));
      return;
    }
    if (draft) {
      toast.success(`Revisión ${number} creada.`);
      // Replaced, so going back does not reopen a draft that was already saved.
      router.replace(`/catalogo/productos/${savedId}`);
      return;
    }
    toast.success(product ? "Ficha técnica guardada." : "Producto creado.");
    router.push(`/catalogo/productos/${savedId}`);
  }

  const backHref = product ? `/catalogo/productos/${product.id}` : "/catalogo/productos";

  return (
    <>
      <Button asChild variant="ghost" className="-ml-2 w-fit">
        <Link href={backHref}>
          <ArrowLeftIcon aria-hidden="true" />
          {product ? product.name : "Productos"}
        </Link>
      </Button>
      <PageEyebrow
        section="/catalogo/productos"
        details={product ? ["Ficha"] : []}
        className="mt-3"
      />
      <h1 className="text-2xl font-semibold tracking-tight">
        {draft
          ? `Nueva revisión · Rev.${draft.number} (sin guardar)`
          : product
            ? `Editar ficha · Rev.${revision?.number}`
            : "Nuevo producto"}
      </h1>
      {product && (
        <p className="text-sm text-muted-foreground">
          {product.name} · Fórmula {product.code} · {product.category.name} ›{" "}
          {product.category.sector.name}
        </p>
      )}
      {draft && revision && copied && (
        <Alert className="mt-4">
          <AlertTitle>
            Copia de la Rev.{copied.number}, todavía sin guardar
          </AlertTitle>
          <AlertDescription>
            La revisión nueva se crea solo al guardar; entonces la Rev.
            {revision.number} queda como histórica
            {copied.number !== revision.number &&
              ` y la Rev.${copied.number} no cambia`}
            . Si cancela o cierra la página, no se crea nada.
          </AlertDescription>
        </Alert>
      )}

      <form noValidate onSubmit={submit} className="mt-4 flex flex-col gap-6">
        <section className="grid gap-4 rounded-xl border bg-card p-4 sm:grid-cols-2">
          {draft && (
            <TextField id="number" label="Número de revisión" required value={number} onChange={setNumber} placeholder={`Mayor que ${revision?.number}`} errors={errors} inputMode="numeric" />
          )}
          {!product && (
            <>
              <TextField id="name" label="Nombre" required value={name} onChange={setName} placeholder="Ej.: SUPERFLOW 80 FM" errors={errors} />
              <TextField id="code" label="Código de fórmula" required value={code} onChange={setCode} placeholder="Ej.: M584" errors={errors} />
              <Field>
                <FieldLabel htmlFor="field-sectorId">Sector *</FieldLabel>
                <NativeSelect
                  id="field-sectorId"
                  aria-required
                  disabled={sectorOptions.sectors === null}
                  value={sectorId ?? ""}
                  onChange={(event) => {
                    setSectorId(event.target.value ? Number(event.target.value) : undefined);
                    setCategoryId("");
                  }}
                >
                  <option value="">
                    {sectorOptions.sectors !== null
                      ? "Seleccione un sector"
                      : sectorOptions.error
                        ? "Sectores no disponibles"
                        : "Cargando sectores…"}
                  </option>
                  {sectorOptions.sectors?.map((sector) => (
                    <option key={sector.id} value={sector.id}>
                      {sector.name}
                    </option>
                  ))}
                </NativeSelect>
                <FieldDescription>
                  La ficha sigue la plantilla del sector.
                </FieldDescription>
              </Field>
              <Field data-invalid={!!errors.categoryId}>
                <FieldLabel htmlFor="field-categoryId">Categoría *</FieldLabel>
                <NativeSelect
                  id="field-categoryId"
                  disabled={sectorId === undefined || categoryOptions.categories === null}
                  value={categoryId}
                  aria-required
                  aria-invalid={!!errors.categoryId}
                  onChange={(event) => setCategoryId(event.target.value)}
                >
                  <option value="">
                    {sectorId === undefined
                      ? "Primero elija un sector"
                      : categoryOptions.categories !== null
                        ? "Seleccione una categoría"
                        : categoryOptions.error
                          ? "Categorías no disponibles"
                          : "Cargando categorías…"}
                  </option>
                  {categoryOptions.categories
                    ?.filter((category) => category.isActive)
                    .map((category) => (
                      <option key={category.id} value={category.id}>
                        {category.name}
                      </option>
                    ))}
                </NativeSelect>
                {errors.categoryId && <FieldError>{errors.categoryId}</FieldError>}
              </Field>
              <TextField id="number" label="Número de revisión" required value={number} onChange={setNumber} placeholder="Ej.: 1" errors={errors} inputMode="numeric" />
            </>
          )}
          <Field data-invalid={!!errors.date}>
            <FieldLabel htmlFor="field-date">Fecha de la revisión *</FieldLabel>
            <Input
              id="field-date"
              type="date"
              value={date}
              aria-required
              aria-invalid={!!errors.date}
              onChange={(event) => setDate(event.target.value)}
            />
            {errors.date && <FieldError>{errors.date}</FieldError>}
          </Field>
          <RevisionDetailField
            id={fieldId("detail")}
            className="sm:col-span-2"
            required={draft !== null}
            description={
              draft
                ? "Motivo de la nueva revisión."
                : product
                  ? "Motivo de la revisión. Si ya tiene detalle, solo puede borrarse en la primera revisión."
                  : "Comentario sobre la primera revisión (opcional)."
            }
            value={detail}
            onChange={setDetail}
            error={errors.detail}
          />
          {(sectorOptions.error || categoryOptions.error) && !product && (
            <Alert variant="destructive" className="sm:col-span-2">
              <AlertTitle>No se pudieron cargar las opciones</AlertTitle>
              <AlertDescription>
                {sectorOptions.error ?? categoryOptions.error}
              </AlertDescription>
              <Button
                type="button"
                variant="outline"
                className="mt-2 w-fit text-foreground"
                onClick={() => {
                  if (sectorOptions.error) sectorOptions.retry();
                  if (categoryOptions.error) categoryOptions.retry();
                }}
              >
                Reintentar
              </Button>
            </Alert>
          )}
        </section>

        {sectorId === undefined ? (
          <p className="text-muted-foreground">
            Elija el sector para cargar los valores de la ficha técnica.
          </p>
        ) : template.error ? (
          <LoadError title="No se pudo cargar la plantilla del sector" error={template.error} retry={template.reload} />
        ) : options.error ? (
          <LoadError title="No se pudieron cargar las opciones de los atributos" error={options.error} retry={options.reload} />
        ) : !rows || !options.value ? (
          <ListSkeleton label="Cargando plantilla…" />
        ) : rows.length === 0 ? (
          <Alert>
            <AlertTitle>El sector no tiene plantilla</AlertTitle>
            <AlertDescription>
              Arme la plantilla del sector antes de cargar fichas técnicas.
            </AlertDescription>
            <Button asChild variant="outline" className="mt-2 w-fit text-foreground">
              <Link href={`/catalogo/sectores/${sectorId}/plantilla`}>
                Armar plantilla
              </Link>
            </Button>
          </Alert>
        ) : (
          BLOCKS.map((block) => {
            const blockRows = rows.filter((row) => row.attribute.block === block);
            if (blockRows.length === 0) return null;
            return (
              <fieldset key={block} className="flex flex-col gap-4 rounded-xl border bg-card p-4">
                <legend className="px-1 text-sm font-semibold">{BLOCK_LABELS[block]}</legend>
                <div className="grid gap-4 sm:grid-cols-2">
                  {blockRows.map((row) => (
                    <ValueField
                      key={row.attribute.id}
                      row={row}
                      value={state[row.attribute.id] ?? EMPTY}
                      options={options.value?.get(row.attribute.id) ?? []}
                      currentOption={copiedOption(row.attribute.id)}
                      error={errors[valueKey(row.attribute.id)]}
                      onChange={(changes) => update(row.attribute.id, changes)}
                    />
                  ))}
                </div>
              </fieldset>
            );
          })
        )}

        {outside.length > 0 && (
          <Alert variant={confirmingOutside ? "destructive" : "default"}>
            <AlertTitle>Valores fuera de la plantilla</AlertTitle>
            <AlertDescription>
              {outside.map((value) => value.attribute.name).join(", ")}: estos
              valores no forman parte de la plantilla actual y{" "}
              {draft ? "no se copiarán a la" : "se quitarán de la"} Rev.
              {targetNumber} al guardar.
            </AlertDescription>
            {confirmingOutside && (
              <div className="mt-2 flex flex-wrap gap-2">
                <Button
                  type="button"
                  variant="destructive"
                  disabled={submitting}
                  onClick={() => void save(true)}
                >
                  Quitar y guardar
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  className="text-foreground"
                  disabled={submitting}
                  onClick={() => setConfirmingOutside(false)}
                >
                  Cancelar
                </Button>
              </div>
            )}
          </Alert>
        )}

        {formError && (
          <Alert variant="destructive">
            <AlertTitle>No se pudo guardar</AlertTitle>
            <AlertDescription>{formError}</AlertDescription>
            {stale && (
              <Button
                type="button"
                variant="outline"
                className="mt-2 w-fit text-foreground"
                onClick={reloadAll}
              >
                Recargar
              </Button>
            )}
          </Alert>
        )}
        <div className="flex justify-end gap-2">
          <Button asChild variant="outline" size="lg">
            <Link href={backHref}>Cancelar</Link>
          </Button>
          <Button type="submit" size="lg" disabled={submitting || !rows}>
            {submitting && <Spinner aria-hidden="true" role="presentation" />}
            {submitting ? "Guardando…" : "Guardar"}
          </Button>
        </div>
      </form>
    </>
  );
}

function fieldId(key: string): string {
  return `field-${key.replace(".", "-")}`;
}

interface TextFieldProps {
  id: string;
  label: string;
  required?: boolean;
  value: string;
  onChange: (value: string) => void;
  placeholder: string;
  errors: Errors;
  inputMode?: "numeric";
}

function TextField({ id, label, required, value, onChange, placeholder, errors, inputMode }: TextFieldProps) {
  const error = errors[id];
  return (
    <Field data-invalid={!!error}>
      <FieldLabel htmlFor={fieldId(id)}>
        {label}
        {required && " *"}
      </FieldLabel>
      <Input
        id={fieldId(id)}
        value={value}
        placeholder={placeholder}
        inputMode={inputMode}
        aria-required={required || undefined}
        aria-invalid={!!error}
        aria-describedby={error ? `${fieldId(id)}-error` : undefined}
        onChange={(event) => onChange(event.target.value)}
      />
      {error && <FieldError id={`${fieldId(id)}-error`}>{error}</FieldError>}
    </Field>
  );
}

interface ValueFieldProps {
  row: TemplateRow;
  value: ValueState;
  options: AttributeOption[];
  /** Kept as an option even if it was deactivated. */
  currentOption: { id: number; value: string } | null;
  error: string | undefined;
  onChange: (changes: Partial<ValueState>) => void;
}

function ValueField({ row, value, options, currentOption, error, onChange }: ValueFieldProps) {
  const { attribute, required } = row;
  const id = fieldId(valueKey(attribute.id));
  const errorId = `${id}-error`;
  const label = `${attributeLabel(attribute.name, attribute.block)}${
    attribute.unit ? ` (${attribute.unit})` : ""
  }${required ? " *" : ""}`;
  const describedBy =
    [error ? errorId : null, !error && inactiveSelected(value, options, currentOption) ? `${id}-inactive` : null]
      .filter(Boolean)
      .join(" ") || undefined;
  const control = {
    "aria-invalid": !!error,
    "aria-describedby": describedBy,
    "aria-required": required || undefined,
  };
  const wide =
    attribute.valueType === "SERIES" ||
    (attribute.valueType === "TEXT" && isLongText(attribute.name));

  if (attribute.valueType === "SERIES") {
    const labelId = `${id}-label`;
    return (
      <Field
        role="group"
        aria-labelledby={labelId}
        aria-describedby={error ? errorId : undefined}
        data-invalid={!!error}
        className="sm:col-span-2"
      >
        <div id={labelId} className="text-sm leading-snug font-medium">
          {label}
        </div>
        <SeriesEditor
          id={id}
          name={attribute.name}
          value={value}
          onChange={onChange}
          invalid={!!error}
        />
        {error && <FieldError id={errorId}>{error}</FieldError>}
      </Field>
    );
  }

  return (
    <Field data-invalid={!!error} className={wide ? "sm:col-span-2" : undefined}>
      <FieldLabel htmlFor={id}>{label}</FieldLabel>
      {attribute.valueType === "TEXT" &&
        (isLongText(attribute.name) ? (
          <textarea
            id={id}
            className={TEXTAREA}
            value={value.text}
            onChange={(event) => onChange({ text: event.target.value })}
            {...control}
          />
        ) : (
          <Input
            id={id}
            value={value.text}
            onChange={(event) => onChange({ text: event.target.value })}
            {...control}
          />
        ))}
      {attribute.valueType === "OPTION" && (
        <NativeSelect
          id={id}
          value={value.optionId}
          onChange={(event) => onChange({ optionId: event.target.value })}
          {...control}
        >
          <option value="">Sin valor</option>
          {options
            .filter((option) => option.isActive || option.id === currentOption?.id)
            .map((option) => (
              <option key={option.id} value={option.id}>
                {option.isActive ? option.value : `${option.value} (inactiva)`}
              </option>
            ))}
          {currentOption && !options.some((option) => option.id === currentOption.id) && (
            <option value={currentOption.id}>{`${currentOption.value} (inactiva)`}</option>
          )}
        </NativeSelect>
      )}
      {attribute.valueType === "NUMBER" && (
        <div className="flex flex-col gap-2 sm:flex-row">
          <Input
            id={id}
            value={value.text}
            placeholder={isGrainSize(attribute.name) ? "Ej.: 0 - 6" : NUMBER_PLACEHOLDER}
            onChange={(event) => onChange({ text: event.target.value })}
            {...control}
          />
          <Input
            aria-label={`Condición de ensayo de ${attribute.name}`}
            value={value.condition}
            placeholder="Condición (opcional), ej.: 5 hs, 1665 °C"
            onChange={(event) => onChange({ condition: event.target.value })}
          />
        </div>
      )}
      {attribute.valueType === "OPTION" &&
        !error &&
        inactiveSelected(value, options, currentOption) && (
          <FieldDescription id={`${id}-inactive`}>
            La opción seleccionada está inactiva; elija otra.
          </FieldDescription>
        )}
      {isGrainSize(attribute.name) && <FieldDescription>{GRAIN_SIZE_HINT}</FieldDescription>}
      {error && <FieldError id={errorId}>{error}</FieldError>}
    </Field>
  );
}

/** Whether the chosen option was deactivated; the API rejects it on save. */
function inactiveSelected(
  value: ValueState,
  options: AttributeOption[],
  currentOption: { id: number; value: string } | null,
): boolean {
  if (!value.optionId) return false;
  const id = Number(value.optionId);
  const option = options.find((item) => item.id === id);
  return option ? !option.isActive : currentOption?.id === id;
}

function SeriesEditor({
  id,
  name,
  value,
  onChange,
  invalid,
}: {
  id: string;
  name: string;
  value: ValueState;
  onChange: (changes: Partial<ValueState>) => void;
  /** Marks the first input; the group carries the error message. */
  invalid: boolean;
}) {
  function setPoint(key: number, changes: Partial<PointState>) {
    onChange({
      points: value.points.map((point) => (point.key === key ? { ...point, ...changes } : point)),
    });
  }

  return (
    <div className="flex flex-col gap-2">
      {value.points.map((point, index) => (
        <div key={point.key} className="flex flex-wrap items-center gap-2">
          <Input
            id={index === 0 ? id : undefined}
            className="w-32"
            inputMode="numeric"
            aria-label={`Temperatura ${index + 1} de ${name} (°C)`}
            placeholder="°C (opcional)"
            value={point.temperature}
            onChange={(event) => setPoint(point.key, { temperature: event.target.value })}
            aria-invalid={index === 0 && invalid ? true : undefined}
          />
          <Input
            className="w-40"
            aria-label={`Valor ${index + 1} de ${name}`}
            placeholder="Ej.: > 70"
            value={point.text}
            onChange={(event) => setPoint(point.key, { text: event.target.value })}
          />
          <Button
            type="button"
            variant="ghost"
            size="icon-sm"
            aria-label={`Quitar valor ${index + 1} de ${name}`}
            onClick={() => onChange({ points: value.points.filter((item) => item.key !== point.key) })}
          >
            <Trash2Icon aria-hidden="true" />
          </Button>
        </div>
      ))}
      <div className="flex flex-wrap gap-2">
        <Button
          type="button"
          variant="outline"
          size="sm"
          id={value.points.length === 0 ? id : undefined}
          onClick={() => onChange({ points: [...value.points, newPoint()] })}
        >
          <PlusIcon aria-hidden="true" />
          Agregar temperatura
        </Button>
        <Input
          className="w-72"
          aria-label={`Condición de ensayo de ${name}`}
          placeholder="Condición (opcional)"
          value={value.condition}
          onChange={(event) => onChange({ condition: event.target.value })}
        />
      </div>
    </div>
  );
}
