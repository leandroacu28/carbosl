import Image from "next/image";

import { Brand } from "@/components/brand";
import loginBackground from "../../../public/login-bg.jpg";
import { ThemeToggle } from "@/components/theme-toggle";
import { APP_KIND, APP_TAGLINE } from "@/lib/app-config";

export default function AuthLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <div className="grid min-h-svh flex-1 lg:grid-cols-2">
      <aside className="relative hidden overflow-hidden bg-sidebar lg:block">
        <Image
          src={loginBackground}
          alt=""
          fill
          priority
          placeholder="blur"
          sizes="50vw"
          className="object-cover saturate-[0.6] contrast-[1.05]"
        />
        {/* Cool slate tint, then darker edges so the brand and tagline stay legible. */}
        <div
          aria-hidden="true"
          className="absolute inset-0 bg-slate-900/30"
        />
        <div
          aria-hidden="true"
          className="absolute inset-0 bg-gradient-to-b from-slate-950/65 via-transparent to-slate-950/80"
        />
        <div className="relative flex h-full flex-col justify-end p-10 text-white">
          <div className="max-w-md space-y-2">
            <Brand className="mb-4 [&_svg]:size-8 [&_svg]:text-current! [&>span]:text-3xl" />
            <p className="text-sm font-semibold tracking-[0.2em] text-white/75 uppercase">
              {APP_KIND}
            </p>
            <p className="text-2xl font-medium text-balance">{APP_TAGLINE}</p>
          </div>
        </div>
      </aside>
      <div className="flex flex-col">
        <header className="flex items-center justify-end p-4 sm:p-6">
          <ThemeToggle />
        </header>
        <main className="flex flex-1 items-center justify-center px-4 pb-16">
          <div className="w-full max-w-sm">{children}</div>
        </main>
      </div>
    </div>
  );
}
