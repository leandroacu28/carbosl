"use client";

import { ClipboardListIcon } from "lucide-react";
import { useRef } from "react";
import { toast } from "sonner";

import { usePagedList } from "@/hooks/use-paged-list";
import { useSessionExpired } from "@/hooks/use-session-expired";
import { type Access, can } from "@/lib/access";
import { api, ApiError, UNAVAILABLE_MESSAGE } from "@/lib/api/client";
import type { ListSectorsParams, Sector } from "@/lib/api/types";
import { AuditInfoDialog } from "./audit-info-dialog";
import { CatalogFormDialog } from "./catalog-form-dialog";
import { CatalogListShell } from "./catalog-list-shell";
import { CatalogTable } from "./catalog-table";
import { StatusFilter } from "./status-filter";
import { useEditor } from "./use-editor";

// Active sectors by default: inactive ones are rarely what the user is after.
const INITIAL: ListSectorsParams = {
  page: 1,
  pageSize: 20,
  search: "",
  isActive: true,
};
const COLUMNS = [{ header: "Nombre", value: (sector: Sector) => sector.name }];

/** Everyone may see the template; only editors may change it. */
const templateLink = (sector: Sector) => [
  {
    label: "Plantilla",
    href: `/catalogo/sectores/${sector.id}/plantilla`,
    icon: ClipboardListIcon,
  },
];

// Status changes report in the corner opposite the global notifications.
const STATUS_TOAST_POSITION = "bottom-right";

export function SectorsView({ actor }: { actor: Access }) {
  const list = usePagedList(INITIAL, api.sectors.list);
  const editor = useEditor<Sector>();
  // Read-only details; every role can open them.
  const info = useEditor<Sector>();
  const searchRef = useRef<HTMLInputElement>(null);
  const canEdit = can(actor, "SECTORS", "FULL");
  const handleSessionExpired = useSessionExpired();
  const { isActive } = list.filter;

  function clearFilters() {
    list.setQuery("");
    list.changeFilter({ search: "", isActive: INITIAL.isActive });
    // The button disappears, so the focus needs a new place.
    searchRef.current?.focus();
  }

  async function setActive(sector: Sector, isActive: boolean, undo = true) {
    try {
      await api.sectors.update(sector.id, { isActive });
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
      ? `${sector.name} se dio de alta.`
      : `${sector.name} se dio de baja.`;
    toast.success(message, {
      position: STATUS_TOAST_POSITION,
      ...(undo && {
        action: {
          label: "Deshacer",
          onClick: () => void setActive(sector, !isActive, false),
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
        id="sectors"
        section="/catalogo/sectores"
        title="Sectores"
        nouns={["sector", "sectores"]}
        list={list}
        create={
          canEdit
            ? {
                label: "Nuevo sector",
                onClick: (trigger) => editor.openEditor(null, trigger),
              }
            : undefined
        }
        createRef={editor.createButtonRef}
        searchRef={searchRef}
        search={{
          label: "Buscar sectores",
          placeholder: "Nombre del sector",
        }}
        filters={
          <div className="flex w-full flex-wrap gap-2 sm:w-auto">
            <StatusFilter
              gender="masculine"
              value={isActive}
              onChange={(next) => list.changeFilter({ isActive: next })}
            />
          </div>
        }
        filtered={isActive !== INITIAL.isActive}
        onClear={clearFilters}
        emptyText="Aún no hay sectores."
        table={
          <CatalogTable
            label="Lista de sectores"
            columns={COLUMNS}
            items={list.data?.items ?? []}
            busy={list.loading}
            onEdit={canEdit ? editor.openEditor : undefined}
            links={templateLink}
            onInfo={info.openEditor}
            onToggleActive={
              canEdit
                ? (sector) => void setActive(sector, !sector.isActive)
                : undefined
            }
          />
        }
      />
      {editor.editor && (
        <CatalogFormDialog
          key={editor.editor.key}
          kind="sector"
          item={editor.editor.item}
          open={editor.open}
          onClose={editor.close}
          onSaved={handleSaved}
          onRestoreFocus={editor.restoreFocus}
        />
      )}
      {info.editor && infoItem && (
        <AuditInfoDialog
          key={info.editor.key}
          title="Información del sector"
          description={`Quién creó ${infoItem.name} y quién lo modificó por última vez.`}
          load={(signal) => api.sectors.get(infoItem.id, signal)}
          open={info.open}
          onClose={info.close}
          onRestoreFocus={info.restoreFocus}
        />
      )}
    </>
  );
}
