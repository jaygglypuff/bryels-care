/**
 * Device identity (ADR-146, data-model §11.1): a random key that names this installation, kept in the device store
 * (`bc-offline-device`) so the pages and the service worker read the same one. It survives sign-out (it belongs to the
 * device, not the person) and never authenticates anyone: the session cookie does. The W4D key in `localStorage`
 * (`bc.device.v1`) is taken over once, so a registered device stays registered.
 */
import { DEVICE_KEYS, type DeviceDb, deviceGet, deviceSet } from "./store";

export type KeyValueStorage = { getItem(k: string): string | null; setItem(k: string, v: string): void; removeItem(k: string): void };

export const LEGACY_DEVICE_KEY = "bc.device.v1";

export function randomKey(): string {
  const bytes = new Uint8Array(32);
  crypto.getRandomValues(bytes);
  let s = "";
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function legacyIdentity(storage: KeyValueStorage | null): { key: string; nextSequence: number } | null {
  if (!storage) return null;
  try {
    const v = JSON.parse(storage.getItem(LEGACY_DEVICE_KEY) ?? "null") as { key?: unknown; nextSequence?: unknown } | null;
    return v && typeof v.key === "string" && Number.isSafeInteger(v.nextSequence) ? { key: v.key, nextSequence: v.nextSequence as number } : null;
  } catch {
    return null;
  }
}

/** The device key; created (or taken over from the W4D localStorage key) on first use. */
export async function deviceKeyOf(d: DeviceDb, storage: KeyValueStorage | null = null): Promise<string> {
  return d.transaction("rw", d.kv, async () => {
    const have = await deviceGet<string>(d, DEVICE_KEYS.deviceKey);
    if (have) return have;
    const old = legacyIdentity(storage);
    const key = old?.key ?? randomKey();
    await deviceSet(d, DEVICE_KEYS.deviceKey, key);
    if (old && !(await deviceGet<number>(d, DEVICE_KEYS.sequence))) await deviceSet(d, DEVICE_KEYS.sequence, old.nextSequence);
    return key;
  });
}

/** A removed device starts again with a new key (it must be registered again if the site requires it). */
export async function resetDeviceKey(d: DeviceDb, storage: KeyValueStorage | null = null): Promise<string> {
  const key = randomKey();
  await deviceSet(d, DEVICE_KEYS.deviceKey, key);
  storage?.removeItem(LEGACY_DEVICE_KEY);
  return key;
}
