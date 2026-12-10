"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { ArrowLeftIcon, TriangleAlertIcon } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { useForm, useWatch } from "react-hook-form";
import { toast } from "sonner";
import { z } from "zod";

import { Measure } from "@/components/measure";
import { PageEyebrow } from "@/components/page-eyebrow";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Field, FieldError, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Spinner } from "@/components/ui/spinner";
import { useSessionExpired } from "@/hooks/use-session-expired";
import { api, ApiError, UNAVAILABLE_MESSAGE } from "@/lib/api/client";
import type {
  PermissionLevel,
  PermissionMap,
  PermissionProfile,
  PermissionProfileInput,
  PermissionSection,
} from "@/lib/api/types";
import { cn } from "@/lib/utils";
import {
  countLevels,
  dependencyWarnings,
  LEVEL_LABELS,
  LEVELS,
  SECTION_GROUPS,
  SECTION_LABELS,
  PROFILES_PATH,
  SECTIONS,
  uniformPermissions,
} from "./sections";

/** Same corner as the list's status toasts, so they read as one family. */
const SAVE_TOAST_POSITION = "bottom-right";

/** Same limit as the API (NAME_MAX_LENGTH of the catalog names). */
export const PROFILE_NAME_MAX_LENGTH = 100;

const level = z.enum(["NONE", "READ", "FULL"]);
const schema = z.object({
  name: z
    .string()
    .trim()
    .min(1, "Ingrese el nombre.")
    .max(
      PROFILE_NAME_MAX_LENGTH,
      `El nombre no puede superar los ${PROFILE_NAME_MAX_LENGTH} caracteres.`,
    ),
  permissions: z.object({
    SELECTOR: level,
    PRODUCTS: level,
    SECTORS: level,
    CATEGORIES: level,
    ATTRIBUTES: level,
    TAGS: level,
    USERS: level,
  }),
});

type Values = z.infer<typeof schema>;

/**
 * Colors of each level, shared by the switch, the status strip and the
 * "apply to all" buttons: steel for no access, amber for read only and the
 * brand's refractory orange for full access. Each pair keeps AA contrast.
 */
const LEVEL_TONES: Record<PermissionLevel, { lit: string; light: string }> = {
  NONE: {
    lit: "bg-slate-600 text-white dark:bg-slate-500",
    light: "bg-slate-500",
  },
  READ: { lit: "bg-amber-500 text-amber-950", light: "bg-amber-500" },
  FULL: { lit: "bg-primary text-primary-foreground", light: "bg-primary" },
};

/** The form's cards, as the other "plates" of the app. */
const PLATE = "rounded-xl border border-t-2 border-t-primary bg-card p-4";

/** The status strip reads from most to least access. */
const STRIP_LEVELS: readonly PermissionLevel[] = ["FULL", "READ", "NONE"];

interface PermissionProfileFormProps {
  /** Null to create a profile. */
  profile: PermissionProfile | null;
}

/** Name and section levels of a permission profile, on its own page. */
export function PermissionProfileForm({ profile }: PermissionProfileFormProps) {
  const router = useRouter();
  const handleSessionExpired = useSessionExpired();
  const initial: Values = {
    name: profile?.name ?? "",
    // New profiles grant nothing until each section is chosen.
    permissions: profile
      ? { ...profile.permissions }
      : uniformPermissions("NONE"),
  };
  const {
    control,
    register,
    handleSubmit,
    setError,
    setValue,
    formState: { errors, isSubmitting },
  } = useForm<Values>({
    resolver: zodResolver(schema),
    defaultValues: initial,
  });
  const permissions = useWatch({ control, name: "permissions" });
  const warnings = dependencyWarnings(permissions);
  const counts = countLevels(permissions);
  // Once saved, the form stays locked while the list loads, so a second
  // click cannot send the profile again (a new one would fail as a duplicate).
  const [saved, setSaved] = useState(false);
  const busy = isSubmitting || saved;

  function finish() {
    setSaved(true);
    router.push(PROFILES_PATH);
  }

  function setAll(next: PermissionLevel) {
    for (const section of SECTIONS) {
      setValue(`permissions.${section}`, next, { shouldDirty: true });
    }
  }

  async function onSubmit(values: Values) {
    // With the submit button disabled, Enter in the name field does not
    // submit either; this only covers other ways of submitting.
    if (saved) return;
    const changed = SECTIONS.some(
      (section) => values.permissions[section] !== initial.permissions[section],
    );
    try {
      if (profile) {
        const changes: Partial<PermissionProfileInput> = {
          ...(values.name !== initial.name && { name: values.name }),
          // The API replaces the whole matrix, so it goes complete.
          ...(changed && { permissions: values.permissions }),
        };
        if (Object.keys(changes).length === 0) {
          toast.info("No hay cambios para guardar.", {
            position: SAVE_TOAST_POSITION,
          });
          finish();
          return;
        }
        await api.permissionProfiles.update(profile.id, changes);
      } else {
        await api.permissionProfiles.create({
          name: values.name,
          permissions: values.permissions,
        });
      }
    } catch (error) {
      if (!handleSessionExpired(error)) {
        showError(error);
      }
      return;
    }
    toast.success(
      profile
        ? "Perfil actualizado correctamente."
        : "Perfil creado correctamente.",
      { position: SAVE_TOAST_POSITION },
    );
    finish();
  }

  function showError(error: unknown) {
    if (!(error instanceof ApiError)) {
      setError("root", { message: UNAVAILABLE_MESSAGE });
      return;
    }
    if (error.field === "name") {
      setError("name", { message: error.message }, { shouldFocus: true });
      return;
    }
    setError("root", { message: [error.message, ...error.details].join(" ") });
  }

  return (
    // Centered column: the header and both cards share one width.
    <div className="mx-auto flex w-full max-w-3xl flex-col">
      <Button asChild variant="ghost" className="-ml-2 w-fit">
        <Link href={PROFILES_PATH}>
          <ArrowLeftIcon aria-hidden="true" />
          Perfiles de permisos
        </Link>
      </Button>
      <PageEyebrow
        section={PROFILES_PATH}
        details={[profile ? "Editar" : "Nuevo"]}
        className="mt-3"
      />
      {/* The saved name, not the field: it changes only once saved. */}
      <h1 className="text-2xl font-semibold tracking-tight">
        {profile ? profile.name : "Nuevo perfil"}
      </h1>
      <p className="text-sm text-muted-foreground">
        {profile
          ? "Modifique el nombre y los accesos de este perfil."
          : "Elija un nombre y el acceso a cada sección."}
      </p>

      <form
        noValidate
        onSubmit={handleSubmit(onSubmit)}
        className="mt-4 flex flex-col gap-6"
      >
        <section className={PLATE}>
          <Field data-invalid={!!errors.name}>
            <FieldLabel htmlFor="profile-name">Nombre</FieldLabel>
            <Input
              id="profile-name"
              className="h-9"
              autoComplete="off"
              placeholder="Ej.: Asesor técnico"
              maxLength={PROFILE_NAME_MAX_LENGTH}
              aria-required
              aria-invalid={!!errors.name}
              aria-describedby={errors.name ? "profile-name-error" : undefined}
              {...register("name")}
            />
            <FieldError id="profile-name-error" errors={[errors.name]} />
          </Field>
        </section>

        <section
          aria-labelledby="profile-access-title"
          className={cn(PLATE, "flex flex-col gap-4")}
        >
          <div className="flex flex-col gap-3 border-b pb-3">
            <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-2">
              <h2 id="profile-access-title" className="font-semibold">
                Accesos
              </h2>
              {/*
                Plain text, not a live region: it changes on every click, and
                the checked radio already tells what changed. The warnings
                below are the status that matters.
              */}
              <p
                data-slot="level-counts"
                className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-muted-foreground"
              >
                {STRIP_LEVELS.map((option, index) => (
                  <span key={option} className="flex items-center gap-1.5">
                    {index > 0 && <span aria-hidden="true">{" · "}</span>}
                    <LevelLight level={option} />
                    <Measure
                      value={counts[option]}
                      className="text-foreground"
                    />{" "}
                    {LEVEL_LABELS[option]}
                  </span>
                ))}
              </p>
            </div>
            <div
              role="group"
              aria-label="Aplicar a todas las secciones"
              className="flex flex-wrap items-center gap-2 text-sm"
            >
              <span aria-hidden="true" className="text-muted-foreground">
                Aplicar a todas:
              </span>
              {LEVELS.map((option) => (
                <Button
                  key={option}
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => setAll(option)}
                >
                  <LevelLight level={option} />
                  {LEVEL_LABELS[option]}
                </Button>
              ))}
            </div>
          </div>

          {SECTION_GROUPS.map((group) => (
            <div
              key={group.id}
              role="group"
              aria-labelledby={`profile-group-${group.id}`}
              className="flex flex-col"
            >
              <h3
                id={`profile-group-${group.id}`}
                className="mb-1 flex items-center gap-2 font-mono text-[11px] leading-none tracking-[0.18em] text-muted-foreground uppercase"
              >
                <span
                  aria-hidden="true"
                  className="h-[3px] w-3 shrink-0 bg-primary"
                />
                {group.title}
              </h3>
              {group.sections.map((section) => (
                <SectionRow
                  key={section}
                  section={section}
                  value={permissions[section]}
                  register={register}
                />
              ))}
            </div>
          ))}

          {warnings.length > 0 && (
            <Alert role="status">
              <TriangleAlertIcon aria-hidden="true" />
              <AlertTitle>Revise los accesos relacionados</AlertTitle>
              <AlertDescription>
                <ul className="flex flex-col gap-1">
                  {warnings.map((warning) => (
                    <li key={warning}>{warning}</li>
                  ))}
                </ul>
              </AlertDescription>
            </Alert>
          )}
        </section>

        {errors.root?.message && (
          <Alert variant="destructive">
            <AlertTitle>No se pudo guardar el perfil</AlertTitle>
            <AlertDescription>{errors.root.message}</AlertDescription>
          </Alert>
        )}

        <div className="flex flex-wrap justify-end gap-2">
          <Button asChild variant="outline" size="lg">
            <Link href={PROFILES_PATH}>Cancelar</Link>
          </Button>
          <Button type="submit" size="lg" disabled={busy}>
            {busy && <Spinner aria-hidden="true" role="presentation" />}
            Guardar
          </Button>
        </div>
      </form>
    </div>
  );
}

/** Small square "indicator light" in the color of a level. */
function LevelLight({
  level,
  className,
}: {
  level: PermissionLevel;
  className?: string;
}) {
  return (
    <span
      aria-hidden="true"
      className={cn("size-2 shrink-0", LEVEL_TONES[level].light, className)}
    />
  );
}

/**
 * One section as a three-position panel switch. Underneath it is a native
 * radio group: the radios are visually hidden but focusable, so Tab reaches
 * the checked one and the arrow keys move between positions, as with any
 * radio group; each segment is the radio's label, so clicking it selects.
 */
function SectionRow({
  section,
  value,
  register,
}: {
  section: PermissionSection;
  value: PermissionMap[PermissionSection];
  register: ReturnType<typeof useForm<Values>>["register"];
}) {
  // Names are set directly on the group and on each radio, so the value
  // ("NONE", "READ", "FULL") never becomes the name.
  return (
    <div
      role="radiogroup"
      aria-label={SECTION_LABELS[section]}
      className="grid items-center gap-x-4 gap-y-1.5 border-b py-2.5 last:border-b-0 sm:grid-cols-[minmax(8rem,1fr)_auto]"
    >
      <span aria-hidden="true" className="font-medium">
        {SECTION_LABELS[section]}
      </span>
      <div className="flex divide-x overflow-hidden rounded-md border bg-muted/40 text-sm">
        {LEVELS.map((option) => {
          const id = `profile-${section}-${option}`;
          const lit = value === option;
          return (
            <label
              key={option}
              htmlFor={id}
              className={cn(
                "relative flex flex-1 cursor-pointer items-center justify-center gap-1.5 px-3 py-1.5 whitespace-nowrap transition-colors select-none sm:w-28 sm:flex-none",
                // The focus ring is drawn inside, so the rounded block does
                // not clip it.
                "has-focus-visible:z-10 has-focus-visible:ring-3 has-focus-visible:ring-ring/50 has-focus-visible:ring-inset",
                lit
                  ? cn(LEVEL_TONES[option].lit, "font-medium")
                  : "text-muted-foreground hover:bg-muted hover:text-foreground",
              )}
            >
              <input
                id={id}
                type="radio"
                className="sr-only"
                value={option}
                aria-label={LEVEL_LABELS[option]}
                {...register(`permissions.${section}`)}
              />
              {lit && (
                <span
                  aria-hidden="true"
                  className="size-1.5 shrink-0 bg-current opacity-80"
                />
              )}
              <span aria-hidden="true">{LEVEL_LABELS[option]}</span>
            </label>
          );
        })}
      </div>
    </div>
  );
}
