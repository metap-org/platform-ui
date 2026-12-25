import type { ReactNode } from "react";
import { useNavigationAdapter } from "./NavigationContext";

/** The way to the page above, for the `back` of a `PageHeader`. */
export function BackLink({ to, children }: { to: string; children: ReactNode }) {
  const { Link } = useNavigationAdapter();
  return (
    <Link
      to={to}
      className="inline-flex max-w-full items-center gap-1 text-sm text-muted-foreground hover:text-foreground"
    >
      <svg
        viewBox="0 0 12 12"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden
        className="h-3 w-3 shrink-0"
      >
        <path d="M7.5 3L4.5 6l3 3" />
      </svg>
      <span className="truncate">{children}</span>
    </Link>
  );
}
