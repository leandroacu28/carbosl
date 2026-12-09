import { redirect } from "next/navigation";

import { AppSidebar } from "@/components/app-sidebar";
import { ServiceUnavailable } from "@/components/service-unavailable";
import { ThemeToggle } from "@/components/theme-toggle";
import { Separator } from "@/components/ui/separator";
import {
  SidebarInset,
  SidebarProvider,
  SidebarTrigger,
} from "@/components/ui/sidebar";
import { UserMenu } from "@/components/user-menu";
import { getSession } from "@/lib/api/server";

const NAVBAR_BUTTON =
  "hover:bg-sidebar-accent hover:text-sidebar-accent-foreground focus-visible:border-sidebar-ring focus-visible:ring-sidebar-ring aria-expanded:bg-sidebar-accent aria-expanded:text-sidebar-accent-foreground dark:hover:bg-sidebar-accent";

export default async function ProtectedLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const session = await getSession();
  if (session.status === "unauthenticated") {
    redirect("/login");
  }
  if (session.status === "unavailable") {
    return <ServiceUnavailable />;
  }

  return (
    <SidebarProvider>
      <AppSidebar user={session.user} />
      {/* Wide content scrolls inside its own container, not the page. */}
      <SidebarInset className="min-w-0">
        <header className="flex h-14 shrink-0 items-center gap-2 border-b border-sidebar-border bg-sidebar px-4 text-sidebar-foreground">
          <SidebarTrigger className={NAVBAR_BUTTON} />
          <Separator
            orientation="vertical"
            className="mr-auto bg-sidebar-border data-vertical:h-4 data-vertical:self-center"
          />
          <ThemeToggle className={NAVBAR_BUTTON} />
          <UserMenu user={session.user} className={NAVBAR_BUTTON} />
        </header>
        <div className="flex min-w-0 flex-1 flex-col p-4 sm:p-6">{children}</div>
      </SidebarInset>
    </SidebarProvider>
  );
}
