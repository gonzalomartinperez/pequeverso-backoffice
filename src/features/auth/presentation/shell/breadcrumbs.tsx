import Link from "next/link";
import { es } from "#shared/i18n/messages/client.ts";
import { breadcrumbs } from "./nav-model.ts";

/** Trail from Resumen to the current page; the last crumb is the page and not a link. */
export function Breadcrumbs({ pathname }: { pathname: string }) {
  const crumbs = breadcrumbs(pathname);
  return (
    <nav aria-label={es.shell.breadcrumbs} className="min-w-0">
      <ol className="flex min-w-0 items-center gap-1.5 text-compact text-sys-fg-secondary">
        {crumbs.map((crumb, index) => (
          <li key={crumb.label} className="flex min-w-0 items-center gap-1.5">
            {index > 0 ? <span aria-hidden="true">/</span> : null}
            {crumb.href ? (
              <Link
                href={crumb.href}
                prefetch={false}
                className="truncate rounded-control text-sys-fg-link underline-offset-4 hover:underline"
              >
                {crumb.label}
              </Link>
            ) : (
              <span aria-current="page" className="truncate font-semibold text-sys-fg">
                {crumb.label}
              </span>
            )}
          </li>
        ))}
      </ol>
    </nav>
  );
}
