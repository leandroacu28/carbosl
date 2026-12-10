import { z } from "zod";

import type {
  CreateUserInput,
  ManagedUser,
  UpdateUserInput,
} from "@/lib/api/types";

export const PROFILE_REQUIRED = "Seleccione un perfil de permisos.";

const PASSWORD_MIN = "La contraseña debe tener al menos 8 caracteres.";

const name = (required: string, tooLong: string) =>
  z.string().trim().min(1, required).max(100, tooLong);

/** The password is never trimmed. When editing, blank keeps the current one. */
export function userFormSchema(mode: "create" | "edit") {
  const password = z
    .string()
    .max(128, "La contraseña no puede superar los 128 caracteres.");
  return (
    z
      .object({
        firstName: name(
          "Ingrese el nombre.",
          "El nombre no puede superar los 100 caracteres.",
        ),
        lastName: name(
          "Ingrese el apellido.",
          "El apellido no puede superar los 100 caracteres.",
        ),
        dni: z
          .string()
          .transform((value) => value.trim().replaceAll(".", ""))
          .pipe(
            z
              .string()
              .regex(/^[0-9]{7,8}$/, "El DNI debe tener 7 u 8 dígitos."),
          ),
        username: z
          .string()
          .trim()
          .toLowerCase()
          .min(1, "Ingrese el usuario.")
          .max(64, "El usuario no puede superar los 64 caracteres.")
          .regex(
            /^[a-z0-9._-]*$/,
            "El usuario solo puede contener letras sin tilde, números, puntos, guiones y guiones bajos.",
          ),
        password:
          mode === "create"
            ? password.min(8, PASSWORD_MIN)
            : password.refine(
                (value) => value === "" || value.length >= 8,
                PASSWORD_MIN,
              ),
        role: z.enum(["MASTER", "ADMIN", "EMPLOYEE"]),
        /** The id as the select holds it; "" when none is chosen. */
        permissionProfileId: z.string(),
        isActive: z.boolean(),
      })
      // Only employees have a profile; for other roles the field is hidden.
      .refine(
        (values) =>
          values.role !== "EMPLOYEE" || values.permissionProfileId !== "",
        { message: PROFILE_REQUIRED, path: ["permissionProfileId"] },
      )
  );
}

export type UserFormValues = z.infer<ReturnType<typeof userFormSchema>>;

export const USER_FIELDS = [
  "firstName",
  "lastName",
  "dni",
  "username",
  "password",
  "role",
  "permissionProfileId",
  "isActive",
] as const satisfies readonly (keyof UserFormValues)[];

export function defaultUserValues(user: ManagedUser | null): UserFormValues {
  return {
    firstName: user?.firstName ?? "",
    lastName: user?.lastName ?? "",
    dni: user?.dni ?? "",
    username: user?.username ?? "",
    password: "",
    role: user?.role ?? "EMPLOYEE",
    permissionProfileId: user?.permissionProfile
      ? String(user.permissionProfile.id)
      : "",
    isActive: user?.isActive ?? true,
  };
}

/** The profile to send: only employees have one. */
function profileOf(values: UserFormValues): number | undefined {
  return values.role === "EMPLOYEE" && values.permissionProfileId !== ""
    ? Number(values.permissionProfileId)
    : undefined;
}

/** Undefined fields are left out of the request body. */
export function createInput(values: UserFormValues): CreateUserInput {
  return { ...values, permissionProfileId: profileOf(values) };
}

/**
 * Only the fields that differ from the stored user. The profile is never sent
 * for MASTER and ADMIN: promoting an employee clears it in the API.
 */
export function changedFields(
  user: ManagedUser,
  values: UserFormValues,
): UpdateUserInput {
  const current = defaultUserValues(user);
  const changes: UpdateUserInput = Object.fromEntries(
    USER_FIELDS.filter(
      (field) =>
        field !== "permissionProfileId" && values[field] !== current[field],
    ).map((field) => [field, values[field]]),
  );
  const profile = profileOf(values);
  if (profile !== undefined && profile !== user.permissionProfile?.id) {
    changes.permissionProfileId = profile;
  }
  return changes;
}
