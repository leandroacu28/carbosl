"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { EyeIcon, EyeOffIcon } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { useForm } from "react-hook-form";
import { z } from "zod";

import { Brand } from "@/components/brand";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import {
  Field,
  FieldError,
  FieldGroup,
  FieldLabel,
} from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Spinner } from "@/components/ui/spinner";
import { api, ApiError, UNAVAILABLE_MESSAGE } from "@/lib/api/client";
import { APP_VERSION, DEVELOPER } from "@/lib/app-config";

const loginSchema = z.object({
  username: z
    .string()
    .trim()
    .min(1, "Ingrese su usuario.")
    .max(64, "El usuario no puede superar los 64 caracteres."),
  password: z
    .string()
    .min(1, "Ingrese su contraseña.")
    .max(128, "La contraseña no puede superar los 128 caracteres."),
});

type LoginValues = z.infer<typeof loginSchema>;

interface LoginFormProps {
  /** Destination after login. Must already be sanitized. */
  nextPath: string;
  serviceAvailable?: boolean;
  /** The API rejected the previous session; tell the user why they are here. */
  sessionExpired?: boolean;
}

export function LoginForm({
  nextPath,
  serviceAvailable = true,
  sessionExpired = false,
}: LoginFormProps) {
  const router = useRouter();
  const [showPassword, setShowPassword] = useState(false);
  const [redirecting, setRedirecting] = useState(false);
  const {
    register,
    handleSubmit,
    setError,
    formState: { errors, isSubmitting },
  } = useForm<LoginValues>({
    resolver: zodResolver(loginSchema),
    defaultValues: { username: "", password: "" },
  });
  const busy = isSubmitting || redirecting;

  async function onSubmit(values: LoginValues) {
    try {
      await api.login(values);
    } catch (error) {
      setError("root", {
        message:
          error instanceof ApiError ? error.message : UNAVAILABLE_MESSAGE,
      });
      return;
    }
    setRedirecting(true);
    router.replace(nextPath);
    router.refresh();
  }

  const serverError =
    errors.root?.message ??
    (serviceAvailable ? undefined : "El servidor no está disponible en este momento.");

  return (
    <Card>
      <CardHeader>
        <Brand className="mb-5 gap-3 [&_svg]:size-8 [&>span]:text-2xl [&>span]:font-bold" />
        <CardTitle>
          <h1 className="text-xl font-semibold">Iniciar sesión</h1>
        </CardTitle>
        <CardDescription>Ingrese con su usuario y contraseña.</CardDescription>
      </CardHeader>
      <CardContent>
        {/* method="post" keeps credentials out of the URL before hydration. */}
        <form method="post" noValidate onSubmit={handleSubmit(onSubmit)}>
          <FieldGroup>
            {serverError && (
              <Alert variant="destructive">
                <AlertTitle>No se pudo iniciar sesión</AlertTitle>
                <AlertDescription>{serverError}</AlertDescription>
              </Alert>
            )}
            {!serverError && sessionExpired && (
              <Alert>
                <AlertTitle>Su sesión expiró</AlertTitle>
                <AlertDescription>
                  Ingrese nuevamente para continuar.
                </AlertDescription>
              </Alert>
            )}

            <Field data-invalid={!!errors.username}>
              <FieldLabel htmlFor="username">Usuario</FieldLabel>
              <Input
                id="username"
                className="h-9"
                autoComplete="username"
                autoCapitalize="none"
                spellCheck={false}
                aria-invalid={!!errors.username}
                aria-describedby={
                  errors.username ? "username-error" : undefined
                }
                {...register("username")}
              />
              <FieldError id="username-error" errors={[errors.username]} />
            </Field>

            <Field data-invalid={!!errors.password}>
              <FieldLabel htmlFor="password">Contraseña</FieldLabel>
              <div className="relative">
                <Input
                  id="password"
                  className="h-9 pr-10"
                  type={showPassword ? "text" : "password"}
                  autoComplete="current-password"
                  aria-invalid={!!errors.password}
                  aria-describedby={
                    errors.password ? "password-error" : undefined
                  }
                  {...register("password")}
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
              <FieldError id="password-error" errors={[errors.password]} />
            </Field>

            <Button type="submit" size="lg" disabled={busy}>
              {busy && <Spinner aria-hidden="true" role="presentation" />}
              {busy ? "Ingresando…" : "Ingresar"}
            </Button>
          </FieldGroup>
        </form>
      </CardContent>
      <CardFooter className="justify-center border-t text-xs text-muted-foreground">
        <p>
          Desarrollado por{" "}
          <a
            href={DEVELOPER.url}
            target="_blank"
            rel="noopener noreferrer"
            className="font-medium text-foreground underline-offset-4 hover:underline"
          >
            {DEVELOPER.name}
          </a>{" "}
          · v{APP_VERSION}
        </p>
      </CardFooter>
    </Card>
  );
}
