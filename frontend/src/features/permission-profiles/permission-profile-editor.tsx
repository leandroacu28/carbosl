"use client";

import Link from "next/link";
import { useCallback } from "react";

import { ListSkeleton } from "@/components/list/list-parts";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { useResource } from "@/hooks/use-resource";
import { api, ApiError, UNAVAILABLE_MESSAGE } from "@/lib/api/client";
import { PermissionProfileForm } from "./permission-profile-form";
import { PROFILES_PATH } from "./sections";

type PermissionProfileEditorProps =
  | { mode: "create" }
  | { mode: "edit"; profileId: number };

/** Page body of /nuevo and /[id]/editar; editing loads the profile first. */
export function PermissionProfileEditor(props: PermissionProfileEditorProps) {
  const profileId = props.mode === "edit" ? props.profileId : null;
  const loadProfile = useCallback(
    (signal: AbortSignal) =>
      api.permissionProfiles.get(profileId as number, signal),
    [profileId],
  );
  const profile = useResource(profileId === null ? null : loadProfile);

  if (profileId === null) {
    return <PermissionProfileForm profile={null} />;
  }
  if (profile.error instanceof ApiError && profile.error.status === 404) {
    return <ProfileNotFound />;
  }
  if (profile.error) {
    return (
      <Alert variant="destructive">
        <AlertTitle>No se pudo cargar el perfil</AlertTitle>
        <AlertDescription>
          {profile.error instanceof ApiError
            ? profile.error.message
            : UNAVAILABLE_MESSAGE}
        </AlertDescription>
        <Button
          type="button"
          variant="outline"
          className="mt-2 w-fit text-foreground"
          onClick={profile.reload}
        >
          Reintentar
        </Button>
      </Alert>
    );
  }
  if (!profile.value) {
    return <ListSkeleton label="Cargando perfil…" />;
  }
  return <PermissionProfileForm key={profile.value.id} profile={profile.value} />;
}

/** A profile that does not exist; retrying would not change that. */
function ProfileNotFound() {
  return (
    <Alert>
      <AlertTitle>El perfil no existe</AlertTitle>
      <AlertDescription>Puede que el enlace sea incorrecto.</AlertDescription>
      <Button asChild variant="outline" className="mt-2 w-fit">
        <Link href={PROFILES_PATH}>Ver perfiles</Link>
      </Button>
    </Alert>
  );
}
