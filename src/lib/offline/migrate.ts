/**
 * ADR-146: moves the W4D device-wide store (`bryels-care-offline`) into the per-person stores, once. Unsent commands
 * go to the database of the person who saved them (their `authSnapshotUserId`), so they are sent as that person the
 * next time that person signs in, and as nobody else. Offline data and decided rows are not moved (they are
 * downloaded again / on the server). The old database is then deleted.
 */
import Dexie from "dexie";
import { recordKeyOf } from "./protocol";
import { LEGACY_DB_NAME, OfflineDb, type OutboxEntry, personDbName } from "./store";

export async function migrateLegacyStore(): Promise<{ moved: number; people: number }> {
  if (!(await Dexie.exists(LEGACY_DB_NAME))) return { moved: 0, people: 0 };
  const old = new OfflineDb(LEGACY_DB_NAME);
  let rows: OutboxEntry[] = [];
  try {
    rows = (await old.outbox.toArray()).filter((e) => e.status === "pending" || e.status === "syncing" || e.status === "failed");
  } catch {
    rows = [];
  }
  const byPerson = new Map<string, OutboxEntry[]>();
  for (const e of rows) {
    const list = byPerson.get(e.authSnapshotUserId) ?? [];
    list.push({ ...e, status: e.status === "syncing" ? "pending" : e.status, recordKey: e.recordKey ?? recordKeyOf(e.type, e.payload, e.id) });
    byPerson.set(e.authSnapshotUserId, list);
  }
  for (const [userId, list] of byPerson) {
    const db = new OfflineDb(personDbName(userId));
    await db.outbox.bulkPut(list);
    db.close();
  }
  old.close();
  await Dexie.delete(LEGACY_DB_NAME);
  return { moved: rows.length, people: byPerson.size };
}
