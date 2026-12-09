"use client";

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

interface FormDialogProps {
  open: boolean;
  title: string;
  description: string;
  /** Title of the alert shown when saving fails. */
  errorTitle: string;
  error: string | undefined;
  submitting: boolean;
  /** Disables only the save button, e.g. while the form data loads. */
  submitDisabled?: boolean;
  onSubmit: React.FormEventHandler<HTMLFormElement>;
  onClose: () => void;
  /** Called after the dialog closes so the caller can restore the focus. */
  onRestoreFocus: () => void;
  children: React.ReactNode;
}

/** Centered dialog with a form, a save button and a cancel button. */
export function FormDialog({
  open,
  title,
  description,
  errorTitle,
  error,
  submitting,
  submitDisabled = false,
  onSubmit,
  onClose,
  onRestoreFocus,
  children,
}: FormDialogProps) {
  return (
    <Dialog
      open={open}
      onOpenChange={(nextOpen) => {
        if (!nextOpen && !submitting) onClose();
      }}
    >
      <DialogContent
        className="sm:max-w-lg"
        // An accidental click outside would discard the form.
        onInteractOutside={(event) => event.preventDefault()}
        // Escape in an open combobox closes its list, not the dialog.
        onEscapeKeyDown={(event) => {
          const focused = document.activeElement;
          if (
            focused?.getAttribute("role") === "combobox" &&
            focused.getAttribute("aria-expanded") === "true"
          ) {
            event.preventDefault();
          }
        }}
        onCloseAutoFocus={(event) => {
          event.preventDefault();
          onRestoreFocus();
        }}
      >
        <DialogHeader className="border-b pr-12">
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>{description}</DialogDescription>
        </DialogHeader>
        <form
          method="post"
          noValidate
          autoComplete="off"
          className="flex min-h-0 flex-1 flex-col"
          onSubmit={onSubmit}
        >
          <div className="min-h-0 flex-1 overflow-y-auto p-4">{children}</div>
          <DialogFooter className="border-t">
            {error && (
              <Alert variant="destructive">
                <AlertTitle>{errorTitle}</AlertTitle>
                <AlertDescription>{error}</AlertDescription>
              </Alert>
            )}
            <div className="flex justify-end gap-2">
              <Button
                type="button"
                variant="outline"
                size="lg"
                disabled={submitting}
                onClick={onClose}
              >
                Cancelar
              </Button>
              <Button
                type="submit"
                size="lg"
                disabled={submitting || submitDisabled}
              >
                {submitting && (
                  <Spinner aria-hidden="true" role="presentation" />
                )}
                {submitting ? "Guardando…" : "Guardar"}
              </Button>
            </div>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
