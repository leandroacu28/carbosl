import { RowActionsMenu } from "@/components/list/row-actions-menu";
import { Badge } from "@/components/ui/badge";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { ROLE_LABELS } from "@/features/auth/role-labels";
import type { ManagedUser } from "@/lib/api/types";
import {
  canEditUser,
  canToggleUserStatus,
  type UserActor,
} from "./permissions";

const ACTIONS_COLUMN = "Acciones";
const COLUMNS = [
  "Nombre",
  "Apellido",
  "DNI",
  "Usuario",
  "Rol",
  "Perfil de permisos",
  "Estado",
  "Creado por",
  ACTIONS_COLUMN,
];
// Keeps the actions reachable while the table scrolls sideways.
const STICKY_ACTIONS = "sticky right-0 border-l bg-card text-center";
const MISSING = "—";

interface UsersTableProps {
  actor: UserActor;
  users: ManagedUser[];
  busy: boolean;
  onEdit: (user: ManagedUser, trigger: HTMLElement) => void;
  /** Opens who created the user and who last edited it. */
  onInfo: (user: ManagedUser, trigger: HTMLElement) => void;
  /** Deactivates an active user or reactivates an inactive one. */
  onToggleActive: (user: ManagedUser) => void;
}

export function UsersTable({
  actor,
  users,
  busy,
  onEdit,
  onInfo,
  onToggleActive,
}: UsersTableProps) {
  return (
    // Focusable so that it can also be scrolled with the keyboard.
    <div
      role="region"
      aria-label="Lista de usuarios"
      aria-busy={busy}
      tabIndex={0}
      className="relative overflow-x-auto outline-none focus-visible:inset-ring-3 focus-visible:inset-ring-ring/50 aria-busy:opacity-60"
    >
      <Table>
        <TableHeader>
          <TableRow>
            {COLUMNS.map((column) => (
              <TableHead
                key={column}
                scope="col"
                className={column === ACTIONS_COLUMN ? STICKY_ACTIONS : undefined}
              >
                {column}
              </TableHead>
            ))}
          </TableRow>
        </TableHeader>
        <TableBody>
          {users.map((user) => (
            <TableRow key={user.id}>
              <TextCell value={user.firstName} />
              <TextCell value={user.lastName} />
              <TextCell value={user.dni} />
              <TextCell value={user.username} />
              <TableCell>{ROLE_LABELS[user.role]}</TableCell>
              <TextCell
                value={
                  user.permissionProfile &&
                  (user.permissionProfile.isActive
                    ? user.permissionProfile.name
                    : `${user.permissionProfile.name} (inactivo)`)
                }
              />
              <TableCell>
                <Badge variant={user.isActive ? "success" : "destructive"}>
                  {user.isActive ? "Activo" : "Inactivo"}
                </Badge>
              </TableCell>
              <TextCell value={user.creator?.username} />
              <TableCell className={STICKY_ACTIONS}>
                <RowActionsMenu
                  label={`Acciones de ${user.username}`}
                  onEdit={
                    canEditUser(actor, user)
                      ? (trigger) => onEdit(user, trigger)
                      : undefined
                  }
                  onInfo={(trigger) => onInfo(user, trigger)}
                  onToggleActive={
                    canToggleUserStatus(actor, user)
                      ? () => onToggleActive(user)
                      : undefined
                  }
                  active={user.isActive}
                />
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  );
}

function TextCell({ value }: { value: string | null | undefined }) {
  return (
    <TableCell className="max-w-56 truncate" title={value ?? undefined}>
      {value ?? MISSING}
    </TableCell>
  );
}
