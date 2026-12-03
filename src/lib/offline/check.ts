/**
 * "Check this phone for no-internet work" (ADR-146 §6, for IT). Runs on the phone only; each line says OK or what to
 * do, in plain words. The environment is passed in so the unit tests can run every line without a browser.
 */
export type CheckLine = { key: string; label: string; ok: boolean; text: string };

export type CheckEnv = {
  /** The service worker controlling this page, if any. */
  controlled: () => boolean;
  /** The Offline page is in the browser's saved files. */
  offlinePageSaved: () => Promise<boolean>;
  /** Write a test row to IndexedDB and read it back. */
  storeWorks: () => Promise<boolean>;
  /** `navigator.storage.persisted()` / `persist()`; null when the browser cannot tell. */
  storageKept: () => Promise<boolean | null>;
  /** Free space in bytes, null when unknown. */
  spaceLeft: () => Promise<number | null>;
  backgroundSync: () => boolean;
  /** When offline data for the current site was saved (ISO), null when never. */
  referenceAt: () => string | null;
  /** Server time from a quick call, null when the server cannot be reached. */
  serverTime: () => Promise<string | null>;
  now: () => Date;
};

const MB = 1024 * 1024;

async function safe<T>(f: () => Promise<T> | T, fallback: T): Promise<T> {
  try {
    return await f();
  } catch {
    return fallback;
  }
}

export async function checkPhone(env: CheckEnv): Promise<CheckLine[]> {
  const lines: CheckLine[] = [];
  const controlled = await safe(env.controlled, false);
  lines.push({ key: "worker", label: "App saved on this phone", ok: controlled, text: controlled ? "OK" : "Not yet. Open the app once with Wi-Fi, then reload the page." });
  const page = await safe(env.offlinePageSaved, false);
  lines.push({ key: "page", label: "Offline page saved", ok: page, text: page ? "OK" : "Not yet. Open the app once with Wi-Fi, then reload the page." });
  const store = await safe(env.storeWorks, false);
  lines.push({ key: "store", label: "Phone can keep your work", ok: store, text: store ? "OK" : "No. Private or incognito mode cannot keep work. Use a normal browser window." });
  const kept = await safe(env.storageKept, null);
  lines.push({ key: "kept", label: "Saved work is protected", ok: kept !== false, text: kept === true ? "OK" : kept === null ? "This browser does not say. Send often." : "The phone may delete it when space is low. Add the app to the home screen." });
  const space = await safe(env.spaceLeft, null);
  const enough = space === null || space > 50 * MB;
  lines.push({ key: "space", label: "Space left", ok: enough, text: space === null ? "Unknown" : enough ? `OK (${Math.floor(space / MB)} MB)` : `Only ${Math.floor(space / MB)} MB. Free some space on the phone.` });
  const bg = safe(env.backgroundSync, false);
  const hasBg = await bg;
  lines.push({ key: "background", label: "Sends when the app is closed", ok: true, text: hasBg ? "Yes" : "No (normal on iPhone and iPad). Open the app to send." });
  const at = env.referenceAt();
  const ageH = at ? (env.now().getTime() - new Date(at).getTime()) / 3_600_000 : null;
  const fresh = ageH !== null && ageH <= 24;
  lines.push({ key: "data", label: "Offline data for this site", ok: fresh, text: ageH === null ? "Not saved. Tap Send now with Wi-Fi." : fresh ? `OK (${Math.max(0, Math.round(ageH))} h old)` : `Old (${Math.round(ageH)} h). Tap Send now with Wi-Fi.` });
  const server = await safe(env.serverTime, null);
  if (!server) {
    lines.push({ key: "server", label: "Server", ok: false, text: "Cannot reach it now. That is fine for working offline; check Wi-Fi to send." });
  } else {
    const skewMin = Math.abs(env.now().getTime() - new Date(server).getTime()) / 60_000;
    const okClock = skewMin <= 5;
    lines.push({ key: "server", label: "Server and phone clock", ok: okClock, text: okClock ? "OK" : `The phone clock is ${Math.round(skewMin)} minutes off. Set the date and time to automatic.` });
  }
  return lines;
}

/** The browser environment for `checkPhone` (the Waiting to send page). */
export function browserCheckEnv(referenceAt: string | null): CheckEnv {
  return {
    controlled: () => !!navigator.serviceWorker?.controller,
    offlinePageSaved: async () => ("caches" in window ? !!(await caches.match("/offline", { ignoreSearch: true })) : false),
    storeWorks: async () => {
      const { DeviceDb } = await import("./store");
      const d = new DeviceDb();
      try {
        const v = `check-${Date.now()}`;
        await d.kv.put({ key: "check", value: v });
        const back = await d.kv.get("check");
        await d.kv.delete("check");
        return back?.value === v;
      } finally {
        d.close();
      }
    },
    storageKept: async () => {
      const s = navigator.storage;
      if (!s?.persisted) return null;
      return (await s.persisted()) || (s.persist ? await s.persist() : false);
    },
    spaceLeft: async () => {
      const e = await navigator.storage?.estimate?.();
      return e?.quota != null && e.usage != null ? e.quota - e.usage : null;
    },
    backgroundSync: () => typeof window !== "undefined" && "SyncManager" in window,
    referenceAt: () => referenceAt,
    serverTime: async () => {
      const ctl = new AbortController();
      const t = setTimeout(() => ctl.abort(), 5000);
      try {
        const r = await fetch("/api/health", { cache: "no-store", signal: ctl.signal });
        return r.headers.get("date") ? new Date(r.headers.get("date")!).toISOString() : null;
      } finally {
        clearTimeout(t);
      }
    },
    now: () => new Date(),
  };
}
