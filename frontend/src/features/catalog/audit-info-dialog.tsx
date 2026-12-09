"use client";

import { useState } from "react";

import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Spinner } from "@/components/ui/spinner";
import { useResource } from "@/hooks/use-resource";
import { ApiError, UNAVAILABLE_MESSAGE } from "@/lib/api/client";
import type { AuditUser } from "@/lib/api/types";
import { displayName, formatDateTime } from "@/lib/format";

/** Who created a catalog record and who last edited it. */
export interface AuditInfo {
  creator: AuditUser | null;
  /** Null until the first edit. */
  updater: AuditUser | null;
  createdAt: string;
  updatedAt: string;
}

interface AuditInfoDialogProps {
  title: string;
  description: React.ReactNode;
  /**
   * Loads the audit of the record. Only the first function is used, so the
   * caller keys the dialog by record instead of memoizing it.
   */
  load: (signal: AbortSignal) => Promise<AuditInfo>;
  open: boolean;
  onClose: () => void;
  onRestoreFocus: () => void;
}

/**
 * Read-only audit of a catalog record: who created it and who last edited it.
 * The names are loaded when it opens, so the lists stay small.
 */
export function AuditInfoDialog({
  title,
  description,
  load,
  open,
  onClose,
  onRestoreFocus,
}: AuditInfoDialogProps) {
  // A new function each render would restart the request.
  const [initialLoad] = useState(() => load);
  const detail = useResource(initialLoad);
  const error = detail.error
    ? detail.error instanceof ApiError
      ? detail.error.message
      : UNAVAILABLE_MESSAGE
    : null;

  return (
    <Dialog
      open={open}
      onOpenChange={(nextOpen) => {
        if (!nextOpen) onClose();
      }}
    >
      <DialogContent
        className="sm:max-w-md"
        onCloseAutoFocus={(event) => {
          event.preventDefault();
          onRestoreFocus();
        }}
      >
        <DialogHeader className="border-b pr-12">
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>{description}</DialogDescription>
        </DialogHeader>
        <div className="min-h-0 flex-1 overflow-y-auto p-4">
          {detail.value && (
            <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-3 text-sm">
              <Entry term="Creado por">
                {audit(detail.value.creator, detail.value.createdAt)}
              </Entry>
              <Entry term="Última modificación">
                {detail.value.updater
                  ? audit(detail.value.updater, detail.value.updatedAt)
                  : "Sin modificaciones"}
              </Entry>
            </dl>
          )}
          {!detail.value && !error && (
            <p
              role="status"
              className="mt-4 flex items-center gap-2 text-sm text-muted-foreground"
            >
              <Spinner aria-hidden="true" role="presentation" />
              Cargando información…
            </p>
          )}
          {error && (
            <Alert variant="destructive" className="mt-4">
              <AlertTitle>No se pudo cargar la información</AlertTitle>
              <AlertDescription>{error}</AlertDescription>
              <Button
                type="button"
                variant="outline"
                className="mt-2 w-fit text-foreground"
                onClick={detail.reload}
              >
                Reintentar
              </Button>
            </Alert>
          )}
        </div>
        <DialogFooter className="border-t">
          <div className="flex justify-end">
            <Button type="button" variant="outline" size="lg" onClick={onClose}>
              Cerrar
            </Button>
          </div>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/**
 * "Ana Pérez · 02/12/2026, 08:30". Records loaded by a migration or seed
 * have no recorded creator.
 */
function audit(user: AuditUser | null, date: string): string {
  const when = formatDateTime(date);
  return `${user ? displayName(user) : "Sin registro"} · ${when}`;
}

function Entry({
  term,
  children,
}: {
  term: string;
  children: React.ReactNode;
}) {
  return (
    <>
      <dt className="font-medium text-muted-foreground">{term}</dt>
      <dd className="min-w-0 break-words">{children}</dd>
    </>
  );
}
