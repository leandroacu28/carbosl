"use client";

import {
  HouseIcon,
  LayersIcon,
  ListFilterIcon,
  PackageIcon,
  type LucideIcon,
  SlidersHorizontalIcon,
  TagIcon,
  TagsIcon,
  UsersIcon,
} from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";

import { Brand } from "@/components/brand";
import {
  Sidebar,
  SidebarContent,
  SidebarGroup,
  SidebarGroupContent,
  SidebarGroupLabel,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  useSidebar,
} from "@/components/ui/sidebar";
import { canManageUsers } from "@/features/users/permissions";
import type { User } from "@/lib/api/types";

interface NavItemProps {
  href: string;
  label: string;
  icon: LucideIcon;
}

function NavItem({ href, label, icon: Icon }: NavItemProps) {
  const pathname = usePathname();
  const { setOpenMobile } = useSidebar();
  const active = pathname === href || pathname.startsWith(`${href}/`);

  return (
    <SidebarMenuItem>
      <SidebarMenuButton asChild isActive={active}>
        <Link
          href={href}
          aria-current={active ? "page" : undefined}
          onClick={() => setOpenMobile(false)}
        >
          <Icon aria-hidden="true" />
          <span>{label}</span>
        </Link>
      </SidebarMenuButton>
    </SidebarMenuItem>
  );
}

export function AppSidebar({ user }: { user: User }) {
  return (
    <Sidebar className="border-sidebar-border">
      <SidebarHeader className="h-14 justify-center border-b border-sidebar-border px-4">
        <Brand className="[&_svg]:text-current!" />
      </SidebarHeader>
      <SidebarContent>
        <nav aria-label="Principal" className="flex flex-col">
          <SidebarGroup>
            <SidebarGroupContent>
              <SidebarMenu>
                <NavItem href="/dashboard" label="Inicio" icon={HouseIcon} />
              </SidebarMenu>
            </SidebarGroupContent>
          </SidebarGroup>
          <SidebarGroup>
            {/* The default label color is too faint on this background. */}
            <SidebarGroupLabel
              id="sidebar-catalog"
              className="text-sidebar-foreground"
            >
              Catálogo
            </SidebarGroupLabel>
            <SidebarGroupContent>
              <SidebarMenu aria-labelledby="sidebar-catalog">
                <NavItem
                  href="/catalogo/selector"
                  label="Selector"
                  icon={ListFilterIcon}
                />
                <NavItem
                  href="/catalogo/productos"
                  label="Productos"
                  icon={PackageIcon}
                />
                <NavItem
                  href="/catalogo/sectores"
                  label="Sectores"
                  icon={LayersIcon}
                />
                <NavItem
                  href="/catalogo/categorias"
                  label="Categorías"
                  icon={TagsIcon}
                />
                <NavItem
                  href="/catalogo/atributos"
                  label="Atributos"
                  icon={SlidersHorizontalIcon}
                />
                <NavItem
                  href="/catalogo/etiquetas"
                  label="Etiquetas"
                  icon={TagIcon}
                />
              </SidebarMenu>
            </SidebarGroupContent>
          </SidebarGroup>
          {canManageUsers(user.role) && (
            <SidebarGroup>
              {/* The default label color is too faint on this background. */}
              <SidebarGroupLabel
                id="sidebar-settings"
                className="text-sidebar-foreground"
              >
                Configuraciones
              </SidebarGroupLabel>
              <SidebarGroupContent>
                <SidebarMenu aria-labelledby="sidebar-settings">
                  <NavItem
                    href="/configuraciones/usuarios"
                    label="Usuarios"
                    icon={UsersIcon}
                  />
                </SidebarMenu>
              </SidebarGroupContent>
            </SidebarGroup>
          )}
        </nav>
      </SidebarContent>
    </Sidebar>
  );
}
