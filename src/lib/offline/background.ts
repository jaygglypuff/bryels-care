/**
 * Background send (ADR-146 §4, A-OFF-14): what the service worker runs on the Background Sync tag `bc-send` when no
 * page of the app is open. Same `flush` as the pages, for the person signed in last on this device only (never as
 * another person: the server also answers OTHER_PERSON if the cookie belongs to someone else). Runs in a worker, so
 * it uses no `window`, `document` or `localStorage`; relative imports only (the service worker bundle).
 */
import { flush } from "./outbox";
import { DEVICE_KEYS, DeviceDb, OfflineDb, deviceGet, personDbName } from "./store";
import { httpTransport } from "./transport";

type Locks = { request: (name: string, opts: { ifAvailable: boolean }, cb: (lock: unknown) => Promise<void>) => Promise<void> };

export async function sendInBackground(scope: { navigator?: { locks?: Locks } } = globalThis as never): Promise<{ sent: number; transportError: string | null } | null> {
  const device = new DeviceDb();
  try {
    const userId = await deviceGet<string>(device, DEVICE_KEYS.activeUserId);
    if (!userId) return null;
    const key = await deviceGet<string>(device, DEVICE_KEYS.deviceKey);
    const db = new OfflineDb(personDbName(userId));
    try {
      let sent = 0;
      let transportError: string | null = null;
      const run = async () => {
        const sum = await flush(db, { transport: httpTransport(() => key), now: () => new Date(), owner: userId });
        sent = sum.sent;
        transportError = sum.transportError;
      };
      const locks = scope.navigator?.locks;
      if (locks?.request) await locks.request(`bc-send-${userId}`, { ifAvailable: true }, async (lock) => (lock ? run() : undefined));
      else await run();
      return { sent, transportError };
    } finally {
      db.close();
    }
  } finally {
    device.close();
  }
}
