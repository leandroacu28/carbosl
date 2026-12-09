import { TriangleAlertIcon } from "lucide-react";

interface StatusScreenProps {
  title: string;
  description: string;
  children?: React.ReactNode;
}

/** Full-page message for errors and missing pages. */
export function StatusScreen({
  title,
  description,
  children,
}: StatusScreenProps) {
  return (
    <main className="flex min-h-svh flex-1 flex-col items-center justify-center gap-6 p-6 text-center">
      <TriangleAlertIcon className="size-10 text-primary dark:text-ring" aria-hidden="true" />
      <div className="flex max-w-md flex-col gap-2">
        <h1 className="text-xl font-semibold">{title}</h1>
        <p className="text-muted-foreground">{description}</p>
      </div>
      {children}
    </main>
  );
}
