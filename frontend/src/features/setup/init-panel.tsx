"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { toast } from "sonner";

import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Spinner } from "@/components/ui/spinner";
import { api, ApiError, UNAVAILABLE_MESSAGE } from "@/lib/api/client";

type State =
  | { kind: "loading" }
  | { kind: "error"; message: string }
  | { kind: "ready"; masterUsername: string };

const messageOf = (error: unknown) =>
  error instanceof ApiError ? error.message : UNAVAILABLE_MESSAGE;

export function InitPanel() {
  const router = useRouter();
  const [state, setState] = useState<State>({ kind: "loading" });
  const [attempt, setAttempt] = useState(0);
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    api.setupStatus().then(
      (status) => {
        if (!active) return;
        if (status.initialized) {
          router.replace("/login");
        } else {
          setState({
            kind: "ready",
            masterUsername: status.masterUsername ?? "",
          });
        }
      },
      (error: unknown) => {
        if (active) setState({ kind: "error", message: messageOf(error) });
      },
    );
    return () => {
      active = false;
    };
  }, [attempt, router]);

  function reload() {
    setState({ kind: "loading" });
    setAttempt((value) => value + 1);
  }

  async function initialize() {
    setSubmitting(true);
    setSubmitError(null);
    try {
      await api.initialize();
      toast.success("Sistema inicializado. Ya puede iniciar sesión.");
      router.replace("/login");
    } catch (error) {
      setSubmitError(messageOf(error));
      setSubmitting(false);
      // Another client may have initialized the system in the meantime.
      if (error instanceof ApiError && error.status === 409) reload();
    }
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>
          <h1 className="text-xl font-semibold">Inicialización del sistema</h1>
        </CardTitle>
        <CardDescription>
          Este paso se realiza una sola vez y crea el usuario maestro.
        </CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        {state.kind === "loading" && (
          <p
            role="status"
            className="flex items-center gap-2 text-muted-foreground"
          >
            <Spinner aria-hidden="true" role="presentation" />
            Consultando el estado del sistema…
          </p>
        )}

        {state.kind === "error" && (
          <>
            <Alert variant="destructive">
              <AlertTitle>No se pudo consultar el estado del sistema</AlertTitle>
              <AlertDescription>{state.message}</AlertDescription>
            </Alert>
            <Button size="lg" variant="outline" onClick={reload}>
              Reintentar
            </Button>
          </>
        )}

        {state.kind === "ready" && (
          <>
            <dl className="rounded-lg border bg-muted/50 px-4 py-3">
              <dt className="text-muted-foreground">Usuario maestro</dt>
              <dd className="font-mono text-base font-medium">
                {state.masterUsername}
              </dd>
            </dl>
            <p className="text-muted-foreground">
              La contraseña es la definida en la configuración del servidor.
            </p>
            {submitError && (
              <Alert variant="destructive">
                <AlertTitle>No se pudo inicializar el sistema</AlertTitle>
                <AlertDescription>{submitError}</AlertDescription>
              </Alert>
            )}
            <Button size="lg" disabled={submitting} onClick={initialize}>
              {submitting && <Spinner aria-hidden="true" role="presentation" />}
              {submitting ? "Inicializando…" : "Inicializar sistema"}
            </Button>
          </>
        )}
      </CardContent>
    </Card>
  );
}
