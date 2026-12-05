"use client";
import { BookOpenText, Gauge, KeyRound, LayoutDashboard, ListChecks, Users } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import type { ComponentType, SVGProps } from "react";
import { es } from "#shared/i18n/es.ts";
import { Tooltip } from "#shared/kit/tooltip.tsx";
import { cn } from "#shared/lib/cn.ts";
import { type Destination, destinationsFor, isCurrent } from "./nav-model.ts";

const ICONS: Record<Destination["id"], ComponentType<SVGProps<SVGSVGElement>>> = {
  overview: LayoutDashboard,
  runs: ListChecks,
  usage: Gauge,
  activity: Users,
  catalog: BookOpenText,
  access: KeyRound,
};

function NavLink({
  item,
  current,
  rail,
  onNavigate,
  describedBy,
}: {
  item: Destination;
  current: boolean;
  rail: boolean;
  onNavigate: (() => void) | undefined;
  describedBy?: { "aria-describedby": string };
}) {
  const Icon = ICONS[item.id];
  return (
    <Link
      href={item.href}
      prefetch={false}
      aria-current={current ? "page" : undefined}
      {...(onNavigate ? { onClick: onNavigate } : {})}
      {...describedBy}
      className={cn(
        "relative flex min-h-[var(--sys-density-control)] items-center gap-3 rounded-control px-3 text-compact font-semibold no-underline pointer-coarse:min-h-11",
        rail && "justify-center px-0",
        current
          ? "bg-sys-surface-selected text-sys-fg before:absolute before:inset-y-2 before:left-0 before:w-1 before:rounded-r-pill before:bg-sys-accent"
          : "text-sys-fg-secondary hover:bg-sys-surface-hover hover:text-sys-fg",
      )}
    >
      <Icon aria-hidden="true" className="size-(--shell-icon) shrink-0" strokeWidth={1.75} />
      <span className={rail ? "sr-only" : "truncate"}>{item.label}</span>
    </Link>
  );
}

/**
 * The six destinations. The current one carries the bookmark notch and `aria-current="page"`.
 * In rail mode only the icons show; the label stays as the accessible name and as a tooltip.
 * Links do not prefetch: private pages load on explicit activation only.
 */
export function SidebarNav({
  owner,
  rail = false,
  onNavigate,
}: {
  owner: boolean;
  rail?: boolean;
  onNavigate?: () => void;
}) {
  const pathname = usePathname();
  return (
    <nav aria-label={es.shell.primaryNav}>
      <ul className="flex flex-col gap-1">
        {destinationsFor(owner).map((item) => {
          const props = { item, current: isCurrent(pathname, item.href), rail, onNavigate };
          return (
            <li key={item.id}>
              {rail ? (
                <Tooltip text={item.label} side="right">
                  {(describedBy) => <NavLink {...props} describedBy={describedBy} />}
                </Tooltip>
              ) : (
                <NavLink {...props} />
              )}
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
