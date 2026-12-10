"use client";

import { RotateCwIcon } from "lucide-react";
import { useCallback, useRef } from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { NativeSelect } from "@/components/ui/native-select";
import { usePagedList } from "@/hooks/use-paged-list";
import { useResource } from "@/hooks/use-resource";
import { useSessionExpired } from "@/hooks/use-session-expired";
import { type Access, can } from "@/lib/access";
import { api, ApiError, UNAVAILABLE_MESSAGE } from "@/lib/api/client";
import type { ListTagsParams, TagRow, TagSort } from "@/lib/api/types";
import { AuditInfoDialog } from "./audit-info-dialog";
import { CatalogListShell } from "./catalog-list-shell";
import { CatalogTable } from "./catalog-table";
import { StatusFilter } from "./status-filter";
import { type DimensionOptions, TagFormDialog } from "./tag-form-dialog";
import { useEditor } from "./use-editor";

// Active tags by default: inactive ones are rarely what the user is after.
const INITIAL: ListTagsParams = {
  page: 1,
  pageSize: 20,
  search: "",
  isActive: true,
  sortBy: "order",
  sortDir: "asc",
};
const COLUMNS = [
  { header: "Etiqueta", value: (tag: TagRow) => tag.name },
  {
    header: "Dimensión",
    value: (tag: TagRow) => tag.dimension.name,
    sortKey: "dimension" satisfies TagSort,
  },
];

// Status changes report in the corner opposite the global notifications.
const STATUS_TOAST_POSITION = "bottom-right";

/**
 * Classification tags as one table, each with its dimension. By default in
 * the order the product selector shows them; sorting runs on the server.
 * MASTER and ADMIN create and edit them; the dialog also creates new
 * dimensions.
 */
export function TagsView({ actor }: { actor: Access }) {
  const list = usePagedList(INITIAL, api.tags.listRows);
  const loadDimensions = useCallback(
    (signal: AbortSignal) => api.tags.list(true, signal),
    [],
  );
  const dimensions = useResource(loadDimensions);
  const editor = useEditor<TagRow>();
  // Read-only details; every role can open them.
  const info = useEditor<TagRow>();
  const searchRef = useRef<HTMLInputElement>(null);
  const canEdit = can(actor, "TAGS", "FULL");
  const handleSessionExpired = useSessionExpired();
  const { dimensionId, isActive, sortBy = "order", sortDir = "asc" } =
    list.filter;
  const dimensionError = dimensions.error
    ? dimensions.error instanceof ApiError
      ? dimensions.error.message
      : UNAVAILABLE_MESSAGE
    : null;
  const dimensionOptions: DimensionOptions = {
    dimensions: dimensions.value,
    error: dimensionError,
    retry: dimensions.reload,
  };

  function clearFilters() {
    list.setQuery("");
    list.changeFilter({
      search: "",
      dimensionId: undefined,
      isActive: INITIAL.isActive,
    });
    // The button disappears, so the focus needs a new place.
    searchRef.current?.focus();
  }

  /** The same header reverses the order; another one starts ascending. */
  function handleSort(by: string) {
    const next = by as TagSort;
    list.changeFilter({
      sortBy: next,
      sortDir: next === sortBy && sortDir === "asc" ? "desc" : "asc",
    });
  }

  async function setActive(tag: TagRow, isActive: boolean, undo = true) {
    try {
      await api.tags.update(tag.id, { isActive });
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
      ? `${tag.name} se dio de alta.`
      : `${tag.name} se dio de baja.`;
    toast.success(message, {
      position: STATUS_TOAST_POSITION,
      ...(undo && {
        action: {
          label: "Deshacer",
          onClick: () => void setActive(tag, !isActive, false),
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
    // A new dimension may have been created.
    dimensions.reload();
  }

  const infoItem = info.editor?.item;

  return (
    <>
      <CatalogListShell
        id="tags"
        section="/catalogo/etiquetas"
        title="Etiquetas"
        nouns={["etiqueta", "etiquetas"]}
        list={list}
        create={
          canEdit
            ? {
                label: "Nueva etiqueta",
                onClick: (trigger) => editor.openEditor(null, trigger),
              }
            : undefined
        }
        createRef={editor.createButtonRef}
        searchRef={searchRef}
        search={{
          label: "Buscar etiquetas",
          placeholder: "Nombre de la etiqueta o de la dimensión",
        }}
        filters={
          <div className="flex w-full flex-wrap gap-2 sm:w-auto">
            <div className="w-full sm:w-56">
              <NativeSelect
                className="h-9 bg-card"
                aria-label="Filtrar por dimensión"
                disabled={dimensions.value === null}
                value={dimensionId ?? ""}
                onChange={(event) =>
                  list.changeFilter({
                    dimensionId: event.target.value
                      ? Number(event.target.value)
                      : undefined,
                  })
                }
              >
                <option value="">
                  {dimensions.value !== null
                    ? "Todas las dimensiones"
                    : dimensionError
                      ? "Dimensiones no disponibles"
                      : "Cargando dimensiones…"}
                </option>
                {dimensions.value?.map((dimension) => (
                  <option key={dimension.id} value={dimension.id}>
                    {dimension.isActive
                      ? dimension.name
                      : `${dimension.name} (inactiva)`}
                  </option>
                ))}
              </NativeSelect>
            </div>
            <StatusFilter
              gender="feminine"
              value={isActive}
              onChange={(next) => list.changeFilter({ isActive: next })}
            />
            {dimensionError && (
              <Button
                variant="outline"
                className="h-9"
                title={dimensionError}
                onClick={dimensions.reload}
              >
                <RotateCwIcon aria-hidden="true" />
                Reintentar dimensiones
              </Button>
            )}
          </div>
        }
        filtered={
          dimensionId !== undefined || isActive !== INITIAL.isActive
        }
        onClear={clearFilters}
        emptyText="Aún no hay etiquetas."
        table={
          <CatalogTable
            label="Lista de etiquetas"
            columns={COLUMNS}
            items={list.data?.items ?? []}
            describe={(tag) => `${tag.name} (${tag.dimension.name})`}
            busy={list.loading}
            // Numbers the rows of the page shown, which may be the previous
            // one while the next loads.
            numbering={{
              offset: list.data
                ? (list.data.page - 1) * list.data.pageSize
                : 0,
              sortKey: "order" satisfies TagSort,
            }}
            sort={{ by: sortBy, dir: sortDir, onSort: handleSort }}
            onEdit={canEdit ? editor.openEditor : undefined}
            onInfo={info.openEditor}
            onToggleActive={
              canEdit ? (tag) => void setActive(tag, !tag.isActive) : undefined
            }
          />
        }
      />
      {editor.editor && (
        <TagFormDialog
          key={editor.editor.key}
          item={editor.editor.item}
          dimensionOptions={dimensionOptions}
          open={editor.open}
          onClose={editor.close}
          onSaved={handleSaved}
          onRestoreFocus={editor.restoreFocus}
        />
      )}
      {info.editor && infoItem && (
        <AuditInfoDialog
          key={info.editor.key}
          title="Información de la etiqueta"
          description={`Quién creó ${infoItem.name} y quién la modificó por última vez.`}
          load={(signal) => api.tags.get(infoItem.id, signal)}
          open={info.open}
          onClose={info.close}
          onRestoreFocus={info.restoreFocus}
        />
      )}
    </>
  );
}
