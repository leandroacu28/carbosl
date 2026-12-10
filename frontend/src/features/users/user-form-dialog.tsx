"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { EyeIcon, EyeOffIcon } from "lucide-react";
import { useState } from "react";
import { useForm, useWatch } from "react-hook-form";
import { toast } from "sonner";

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
import {
  Field,
  FieldDescription,
  FieldError,
  FieldGroup,
  FieldLabel,
} from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/ui/native-select";
import { Spinner } from "@/components/ui/spinner";
import { ROLE_LABELS } from "@/features/auth/role-labels";
import { useSessionExpired } from "@/hooks/use-session-expired";
import { api, ApiError, UNAVAILABLE_MESSAGE } from "@/lib/api/client";
import type { ManagedUser, UserPermissionProfile } from "@/lib/api/types";
import { assignableRoles, isSelf, type UserActor } from "./permissions";
import { useAssignableProfiles } from "./use-assignable-profiles";
import {
  changedFields,
  createInput,
  defaultUserValues,
  USER_FIELDS,
  userFormSchema,
  type UserFormValues,
} from "./user-form-values";

interface UserFormDialogProps {
  actor: UserActor;
  /** The user to edit, or null to create one. */
  user: ManagedUser | null;
  open: boolean;
  onClose: () => void;
  onSaved: (user: ManagedUser) => void;
  /** Called after the dialog closes so the caller can restore the focus. */
  onRestoreFocus: () => void;
}

export function UserFormDialog({
  actor,
  user,
  open,
  onClose,
  onSaved,
  onRestoreFocus,
}: UserFormDialogProps) {
  const [showPassword, setShowPassword] = useState(false);
  const handleSessionExpired = useSessionExpired();
  const {
    register,
    handleSubmit,
    setError,
    control: formControl,
    formState: { errors, isSubmitting },
  } = useForm<UserFormValues>({
    resolver: zodResolver(userFormSchema(user ? "edit" : "create")),
    defaultValues: defaultUserValues(user),
  });
  const self = user !== null && isSelf(actor, user);
  // The own profile is locked, so there is nothing to choose from.
  const profiles = useAssignableProfiles(!self);
  // The own role is locked, so it stays the stored one.
  const showsProfile =
    useWatch({ control: formControl, name: "role" }) === "EMPLOYEE";

  async function onSubmit(values: UserFormValues) {
    let saved: ManagedUser;
    try {
      if (user) {
        const changes = changedFields(user, values);
        if (Object.keys(changes).length === 0) {
          toast.info("No hay cambios para guardar.");
          onClose();
          return;
        }
        saved = await api.users.update(user.id, changes);
      } else {
        saved = await api.users.create(createInput(values));
      }
    } catch (error) {
      if (!handleSessionExpired(error)) {
        showError(error);
      }
      return;
    }
    toast.success(
      user
        ? "Usuario actualizado correctamente."
        : "Usuario creado correctamente.",
    );
    onSaved(saved);
  }

  function showError(error: unknown) {
    if (!(error instanceof ApiError)) {
      setError("root", { message: UNAVAILABLE_MESSAGE });
      return;
    }
    const field = USER_FIELDS.find((name) => name === error.field);
    const profileRejected =
      field === "permissionProfileId" &&
      (error.status === 400 || error.status === 403);
    if (field && (error.status === 409 || profileRejected)) {
      setError(field, { message: error.message }, { shouldFocus: true });
      return;
    }
    setError("root", { message: [error.message, ...error.details].join(" ") });
  }

  /** Props shared by every registered control. */
  function control(name: keyof UserFormValues, hintId?: string) {
    const describedBy = [hintId, errors[name] && `user-${name}-error`]
      .filter(Boolean)
      .join(" ");
    return {
      id: `user-${name}`,
      "aria-invalid": !!errors[name],
      "aria-describedby": describedBy || undefined,
      ...register(name),
    };
  }

  function textField(
    name: "firstName" | "lastName" | "dni" | "username",
    label: string,
    props: React.ComponentProps<typeof Input> = {},
    hintId?: string,
  ) {
    return (
      <Field data-invalid={!!errors[name]}>
        <FieldLabel htmlFor={`user-${name}`}>{label}</FieldLabel>
        <Input
          className="h-9 read-only:bg-muted"
          autoComplete="off"
          {...props}
          {...control(name, hintId)}
        />
        <FieldError id={`user-${name}-error`} errors={[errors[name]]} />
      </Field>
    );
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(nextOpen) => {
        if (!nextOpen && !isSubmitting) onClose();
      }}
    >
      <DialogContent
        className="sm:max-w-2xl"
        // An accidental click outside would discard the form.
        onInteractOutside={(event) => event.preventDefault()}
        onCloseAutoFocus={(event) => {
          event.preventDefault();
          onRestoreFocus();
        }}
      >
        <DialogHeader className="border-b pr-12">
          <DialogTitle>{user ? "Editar usuario" : "Nuevo usuario"}</DialogTitle>
          <DialogDescription>
            {user
              ? `Modifique los datos de ${user.username}.`
              : "Complete los datos del nuevo usuario."}
          </DialogDescription>
        </DialogHeader>
        {/* method="post" keeps credentials out of the URL before hydration. */}
        <form
          method="post"
          noValidate
          autoComplete="off"
          className="flex min-h-0 flex-1 flex-col"
          onSubmit={handleSubmit(onSubmit)}
        >
          <div className="min-h-0 flex-1 overflow-y-auto p-4">
            <FieldGroup className="grid items-start sm:grid-cols-2">
              {textField("firstName", "Nombre", { placeholder: "Ej.: Juan" })}
              {textField("lastName", "Apellido", { placeholder: "Ej.: Pérez" })}
              {textField("dni", "DNI", {
                inputMode: "numeric",
                placeholder: "Ej.: 30123456",
              })}
              {textField(
                "username",
                "Usuario",
                {
                  autoCapitalize: "none",
                  spellCheck: false,
                  readOnly: self,
                  placeholder: "Ej.: jperez",
                },
                self ? "user-self-hint" : undefined,
              )}

              <Field data-invalid={!!errors.password}>
                <FieldLabel htmlFor="user-password">Contraseña</FieldLabel>
                <div className="relative">
                  <Input
                    className="h-9 pr-10"
                    type={showPassword ? "text" : "password"}
                    autoComplete="new-password"
                    placeholder={
                      user ? "Nueva contraseña" : "Ingrese una contraseña"
                    }
                    {...control("password", "user-password-hint")}
                  />
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon-sm"
                    className="absolute inset-y-0 right-1 my-auto"
                    aria-label={
                      showPassword ? "Ocultar contraseña" : "Mostrar contraseña"
                    }
                    onClick={() => setShowPassword((value) => !value)}
                  >
                    {showPassword ? (
                      <EyeOffIcon aria-hidden="true" />
                    ) : (
                      <EyeIcon aria-hidden="true" />
                    )}
                  </Button>
                </div>
                <FieldDescription id="user-password-hint">
                  {user
                    ? "Déjela en blanco para conservar la actual. Mínimo 8 caracteres."
                    : "Mínimo 8 caracteres."}
                </FieldDescription>
                <FieldError
                  id="user-password-error"
                  errors={[errors.password]}
                />
              </Field>

              <Field data-invalid={!!errors.role}>
                <FieldLabel htmlFor="user-role">Rol</FieldLabel>
                {self ? (
                  <Input
                    id="user-role"
                    className="h-9 bg-muted"
                    readOnly
                    value={ROLE_LABELS[user.role]}
                    aria-describedby="user-self-hint"
                  />
                ) : (
                  <NativeSelect className="h-9" {...control("role")}>
                    {assignableRoles(actor).map((role) => (
                      <option key={role} value={role}>
                        {ROLE_LABELS[role]}
                      </option>
                    ))}
                  </NativeSelect>
                )}
                <FieldError id="user-role-error" errors={[errors.role]} />
              </Field>

              {showsProfile && (
                <ProfileField
                  user={user}
                  self={self}
                  profiles={profiles}
                  error={errors.permissionProfileId}
                  control={control("permissionProfileId")}
                />
              )}

              {self && (
                <FieldDescription id="user-self-hint" className="sm:col-span-2">
                  No puede modificar su propio usuario, rol, estado ni perfil de
                  permisos.
                </FieldDescription>
              )}

              {/* New users are always active. */}
              {user && !self && (
                <Field orientation="horizontal" className="sm:col-span-2">
                  <input
                    type="checkbox"
                    className="size-4 shrink-0 accent-primary outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
                    {...control("isActive", "user-isActive-hint")}
                  />
                  <FieldLabel htmlFor="user-isActive">Activo</FieldLabel>
                  <FieldDescription id="user-isActive-hint">
                    Un usuario inactivo no puede ingresar.
                  </FieldDescription>
                </Field>
              )}
            </FieldGroup>
          </div>

          <DialogFooter className="border-t">
            {errors.root && (
              <Alert variant="destructive">
                <AlertTitle>No se pudo guardar el usuario</AlertTitle>
                <AlertDescription>{errors.root.message}</AlertDescription>
              </Alert>
            )}
            <div className="flex justify-end gap-2">
              <Button
                type="button"
                variant="outline"
                size="lg"
                disabled={isSubmitting}
                onClick={onClose}
              >
                Cancelar
              </Button>
              <Button type="submit" size="lg" disabled={isSubmitting}>
                {isSubmitting && (
                  <Spinner aria-hidden="true" role="presentation" />
                )}
                {isSubmitting ? "Guardando…" : "Guardar"}
              </Button>
            </div>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

const NO_PROFILE = "Sin perfil";

/** "Ventas", or "Ventas (inactivo)" for a profile that grants nothing. */
function profileLabel(profile: UserPermissionProfile): string {
  return profile.isActive ? profile.name : `${profile.name} (inactivo)`;
}

interface ProfileFieldProps {
  user: ManagedUser | null;
  /** The own profile is locked, like the role and the status. */
  self: boolean;
  profiles: ReturnType<typeof useAssignableProfiles>;
  error: { message?: string } | undefined;
  control: React.ComponentProps<"select">;
}

function ProfileField({
  user,
  self,
  profiles,
  error,
  control,
}: ProfileFieldProps) {
  const current = user?.permissionProfile ?? null;
  const assignable = profiles.value;
  // Only an EMPLOYEE actor gets a partial list: the profiles within its own
  // levels. A stronger current profile is shown, not offered to change.
  const stronger =
    current !== null &&
    current.isActive &&
    assignable !== null &&
    !assignable.some((profile) => profile.id === current.id);

  if (self || stronger) {
    const hintId = self ? "user-self-hint" : "user-permissionProfileId-hint";
    const errorId = error ? "user-permissionProfileId-error" : undefined;
    return (
      <Field data-invalid={!!error}>
        <FieldLabel htmlFor="user-permissionProfileId">
          Perfil de permisos
        </FieldLabel>
        <Input
          id="user-permissionProfileId"
          className="h-9 bg-muted"
          readOnly
          value={current ? profileLabel(current) : NO_PROFILE}
          aria-invalid={!!error}
          aria-describedby={[hintId, errorId].filter(Boolean).join(" ")}
        />
        {!self && (
          <FieldDescription id="user-permissionProfileId-hint">
            Este perfil tiene permisos que usted no tiene, por lo que no puede
            cambiarlo.
          </FieldDescription>
        )}
        <FieldError id="user-permissionProfileId-error" errors={[error]} />
      </Field>
    );
  }

  // The current profile is listed from the start so the select is never
  // blank; an inactive one is never assignable, so it stays listed apart.
  const listed = assignable?.some((profile) => profile.id === current?.id);
  const options = [
    ...(current && !listed
      ? [{ id: current.id, name: profileLabel(current) }]
      : []),
    ...(assignable ?? []),
  ];
  const loadFailed = profiles.error !== null && assignable === null;

  return (
    <Field data-invalid={!!error}>
      <FieldLabel htmlFor="user-permissionProfileId">
        Perfil de permisos
      </FieldLabel>
      <NativeSelect className="h-9" aria-busy={profiles.loading} {...control}>
        <option value="">Seleccione un perfil</option>
        {options.map((profile) => (
          <option key={profile.id} value={String(profile.id)}>
            {profile.name}
          </option>
        ))}
        {profiles.loading && <option disabled>Cargando perfiles…</option>}
      </NativeSelect>
      {current && !current.isActive && (
        <FieldDescription>
          El perfil actual está inactivo. Elija uno activo para reactivar al
          empleado o cambiarle el perfil.
        </FieldDescription>
      )}
      {loadFailed && (
        <FieldDescription role="alert" className="text-destructive">
          No se pudieron cargar los perfiles de permisos.{" "}
          <Button
            type="button"
            variant="link"
            className="h-auto p-0"
            onClick={profiles.reload}
          >
            Reintentar
          </Button>
        </FieldDescription>
      )}
      <FieldError id="user-permissionProfileId-error" errors={[error]} />
    </Field>
  );
}
