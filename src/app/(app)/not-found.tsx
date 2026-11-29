import { NotFoundPanel } from "@/ui/not-found";

/**
 * ADR-143 R14: a record or page inside the app that is not here (an old link, a removed draft, a demo reset, another
 * site's record). Shown inside the frame, so the menu still works; the areas with their own not-found page name
 * their list as the way back.
 */
export default function AppNotFound() {
  return <NotFoundPanel />;
}
