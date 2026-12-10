import {
  ArchiveIcon,
  ArchiveRestoreIcon,
  EllipsisVerticalIcon,
  InfoIcon,
  type LucideIcon,
  PencilIcon,
} from "lucide-react";
import Link from "next/link";
import { useRef } from "react";

import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";

export interface RowLink {
  label: string;
  href: string;
  icon: LucideIcon;
}

interface RowActionsMenuProps {
  /** Accessible name of the trigger, e.g. "Acciones de Aislantes". */
  label: string;
  /** Omitted when the user cannot edit. */
  onEdit?: (trigger: HTMLElement) => void;
  /** Pages about the row, shown after "Editar" and before "Información". */
  links?: RowLink[];
  /** Opens the read-only details of the row, for every role. */
  onInfo?: (trigger: HTMLElement) => void;
  /**
   * Deactivates an active row or reactivates an inactive one. Always the
   * last item, set apart. Omitted when the user cannot edit.
   */
  onToggleActive?: () => void;
  /** Current state of the row; picks "Dar de baja" or "Dar de alta". */
  active?: boolean;
}

/** Three-dots menu of a table row. */
export function RowActionsMenu({
  label,
  onEdit,
  links = [],
  onInfo,
  onToggleActive,
  active = true,
}: RowActionsMenuProps) {
  const triggerRef = useRef<HTMLButtonElement>(null);
  const openingDialog = useRef(false);

  function openDialog(open: (trigger: HTMLElement) => void) {
    if (!triggerRef.current) return;
    openingDialog.current = true;
    open(triggerRef.current);
  }

  return (
    <DropdownMenu modal={false}>
      <DropdownMenuTrigger asChild>
        <Button
          ref={triggerRef}
          variant="ghost"
          size="icon-sm"
          aria-label={label}
        >
          <EllipsisVerticalIcon aria-hidden="true" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent
        align="end"
        onCloseAutoFocus={(event) => {
          // The dialog takes the focus and gives it back when it closes.
          if (openingDialog.current) event.preventDefault();
          openingDialog.current = false;
        }}
      >
        {onEdit && (
          <DropdownMenuItem onSelect={() => openDialog(onEdit)}>
            <PencilIcon aria-hidden="true" />
            Editar
          </DropdownMenuItem>
        )}
        {links.map(({ label: text, href, icon: Icon }) => (
          <DropdownMenuItem key={href} asChild>
            <Link href={href}>
              <Icon aria-hidden="true" />
              {text}
            </Link>
          </DropdownMenuItem>
        ))}
        {onInfo && (
          <DropdownMenuItem onSelect={() => openDialog(onInfo)}>
            <InfoIcon aria-hidden="true" />
            Información
          </DropdownMenuItem>
        )}
        {onToggleActive && <DropdownMenuSeparator />}
        {onToggleActive &&
          (active ? (
            <DropdownMenuItem variant="destructive" onSelect={onToggleActive}>
              <ArchiveIcon aria-hidden="true" />
              Dar de baja
            </DropdownMenuItem>
          ) : (
            <DropdownMenuItem onSelect={onToggleActive}>
              <ArchiveRestoreIcon aria-hidden="true" />
              Dar de alta
            </DropdownMenuItem>
          ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
