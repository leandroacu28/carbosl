"use client";

import {
  Field,
  FieldDescription,
  FieldError,
  FieldLabel,
} from "@/components/ui/field";

/** Matches the VARCHAR(1000) column the API validates against. */
export const DETAIL_MAX_LENGTH = 1000;
export const DETAIL_REQUIRED_MESSAGE = "Indique el motivo de la nueva revisión.";

const TEXTAREA =
  "min-h-20 w-full rounded-lg border border-input bg-transparent px-2.5 py-1.5 text-base outline-none placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 aria-invalid:border-destructive aria-invalid:ring-3 aria-invalid:ring-destructive/20 md:text-sm dark:bg-input/30";

/** The error for a detail, or null when it is valid. */
export function detailError(value: string, required: boolean): string | null {
  const trimmed = value.trim();
  if (required && !trimmed) return DETAIL_REQUIRED_MESSAGE;
  if (trimmed.length > DETAIL_MAX_LENGTH) {
    return `El detalle no puede superar los ${DETAIL_MAX_LENGTH} caracteres.`;
  }
  return null;
}

interface RevisionDetailFieldProps {
  id: string;
  value: string;
  onChange: (value: string) => void;
  required?: boolean;
  description: string;
  error?: string;
  className?: string;
}

/** "Detalle" of a revision: why it was created, with a character counter. */
export function RevisionDetailField({
  id,
  value,
  onChange,
  required = false,
  description,
  error,
  className,
}: RevisionDetailFieldProps) {
  const descriptionId = `${id}-description`;
  const counterId = `${id}-counter`;
  const errorId = `${id}-error`;
  return (
    <Field data-invalid={!!error} className={className}>
      <FieldLabel htmlFor={id}>
        Detalle{required && " *"}
      </FieldLabel>
      <textarea
        id={id}
        className={TEXTAREA}
        value={value}
        maxLength={DETAIL_MAX_LENGTH}
        aria-required={required || undefined}
        aria-invalid={!!error}
        aria-describedby={[descriptionId, counterId, error ? errorId : null]
          .filter(Boolean)
          .join(" ")}
        onChange={(event) => onChange(event.target.value)}
      />
      <div className="flex justify-between gap-2">
        <FieldDescription id={descriptionId}>{description}</FieldDescription>
        <span
          id={counterId}
          className="shrink-0 text-sm text-muted-foreground tabular-nums"
        >
          {value.length}/{DETAIL_MAX_LENGTH}
        </span>
      </div>
      {error && <FieldError id={errorId}>{error}</FieldError>}
    </Field>
  );
}
