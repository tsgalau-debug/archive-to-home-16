import { cn } from "@/lib/utils";

/** Material icon ligature (replaces <mat-icon>). */
export function Icon({ name, className, title }: { name: string; className?: string; title?: string }) {
  return (
    <span className={cn("material-icons", className)} aria-hidden={title ? undefined : true} title={title}>
      {name}
    </span>
  );
}
