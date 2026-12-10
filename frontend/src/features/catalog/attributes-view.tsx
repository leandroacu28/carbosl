"use client";

import { useRef } from "react";
import { toast } from "sonner";

import { NativeSelect } from "@/components/ui/native-select";
import { usePagedList } from "@/hooks/use-paged-list";
import { useSessionExpired } from "@/hooks/use-session-expired";
import { type Access, can } from "@/lib/access";
import { api, ApiError, UNAVAILABLE_MESSAGE } from "@/lib/api/client";
import type { Attribute, ListAttributesParams } from "@/lib/api/types";
import { AttributeFormDialog } from "./attribute-form-dialog";
import {
  BLOCK_LABELS,
  BLOCKS,
  isBlock,
  isValueType,
  VALUE_TYPE_LABELS,
  VALUE_TYPES,
} from "./attribute-labels";
import { AuditInfoDialog } from "./audit-info-dialog";
import { CatalogListShell } from "./catalog-list-shell";
import { CatalogTable } from "./catalog-table";
import { StatusFilter } from "./status-filter";
import { useEditor } from "./use-editor";

// Active attributes by default: inactive ones are rarely what the user is after.
const INITIAL: ListAttributesParams = {
  page: 1,
  pageSize: 20,
  search: "",
  isActive: true,
};

const COLUMNS = [
  { header: "Nombre", value: (attribute: Attribute) => attribute.name },
  { header: "Bloque", value: (attribute: Attribute) => BLOCK_LABELS[attribute.block] },
  {
    header: "Tipo",
    value: (attribute: Attribute) => VALUE_TYPE_LABELS[attribute.valueType],
  },
  { header: "Unidad", value: (attribute: Attribute) => attribute.unit },
  {
    header: "Opciones",
    value: (attribute: Attribute) =>
      attribute.valueType === "OPTION"
        ? attribute.options
            .filter((option) => option.isActive)
            .map((option) => option.value)
            .join(", ") || null
        : null,
  },
  {
    header: "Filtrable",
    value: (attribute: Attribute) => (attribute.filterable ? "Sí" : "No"),
  },
];

// Status changes report in the corner opposite the global notifications.
const STATUS_TOAST_POSITION = "bottom-right";

export function AttributesView({ actor }: { actor: Access }) {
  const list = usePagedList(INITIAL, api.attributes.list);
  const editor = useEditor<Attribute>();
  // Read-only details; every role can open them.
  const info = useEditor<Attribute>();
  const searchRef = useRef<HTMLInputElement>(null);
  const canEdit = can(actor, "ATTRIBUTES", "FULL");
  const handleSessionExpired = useSessionExpired();
  const { block, valueType, isActive } = list.filter;

  function clearFilters() {
    list.setQuery("");
    list.changeFilter({
      search: "",
      block: undefined,
      valueType: undefined,
      isActive: INITIAL.isActive,
    });
    // The button disappears, so the focus needs a new place.
    searchRef.current?.focus();
  }

  async function setActive(
    attribute: Attribute,
    isActive: boolean,
    undo = true,
  ) {
    try {
      await api.attributes.update(attribute.id, { isActive });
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
      ? `${attribute.name} se dio de alta.`
      : `${attribute.name} se dio de baja.`;
    toast.success(message, {
      position: STATUS_TOAST_POSITION,
      ...(undo && {
        action: {
          label: "Deshacer",
          onClick: () => void setActive(attribute, !isActive, false),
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
        id="attributes"
        section="/catalogo/atributos"
        title="Atributos"
        nouns={["atributo", "atributos"]}
        list={list}
        create={
          canEdit
            ? {
                label: "Nuevo atributo",
                onClick: (trigger) => editor.openEditor(null, trigger),
              }
            : undefined
        }
        createRef={editor.createButtonRef}
        searchRef={searchRef}
        search={{
          label: "Buscar atributos",
          placeholder: "Nombre del atributo",
        }}
        filters={
          <div className="flex w-full flex-wrap gap-2 sm:w-auto">
            <div className="w-full sm:w-52">
              <NativeSelect
                className="h-9 bg-card"
                aria-label="Filtrar por bloque"
                value={block ?? ""}
                onChange={(event) =>
                  list.changeFilter({
                    block: isBlock(event.target.value)
                      ? event.target.value
                      : undefined,
                  })
                }
              >
                <option value="">Todos los bloques</option>
                {BLOCKS.map((value) => (
                  <option key={value} value={value}>
                    {BLOCK_LABELS[value]}
                  </option>
                ))}
              </NativeSelect>
            </div>
            <div className="w-full sm:w-52">
              <NativeSelect
                className="h-9 bg-card"
                aria-label="Filtrar por tipo"
                value={valueType ?? ""}
                onChange={(event) =>
                  list.changeFilter({
                    valueType: isValueType(event.target.value)
                      ? event.target.value
                      : undefined,
                  })
                }
              >
                <option value="">Todos los tipos</option>
                {VALUE_TYPES.map((value) => (
                  <option key={value} value={value}>
                    {VALUE_TYPE_LABELS[value]}
                  </option>
                ))}
              </NativeSelect>
            </div>
            <StatusFilter
              gender="masculine"
              value={isActive}
              onChange={(next) => list.changeFilter({ isActive: next })}
            />
          </div>
        }
        filtered={
          block !== undefined ||
          valueType !== undefined ||
          isActive !== INITIAL.isActive
        }
        onClear={clearFilters}
        emptyText="Aún no hay atributos."
        table={
          <CatalogTable
            label="Lista de atributos"
            showCreator={false}
            columns={COLUMNS}
            items={list.data?.items ?? []}
            busy={list.loading}
            onEdit={canEdit ? editor.openEditor : undefined}
            onInfo={info.openEditor}
            onToggleActive={
              canEdit
                ? (attribute) => void setActive(attribute, !attribute.isActive)
                : undefined
            }
          />
        }
      />
      {editor.editor && (
        <AttributeFormDialog
          key={editor.editor.key}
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
          title="Información del atributo"
          description={`Quién creó ${infoItem.name} y quién lo modificó por última vez.`}
          load={(signal) => api.attributes.get(infoItem.id, signal)}
          open={info.open}
          onClose={info.close}
          onRestoreFocus={info.restoreFocus}
        />
      )}
    </>
  );
}
