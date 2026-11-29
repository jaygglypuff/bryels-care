import { NotFoundPanel } from "@/ui/not-found";

export const metadata = { title: "Page not found" };

/**
 * ADR-143 R14: an address that is no page at all (a typo, an old bookmark). Outside the app frame (the person may
 * not be signed in): plain words and the way to Home (which asks to sign in when needed).
 */
export default function RootNotFound() {
  return (
    <main className="flex min-h-dvh items-center justify-center bg-surface-2 px-4 py-10">
      <NotFoundPanel>The address may have a typo, or the page has moved. Nothing was changed.</NotFoundPanel>
    </main>
  );
}
