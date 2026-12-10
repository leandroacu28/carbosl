"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

import {
  HOME_ENTRY,
  isWithin,
  NAV_GROUPS,
  type NavEntry,
} from "@/components/navigation";
import { TermiaLogo } from "@/components/termia-logo";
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
import type { SessionUser } from "@/lib/api/types";

function NavItem({ href, label, icon: Icon }: NavEntry) {
  const pathname = usePathname();
  const { setOpenMobile } = useSidebar();
  const active = isWithin(pathname, href);

  return (
    <SidebarMenuItem>
      <SidebarMenuButton
        asChild
        isActive={active}
        // An orange bar and icon mark the current section.
        className="relative before:absolute before:inset-y-1.5 before:left-0 before:w-[3px] before:rounded-full before:bg-sidebar-primary before:opacity-0 data-active:before:opacity-100 data-active:[&>svg]:text-sidebar-primary"
      >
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

function NavGroup({
  id,
  title,
  items,
}: {
  id: string;
  title: string;
  items: readonly NavEntry[];
}) {
  // A heading without links would lead nowhere.
  if (items.length === 0) return null;
  return (
    <SidebarGroup>
      {/* The default label color is too faint on this background. */}
      <SidebarGroupLabel id={id} className="text-sidebar-foreground">
        {title}
      </SidebarGroupLabel>
      <SidebarGroupContent>
        <SidebarMenu aria-labelledby={id}>
          {items.map((item) => (
            <NavItem key={item.href} {...item} />
          ))}
        </SidebarMenu>
      </SidebarGroupContent>
    </SidebarGroup>
  );
}

export function AppSidebar({ user }: { user: SessionUser }) {
  return (
    <Sidebar className="border-sidebar-border">
      <SidebarHeader className="h-14 justify-center border-b border-sidebar-border px-4">
        <TermiaLogo className="text-2xl" />
      </SidebarHeader>
      <SidebarContent>
        <nav aria-label="Principal" className="flex flex-col">
          <SidebarGroup>
            <SidebarGroupContent>
              <SidebarMenu>
                <NavItem {...HOME_ENTRY} />
              </SidebarMenu>
            </SidebarGroupContent>
          </SidebarGroup>
          {NAV_GROUPS.map((group) => (
            <NavGroup
              key={group.id}
              id={`sidebar-${group.id}`}
              title={group.title}
              items={group.entries.filter((entry) => entry.visible(user))}
            />
          ))}
        </nav>
      </SidebarContent>
    </Sidebar>
  );
}
