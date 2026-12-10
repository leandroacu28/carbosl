"use client";

import { RotateCwIcon } from "lucide-react";
import { useRef } from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { NativeSelect } from "@/components/ui/native-select";
import { usePagedList } from "@/hooks/use-paged-list";
import { useSessionExpired } from "@/hooks/use-session-expired";
import { type Access, can } from "@/lib/access";
import { api, ApiError, UNAVAILABLE_MESSAGE } from "@/lib/api/client";
import type { Category, ListCategoriesParams } from "@/lib/api/types";
import { AuditInfoDialog } from "./audit-info-dialog";
import { CatalogFormDialog } from "./catalog-form-dialog";
import { CatalogListShell } from "./catalog-list-shell";
import { CatalogTable } from "./catalog-table";
import { StatusFilter } from "./status-filter";
import { useEditor } from "./use-editor";
import { useSectorOptions } from "./use-sector-options";

// Active categories by default: inactive ones are rarely what the user is after.
const INITIAL: ListCategoriesParams = {
  page: 1,
  pageSize: 20,
  search: "",
  isActive: true,
};
const COLUMNS = [
  { header: "Nombre", value: (category: Category) => category.name },
  { header: "Sector", value: (category: Category) => category.sector.name },
];

// Status changes report in the corner opposite the global notifications.
const STATUS_TOAST_POSITION = "bottom-right";

export function CategoriesView({ actor }: { actor: Access }) {
  const list = usePagedList(INITIAL, api.categories.list);
  const sectorOptions = useSectorOptions();
  const editor = useEditor<Category>();
  // Read-only details; every role can open them.
  const info = useEditor<Category>();
  const searchRef = useRef<HTMLInputElement>(null);
  const canEdit = can(actor, "CATEGORIES", "FULL");
  const handleSessionExpired = useSessionExpired();
  const { sectorId, isActive } = list.filter;

  function clearFilters() {
    list.setQuery("");
    list.changeFilter({
      search: "",
      sectorId: undefined,
      isActive: INITIAL.isActive,
    });
    // The button disappears, so the focus needs a new place.
    searchRef.current?.focus();
  }

  async function setActive(category: Category, isActive: boolean, undo = true) {
    try {
      await api.categories.update(category.id, { isActive });
    } catch (error) {
      if (handleSessionExpired(error)) return;
      toast.error(
        error instanceof ApiError ? error.message : UNAVAILABLE_MESSAGE,
        { position: STATUS_TOAST_POSITION },
      );
      return;
    }
    list.reload();
    // Names repeat across sectors, so the sector tells them apart.
    const name = `${category.name} (${category.sector.name})`;
    const message = isActive
      ? `${name} se dio de alta.`
      : `${name} se dio de baja.`;
    toast.success(message, {
      position: STATUS_TOAST_POSITION,
      ...(undo && {
        action: {
          label: "Deshacer",
          onClick: () => void setActive(category, !isActive, false),
        },
      }),
    });
  }

  function handleSaved() {
    editor.close();
    if (!editor.editor?.item) {
      list.goToPage(1);
    }
    list.reload();
  }

  const infoItem = info.editor?.item;

  return (
    <>
      <CatalogListShell
        id="categories"
        section="/catalogo/categorias"
        title="Categorías"
        nouns={["categoría", "categorías"]}
        list={list}
        create={
          canEdit
            ? {
                label: "Nueva categoría",
                onClick: (trigger) => editor.openEditor(null, trigger),
              }
            : undefined
        }
        createRef={editor.createButtonRef}
        searchRef={searchRef}
        search={{
          label: "Buscar categorías",
          placeholder: "Nombre de la categoría o del sector",
        }}
        filters={
          <div className="flex w-full flex-wrap gap-2 sm:w-auto">
            <div className="w-full sm:w-64">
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
            <StatusFilter
              gender="feminine"
              value={isActive}
              onChange={(next) => list.changeFilter({ isActive: next })}
            />
            {sectorOptions.error && (
              <Button
                variant="outline"
                className="h-9"
                title={sectorOptions.error}
                onClick={sectorOptions.retry}
              >
                <RotateCwIcon aria-hidden="true" />
                Reintentar sectores
              </Button>
            )}
          </div>
        }
        filtered={sectorId !== undefined || isActive !== INITIAL.isActive}
        onClear={clearFilters}
        emptyText="Aún no hay categorías."
        table={
          <CatalogTable
            label="Lista de categorías"
            columns={COLUMNS}
            items={list.data?.items ?? []}
            describe={(category) => `${category.name} (${category.sector.name})`}
            busy={list.loading}
            onEdit={canEdit ? editor.openEditor : undefined}
            onInfo={info.openEditor}
            onToggleActive={
              canEdit
                ? (category) => void setActive(category, !category.isActive)
                : undefined
            }
          />
        }
      />
      {editor.editor && (
        <CatalogFormDialog
          key={editor.editor.key}
          kind="category"
          item={editor.editor.item}
          sectorOptions={sectorOptions}
          open={editor.open}
          onClose={editor.close}
          onSaved={handleSaved}
          onRestoreFocus={editor.restoreFocus}
        />
      )}
      {info.editor && infoItem && (
        <AuditInfoDialog
          key={info.editor.key}
          title="Información de la categoría"
          description={`Quién creó ${infoItem.name} y quién la modificó por última vez.`}
          load={(signal) => api.categories.get(infoItem.id, signal)}
          open={info.open}
          onClose={info.close}
          onRestoreFocus={info.restoreFocus}
        />
      )}
    </>
  );
}
