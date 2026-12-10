"use client";

import { NativeSelect } from "@/components/ui/native-select";

const STATUS_FILTERS = {
  "": undefined,
  active: true,
  inactive: false,
} as const;

/** Grammatical gender of the listed noun, for the option labels. */
const LABELS = {
  feminine: { active: "Activas", inactive: "Inactivas" },
  masculine: { active: "Activos", inactive: "Inactivos" },
} as const;

interface StatusFilterProps {
  /** Active and inactive when undefined. */
  value: boolean | undefined;
  onChange: (isActive: boolean | undefined) => void;
  gender: keyof typeof LABELS;
}

/** Status select of a catalog list: all, active or inactive rows. */
export function StatusFilter({ value, onChange, gender }: StatusFilterProps) {
  const labels = LABELS[gender];
  return (
    <div className="w-full sm:w-44">
      <NativeSelect
        className="h-9 bg-card"
        aria-label="Filtrar por estado"
        value={value === undefined ? "" : value ? "active" : "inactive"}
        onChange={(event) =>
          onChange(
            STATUS_FILTERS[event.target.value as keyof typeof STATUS_FILTERS],
          )
        }
      >
        <option value="">Todos los estados</option>
        <option value="active">{labels.active}</option>
        <option value="inactive">{labels.inactive}</option>
      </NativeSelect>
    </div>
  );
}
