"use client";

import { useRouter } from "next/navigation";
import { useRef } from "react";
import { toast } from "sonner";

import { AuditInfoDialog } from "@/features/catalog/audit-info-dialog";
import { CatalogListShell } from "@/features/catalog/catalog-list-shell";
import { CatalogTable, type Column } from "@/features/catalog/catalog-table";
import { StatusFilter } from "@/features/catalog/status-filter";
import { useEditor } from "@/features/catalog/use-editor";
import { usePagedList } from "@/hooks/use-paged-list";
import { useSessionExpired } from "@/hooks/use-session-expired";
import { api, ApiError, UNAVAILABLE_MESSAGE } from "@/lib/api/client";
import type {
  ListPermissionProfilesParams,
  PermissionProfile,
} from "@/lib/api/types";
import { PROFILES_PATH, summarizePermissions } from "./sections";

// Active profiles by default: inactive ones are rarely what the user is after.
const INITIAL: ListPermissionProfilesParams = {
  page: 1,
  pageSize: 20,
  search: "",
  isActive: true,
};
const COLUMNS: Column<PermissionProfile>[] = [
  { header: "Nombre", value: (profile) => profile.name },
  {
    header: "Accesos",
    value: (profile) => summarizePermissions(profile.permissions),
  },
];

// Status changes report in the corner opposite the global notifications.
const STATUS_TOAST_POSITION = "bottom-right";

/** Only rendered for MASTER and ADMIN, who may do everything here. */
export function PermissionProfilesView() {
  const router = useRouter();
  const list = usePagedList(INITIAL, api.permissionProfiles.list);
  const info = useEditor<PermissionProfile>();
  const searchRef = useRef<HTMLInputElement>(null);
  const handleSessionExpired = useSessionExpired();
  const { isActive } = list.filter;

  function clearFilters() {
    list.setQuery("");
    list.changeFilter({ search: "", isActive: INITIAL.isActive });
    // The button disappears, so the focus needs a new place.
    searchRef.current?.focus();
  }

  async function setActive(
    profile: PermissionProfile,
    isActive: boolean,
    undo = true,
  ) {
    try {
      await api.permissionProfiles.update(profile.id, { isActive });
    } catch (error) {
      if (handleSessionExpired(error)) return;
      // A profile in use by active employees answers 409 with the count.
      toast.error(
        error instanceof ApiError ? error.message : UNAVAILABLE_MESSAGE,
        { position: STATUS_TOAST_POSITION },
      );
      return;
    }
    list.reload();
    const message = isActive
      ? `${profile.name} se dio de alta.`
      : `${profile.name} se dio de baja.`;
    toast.success(message, {
      position: STATUS_TOAST_POSITION,
      ...(undo && {
        action: {
          label: "Deshacer",
          onClick: () => void setActive(profile, !isActive, false),
        },
      }),
    });
  }

  const infoItem = info.editor?.item;

  return (
    <>
      <CatalogListShell
        id="permission-profiles"
        section={PROFILES_PATH}
        title="Perfiles de permisos"
        nouns={["perfil", "perfiles"]}
        list={list}
        create={{
          label: "Nuevo perfil",
          onClick: () => router.push(`${PROFILES_PATH}/nuevo`),
        }}
        createRef={info.createButtonRef}
        searchRef={searchRef}
        search={{
          label: "Buscar perfiles",
          placeholder: "Nombre del perfil",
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
        emptyText="Aún no hay perfiles de permisos."
        table={
          <CatalogTable
            label="Lista de perfiles de permisos"
            columns={COLUMNS}
            items={list.data?.items ?? []}
            busy={list.loading}
            showCreator={false}
            onEdit={(profile) =>
              router.push(`${PROFILES_PATH}/${profile.id}/editar`)
            }
            onInfo={info.openEditor}
            onToggleActive={(profile) =>
              void setActive(profile, !profile.isActive)
            }
          />
        }
      />
      {info.editor && infoItem && (
        <AuditInfoDialog
          key={info.editor.key}
          title="Información del perfil"
          description={`Quién creó ${infoItem.name} y quién lo modificó por última vez.`}
          load={(signal) => api.permissionProfiles.get(infoItem.id, signal)}
          open={info.open}
          onClose={info.close}
          onRestoreFocus={info.restoreFocus}
        />
      )}
    </>
  );
}
