import { z } from "zod";

import type { ManagedUser, UpdateUserInput } from "@/lib/api/types";

const PASSWORD_MIN = "La contraseña debe tener al menos 8 caracteres.";

const name = (required: string, tooLong: string) =>
  z.string().trim().min(1, required).max(100, tooLong);

/** The password is never trimmed. When editing, blank keeps the current one. */
export function userFormSchema(mode: "create" | "edit") {
  const password = z
    .string()
    .max(128, "La contraseña no puede superar los 128 caracteres.");
  return z.object({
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
      .pipe(z.string().regex(/^[0-9]{7,8}$/, "El DNI debe tener 7 u 8 dígitos.")),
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
    isActive: z.boolean(),
  });
}

export type UserFormValues = z.infer<ReturnType<typeof userFormSchema>>;

export const USER_FIELDS = [
  "firstName",
  "lastName",
  "dni",
  "username",
  "password",
  "role",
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
    isActive: user?.isActive ?? true,
  };
}

/** Only the fields that differ from the stored user. */
export function changedFields(
  user: ManagedUser,
  values: UserFormValues,
): UpdateUserInput {
  const current = defaultUserValues(user);
  return Object.fromEntries(
    USER_FIELDS.filter((field) => values[field] !== current[field]).map(
      (field) => [field, values[field]],
    ),
  );
}
