"use client";

import { ChevronDownIcon, LogOutIcon } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";

import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { ROLE_LABELS } from "@/features/auth/role-labels";
import { api, ApiError, UNAVAILABLE_MESSAGE } from "@/lib/api/client";
import type { User } from "@/lib/api/types";
import { cn } from "@/lib/utils";

export function UserMenu({
  user,
  className,
}: {
  user: User;
  className?: string;
}) {
  const router = useRouter();
  const [loggingOut, setLoggingOut] = useState(false);
  const roleLabel = ROLE_LABELS[user.role];

  async function logout() {
    setLoggingOut(true);
    try {
      await api.logout();
    } catch (error) {
      toast.error(
        error instanceof ApiError ? error.message : UNAVAILABLE_MESSAGE,
      );
      setLoggingOut(false);
      return;
    }
    router.replace("/login");
    router.refresh();
  }

  return (
    <DropdownMenu modal={false}>
      <DropdownMenuTrigger asChild>
        <Button
          variant="ghost"
          className={cn("h-10 gap-2 px-2", className)}
          aria-label={`Menú de usuario: ${user.username}, ${roleLabel}`}
        >
          <Avatar aria-hidden="true">
            <AvatarFallback className="bg-sidebar-accent text-sidebar-accent-foreground">
              {user.username.slice(0, 2).toUpperCase()}
            </AvatarFallback>
          </Avatar>
          <span className="hidden max-w-40 flex-col items-start text-sm leading-tight sm:flex">
            <span className="w-full truncate text-left">{user.username}</span>
            <span className="text-xs font-normal">{roleLabel}</span>
          </span>
          <ChevronDownIcon aria-hidden="true" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-48">
        {/* Small screens only show the avatar in the navbar. */}
        <div className="sm:hidden">
          <DropdownMenuLabel>
            {user.username} · {roleLabel}
          </DropdownMenuLabel>
          <DropdownMenuSeparator />
        </div>
        <DropdownMenuItem disabled={loggingOut} onSelect={logout}>
          <LogOutIcon aria-hidden="true" />
          {loggingOut ? "Cerrando sesión…" : "Cerrar sesión"}
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
