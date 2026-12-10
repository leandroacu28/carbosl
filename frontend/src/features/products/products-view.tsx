"use client";

import { FileTextIcon, RotateCwIcon } from "lucide-react";
import { useRouter } from "next/navigation";
import { useRef } from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { NativeSelect } from "@/components/ui/native-select";
import { AuditInfoDialog } from "@/features/catalog/audit-info-dialog";
import { CatalogListShell } from "@/features/catalog/catalog-list-shell";
import { CatalogTable } from "@/features/catalog/catalog-table";
import { StatusFilter } from "@/features/catalog/status-filter";
import { useEditor } from "@/features/catalog/use-editor";
import { useSectorOptions } from "@/features/catalog/use-sector-options";
import {
  LOOKUPS,
  PRODUCT_FILTER_SECTIONS,
} from "@/features/permission-profiles/sections";
import { usePagedList } from "@/hooks/use-paged-list";
import { useSessionExpired } from "@/hooks/use-session-expired";
import { type Access, can, canReadAll } from "@/lib/access";
import { api, ApiError, UNAVAILABLE_MESSAGE } from "@/lib/api/client";
import type { ListProductsParams, Product } from "@/lib/api/types";
import { ProductDialog } from "./product-dialog";
import { formatDate } from "./sheet-format";
import { TagFilter } from "./tag-filter";
import { useCategoryOptions } from "./use-category-options";

// Active products by default: inactive ones are rarely what the user is after.
const INITIAL: ListProductsParams = {
  page: 1,
  pageSize: 20,
  search: "",
  isActive: true,
};
const COLUMNS = [
  { header: "Nombre", value: (product: Product) => product.name },
  { header: "Código", value: (product: Product) => product.code },
  { header: "Categoría", value: (product: Product) => product.category.name },
  {
    header: "Sector",
    value: (product: Product) => product.category.sector.name,
  },
  {
    header: "Revisión vigente",
    value: (product: Product) =>
      product.currentRevision &&
      `Rev.${product.currentRevision.number} · ${formatDate(product.currentRevision.date)}`,
  },
];

// Status changes report in the corner opposite the global notifications.
const STATUS_TOAST_POSITION = "bottom-right";

const describeProduct = (product: Product) =>
  `${product.name} (${product.code})`;

export function ProductsView({ actor }: { actor: Access }) {
  const router = useRouter();
  const list = usePagedList(INITIAL, api.products.list);
  const editor = useEditor<Product>();
  // Read-only details; every role can open them.
  const info = useEditor<Product>();
  const searchRef = useRef<HTMLInputElement>(null);
  // Writing is FULL in Productos; each form also needs to read its lists.
  const canWrite = can(actor, "PRODUCTS", "FULL");
  const canCreate = canWrite && canReadAll(actor, LOOKUPS.sheetEditor);
  const canEdit = canWrite && canReadAll(actor, LOOKUPS.productDialog);
  // A filter whose list cannot be read is left out instead of failing.
  const showsFilter = {
    sector: can(actor, PRODUCT_FILTER_SECTIONS.sector, "READ"),
    category: can(actor, PRODUCT_FILTER_SECTIONS.category, "READ"),
    tags: can(actor, PRODUCT_FILTER_SECTIONS.tags, "READ"),
  };
  const handleSessionExpired = useSessionExpired();
  const { sectorId, categoryId, tagIds = [], isActive } = list.filter;
  const sectorOptions = useSectorOptions(showsFilter.sector);
  const categoryOptions = useCategoryOptions(sectorId, showsFilter.category);

  function clearFilters() {
    list.setQuery("");
    list.changeFilter({
      search: "",
      sectorId: undefined,
      categoryId: undefined,
      tagIds: undefined,
      isActive: INITIAL.isActive,
    });
    // The button disappears, so the focus needs a new place.
    searchRef.current?.focus();
  }

  async function setActive(product: Product, isActive: boolean, undo = true) {
    try {
      await api.products.update(product.id, { isActive });
    } catch (error) {
      if (handleSessionExpired(error)) return;
      toast.error(
        error instanceof ApiError ? error.message : UNAVAILABLE_MESSAGE,
        { position: STATUS_TOAST_POSITION },
      );
      return;
    }
    list.reload();
    const message = isActive
      ? `${describeProduct(product)} se dio de alta.`
      : `${describeProduct(product)} se dio de baja.`;
    toast.success(message, {
      position: STATUS_TOAST_POSITION,
      ...(undo && {
        action: {
          label: "Deshacer",
          onClick: () => void setActive(product, !isActive, false),
        },
      }),
    });
  }

  function handleSaved() {
    editor.close();
    list.reload();
  }

  const infoItem = info.editor?.item;

  return (
    <>
      <CatalogListShell
        id="products"
        section="/catalogo/productos"
        title="Productos"
        nouns={["producto", "productos"]}
        list={list}
        create={
          canCreate
            ? {
                label: "Nuevo producto",
                onClick: () => router.push("/catalogo/productos/nuevo"),
              }
            : undefined
        }
        createRef={editor.createButtonRef}
        searchRef={searchRef}
        search={{
          label: "Buscar productos",
          placeholder: "Nombre o código del producto",
        }}
        filters={
          <div className="flex w-full flex-wrap gap-2 sm:w-auto">
            {showsFilter.sector && (
              <div className="w-full sm:w-56">
                <NativeSelect
                  className="h-9 bg-card"
                  aria-label="Filtrar por sector"
                  disabled={sectorOptions.sectors === null}
                  value={sectorId ?? ""}
                  onChange={(event) =>
                    list.changeFilter({
                      sectorId: event.target.value
                        ? Number(event.target.value)
                        : undefined,
                      // The category may belong to another sector.
                      categoryId: undefined,
                    })
                  }
                >
                  <option value="">
                    {sectorOptions.sectors !== null
                      ? "Todos los sectores"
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
              </div>
            )}
            {showsFilter.category && (
              <div className="w-full sm:w-56">
                <NativeSelect
                  className="h-9 bg-card"
                  aria-label="Filtrar por categoría"
                  disabled={categoryOptions.categories === null}
                  value={categoryId ?? ""}
                  onChange={(event) =>
                    list.changeFilter({
                      categoryId: event.target.value
                        ? Number(event.target.value)
                        : undefined,
                    })
                  }
                >
                  <option value="">
                    {categoryOptions.categories !== null
                      ? "Todas las categorías"
                      : categoryOptions.error
                        ? "Categorías no disponibles"
                        : "Cargando categorías…"}
                  </option>
                  {categoryOptions.categories?.map((category) => (
                    <option key={category.id} value={category.id}>
                      {sectorId === undefined
                        ? `${category.name} (${category.sector.name})`
                        : category.name}
                    </option>
                  ))}
                </NativeSelect>
              </div>
            )}
            {showsFilter.tags && (
              <TagFilter
                value={tagIds}
                onChange={(next) =>
                  list.changeFilter({
                    tagIds: next.length > 0 ? next : undefined,
                  })
                }
              />
            )}
            <StatusFilter
              gender="masculine"
              value={isActive}
              onChange={(next) => list.changeFilter({ isActive: next })}
            />
            {(sectorOptions.error || categoryOptions.error) && (
              <Button
                variant="outline"
                className="h-9"
                title={
                  sectorOptions.error ?? categoryOptions.error ?? undefined
                }
                onClick={() => {
                  if (sectorOptions.error) sectorOptions.retry();
                  if (categoryOptions.error) categoryOptions.retry();
                }}
              >
                <RotateCwIcon aria-hidden="true" />
                Reintentar filtros
              </Button>
            )}
          </div>
        }
        filtered={
          sectorId !== undefined ||
          categoryId !== undefined ||
          tagIds.length > 0 ||
          isActive !== INITIAL.isActive
        }
        onClear={clearFilters}
        emptyText="Aún no hay productos."
        table={
          <CatalogTable
            label="Lista de productos"
            columns={COLUMNS}
            items={list.data?.items ?? []}
            describe={describeProduct}
            busy={list.loading}
            onEdit={canEdit ? editor.openEditor : undefined}
            links={(product) => [
              {
                label: "Ver ficha",
                href: `/catalogo/productos/${product.id}`,
                icon: FileTextIcon,
              },
            ]}
            onInfo={info.openEditor}
            onToggleActive={
              canWrite
                ? (product) => void setActive(product, !product.isActive)
                : undefined
            }
          />
        }
      />
      {info.editor && infoItem && (
        <AuditInfoDialog
          key={info.editor.key}
          title="Información del producto"
          description={`Quién creó ${describeProduct(infoItem)} y quién lo modificó por última vez.`}
          load={(signal) => api.products.get(infoItem.id, signal)}
          open={info.open}
          onClose={info.close}
          onRestoreFocus={info.restoreFocus}
        />
      )}
      {editor.editor?.item && (
        <ProductDialog
          key={editor.editor.key}
          product={editor.editor.item}
          open={editor.open}
          onClose={editor.close}
          onSaved={handleSaved}
          onRestoreFocus={editor.restoreFocus}
        />
      )}
    </>
  );
}
