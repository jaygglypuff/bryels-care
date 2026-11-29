import { SearchX } from "lucide-react";
import { LinkButton } from "./core";

/**
 * ADR-143 R14: "not here" in plain words with a way back (a real list and Home), the same on every not-found page.
 * Server-safe. A missing record and a record of another site read the same (the app never tells which one exists).
 */
export function NotFoundPanel({
  title = "We can't find this page",
  children,
  back,
  home = "/dashboard",
}: {
  title?: string;
  children?: React.ReactNode;
  /** The list this record lives in ("Go to Customer orders"). */
  back?: { href: string; label: string };
  home?: string | null;
}) {
  return (
    <div className="mx-auto flex max-w-xl flex-col items-center rounded-[8px] border border-line bg-surface px-6 py-10 text-center" data-testid="not-found" role="status">
      <SearchX size={32} aria-hidden className="text-muted" />
      <h1 className="mt-3 text-title text-fg">{title}</h1>
      <p className="mt-1.5 max-w-md text-[14px] text-fg-2">
        {children ?? "The link may be old, the record may have been removed, or it belongs to a site you do not work at. Nothing was changed."}
      </p>
      <div className="mt-5 flex flex-wrap justify-center gap-2">
        {back && (
          <LinkButton href={back.href} variant="primary">
            {back.label}
          </LinkButton>
        )}
        {home && (
          <LinkButton href={home} variant={back ? "secondary" : "primary"}>
            Go to Home
          </LinkButton>
        )}
      </div>
    </div>
  );
}
