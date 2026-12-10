"use client";

import { PlusIcon, SearchIcon, XIcon } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";

import { PageEyebrow } from "@/components/page-eyebrow";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/ui/native-select";
import { Skeleton } from "@/components/ui/skeleton";
import { ROLE_LABELS } from "@/features/auth/role-labels";
import { AuditInfoDialog } from "@/features/catalog/audit-info-dialog";
import { useEditor } from "@/features/catalog/use-editor";
import { useSessionExpired } from "@/hooks/use-session-expired";
import { api, ApiError, UNAVAILABLE_MESSAGE } from "@/lib/api/client";
import type { ListUsersParams, ManagedUser, Role } from "@/lib/api/types";
import { canManageUsers, isSelf, type UserActor } from "./permissions";
import { useUsers } from "./use-users";
import { UserFormDialog } from "./user-form-dialog";
import { UsersTable } from "./users-table";

const SEARCH_DELAY_MS = 300;
const PAGE_SIZES = [10, 20, 50, 100];
const ROLES = Object.keys(ROLE_LABELS) as Role[];
// Status changes report in the corner opposite the global notifications.
const STATUS_TOAST_POSITION = "bottom-right";

interface Editor {
  /** Changes on every opening so the form always starts clean. */
  key: number;
  user: ManagedUser | null;
}

export function UsersView({ actor }: { actor: UserActor }) {
  const router = useRouter();
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<ListUsersParams>({
    page: 1,
    pageSize: 20,
    search: "",
  });
  const { page, pageSize, search, role } = filter;
  const { data, error, loading, reload } = useUsers(filter);
  const [editor, setEditor] = useState<Editor | null>(null);
  const [editorOpen, setEditorOpen] = useState(false);
  const triggerRef = useRef<HTMLElement | null>(null);
  const createButtonRef = useRef<HTMLButtonElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);
  // Read-only audit; everyone who sees the list can open it.
  const info = useEditor<ManagedUser>();
  const handleSessionExpired = useSessionExpired();

  useEffect(() => {
    const timer = setTimeout(() => {
      const next = query.trim();
      setFilter((current) =>
        current.search === next
          ? current
          : { ...current, search: next, page: 1 },
      );
    }, SEARCH_DELAY_MS);
    return () => clearTimeout(timer);
  }, [query]);

  const pageCount = data
    ? Math.max(1, Math.ceil(data.total / data.pageSize))
    : 1;
  // The current page may disappear while the user is looking at it.
  const pastTheEnd = !loading && data !== null && page > pageCount;
  useEffect(() => {
    if (!pastTheEnd) return;
    const timer = setTimeout(
      () => setFilter((current) => ({ ...current, page: pageCount })),
      0,
    );
    return () => clearTimeout(timer);
  }, [pastTheEnd, pageCount]);

  function goToPage(next: number) {
    setFilter((current) => ({ ...current, page: next }));
  }

  /** Goes back to the first page, since the results change. */
  function changeFilter(changes: Partial<ListUsersParams>) {
    setFilter((current) => ({ ...current, ...changes, page: 1 }));
  }

  function clearFilters() {
    setQuery("");
    changeFilter({ search: "", role: undefined });
    // The button disappears, so the focus needs a new place.
    searchRef.current?.focus();
  }

  function openEditor(user: ManagedUser | null, trigger: HTMLElement) {
    triggerRef.current = trigger;
    setEditor((current) => ({ key: (current?.key ?? 0) + 1, user }));
    setEditorOpen(true);
  }

  function restoreFocus() {
    const trigger = triggerRef.current;
    (trigger?.isConnected
      ? trigger
      : (createButtonRef.current ?? searchRef.current)
    )?.focus();
  }

  async function setActive(user: ManagedUser, isActive: boolean, undo = true) {
    try {
      await api.users.update(user.id, { isActive });
    } catch (error) {
      if (handleSessionExpired(error)) return;
      toast.error(
        error instanceof ApiError ? error.message : UNAVAILABLE_MESSAGE,
        { position: STATUS_TOAST_POSITION },
      );
      return;
    }
    reload();
    const message = isActive
      ? `El usuario ${user.username} se dio de alta.`
      : `El usuario ${user.username} se dio de baja.`;
    toast.success(message, {
      position: STATUS_TOAST_POSITION,
      ...(undo && {
        action: {
          label: "Deshacer",
          onClick: () => void setActive(user, !isActive, false),
        },
      }),
    });
  }

  function handleSaved(saved: ManagedUser) {
    setEditorOpen(false);
    if (!editor?.user) {
      goToPage(1);
    }
    reload();
    if (isSelf(actor, saved)) {
      router.refresh();
    }
  }

  return (
    <>
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <PageEyebrow section="/configuraciones/usuarios" />
          <h1 className="text-2xl font-semibold tracking-tight">Usuarios</h1>
        </div>
        {canManageUsers(actor) && (
          <Button
            ref={createButtonRef}
            size="lg"
            onClick={(event) => openEditor(null, event.currentTarget)}
          >
            <PlusIcon aria-hidden="true" />
            Nuevo usuario
          </Button>
        )}
      </div>

      <div className="mt-4 flex flex-wrap gap-3">
        <div className="relative w-full sm:max-w-sm">
          <SearchIcon
            aria-hidden="true"
            className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground"
          />
          <Input
            ref={searchRef}
            type="search"
            className="h-9 bg-card pl-8"
            aria-label="Buscar usuarios"
            placeholder="Nombre, apellido, DNI o usuario"
            autoComplete="off"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
          />
        </div>
        <div className="w-full sm:w-52">
          <NativeSelect
            className="h-9 bg-card"
            aria-label="Filtrar por rol"
            value={role ?? ""}
            onChange={(event) =>
              changeFilter({
                role: ROLES.find((option) => option === event.target.value),
              })
            }
          >
            <option value="">Todos los roles</option>
            {ROLES.map((option) => (
              <option key={option} value={option}>
                {ROLE_LABELS[option]}
              </option>
            ))}
          </NativeSelect>
        </div>
        {(query.trim() !== "" || role) && (
          <Button variant="destructive" className="h-9" onClick={clearFilters}>
            <XIcon aria-hidden="true" />
            Limpiar
          </Button>
        )}
      </div>

      <div className="mt-4 flex min-w-0 flex-col gap-4">
        {error !== null && (
          <Alert variant="destructive">
            <AlertTitle>No se pudo cargar la lista de usuarios</AlertTitle>
            <AlertDescription>{error}</AlertDescription>
            <Button
              variant="outline"
              className="mt-2 w-fit text-foreground"
              onClick={reload}
            >
              Reintentar
            </Button>
          </Alert>
        )}
        {error === null && data === null && <UsersSkeleton />}
        {error === null && data !== null && (
          <div className="overflow-hidden rounded-xl border bg-card">
            {data.items.length === 0 ? (
              <div
                aria-busy={loading}
                className="p-8 text-center text-muted-foreground aria-busy:opacity-60"
              >
                {search || role
                  ? "No se encontraron usuarios con los filtros aplicados."
                  : "Aún no hay usuarios."}
              </div>
            ) : (
              <UsersTable
                actor={actor}
                users={data.items}
                busy={loading}
                onEdit={openEditor}
                onInfo={info.openEditor}
                onToggleActive={(user) => void setActive(user, !user.isActive)}
              />
            )}
            <div className="flex flex-wrap items-center justify-between gap-3 border-t px-3 py-2.5 text-sm">
              <p role="status" className="text-muted-foreground">
                {data.total === 1 ? "1 usuario" : `${data.total} usuarios`}
              </p>
              <div className="flex items-center gap-2">
                <label htmlFor="users-page-size">Por página</label>
                <NativeSelect
                  id="users-page-size"
                  value={pageSize}
                  onChange={(event) =>
                    changeFilter({ pageSize: Number(event.target.value) })
                  }
                >
                  {PAGE_SIZES.map((size) => (
                    <option key={size} value={size}>
                      {size}
                    </option>
                  ))}
                </NativeSelect>
              </div>
              <nav aria-label="Paginación" className="flex items-center gap-3">
                <Button
                  variant="outline"
                  disabled={loading || page <= 1}
                  onClick={() => goToPage(page - 1)}
                >
                  Anterior
                </Button>
                <span>
                  Página {Math.min(page, pageCount)} de {pageCount}
                </span>
                <Button
                  variant="outline"
                  disabled={loading || page >= pageCount}
                  onClick={() => goToPage(page + 1)}
                >
                  Siguiente
                </Button>
              </nav>
            </div>
          </div>
        )}
      </div>

      {info.editor?.item && (
        <UserInfoDialog
          key={info.editor.key}
          user={info.editor.item}
          open={info.open}
          onClose={info.close}
          onRestoreFocus={info.restoreFocus}
        />
      )}
      {editor && (
        <UserFormDialog
          key={editor.key}
          actor={actor}
          user={editor.user}
          open={editorOpen}
          onClose={() => setEditorOpen(false)}
          onSaved={handleSaved}
          onRestoreFocus={restoreFocus}
        />
      )}
    </>
  );
}

function UserInfoDialog({
  user,
  ...dialog
}: {
  user: ManagedUser;
  open: boolean;
  onClose: () => void;
  onRestoreFocus: () => void;
}) {
  return (
    <AuditInfoDialog
      title="Información del usuario"
      description={`Quién creó al usuario ${user.username} y quién lo modificó por última vez.`}
      load={(signal) => api.users.get(user.id, signal)}
      {...dialog}
    />
  );
}

function UsersSkeleton() {
  return (
    <div role="status" className="flex flex-col gap-2">
      <span className="sr-only">Cargando usuarios…</span>
      {Array.from({ length: 6 }, (_, index) => (
        <Skeleton key={index} className="h-10 w-full" />
      ))}
    </div>
  );
}
