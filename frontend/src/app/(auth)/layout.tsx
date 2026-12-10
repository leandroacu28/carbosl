import Image from "next/image";

import { TermiaLogo } from "@/components/termia-logo";
import { THERMAL_SCALE } from "@/components/thermal-scale";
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
          className="object-cover brightness-90 contrast-[1.15] grayscale"
        />
        {/* Duotone: graphite shadows, refractory-orange highlights. */}
        <div
          aria-hidden="true"
          className="absolute inset-0 bg-[#1b2026]/45 mix-blend-multiply"
        />
        <div
          aria-hidden="true"
          className="absolute inset-0 bg-[#ea580c]/50 mix-blend-soft-light"
        />
        {/* Darker edges so the brand and tagline stay legible. */}
        <div
          aria-hidden="true"
          className="absolute inset-0 bg-gradient-to-b from-[#12161a]/70 via-transparent to-[#12161a]/85"
        />
        {/* Running-bond bricks rising faintly from the bottom edge. */}
        <div
          aria-hidden="true"
          className="absolute inset-x-0 bottom-0 h-1/2 brick-pattern [mask-image:linear-gradient(to_top,black,transparent)]"
        />
        {/* The thermal scale's steps as the panel's signature edge. */}
        <div
          aria-hidden="true"
          className="absolute inset-x-0 bottom-0 flex h-1.5 gap-0.5"
        >
          {THERMAL_SCALE.steps.map((color) => (
            <span
              key={color}
              className="flex-1"
              style={{ backgroundColor: color }}
            />
          ))}
        </div>
        <div className="relative flex h-full flex-col justify-end p-10 text-white">
          <div className="max-w-md space-y-2">
            <TermiaLogo className="mb-4 text-5xl" />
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
