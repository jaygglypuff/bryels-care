import "server-only";
import { eq, inArray } from "drizzle-orm";
import type { Tx } from "@/db/client";
import { materials, products, warehouses } from "@/db/schema";
import { DomainError } from "@/lib/errors";
import { SECTION_LABELS, outsideItemSection, sectionForItem, sectionOf } from "@/modules/masterdata";

/**
 * QA6 W-07 (rules V-SECTION and V-SHOP, A-QA6-WH-01 for the owner to confirm):
 *
 * - V-SHOP: the online shop shelf (`locations.takeout_shelf`, ADR-138) holds finished pieces only. A raw material
 *   or packaging lot is refused there, with or without a reason.
 * - V-SECTION: a shelf of another item section (coconut oil on the finished-goods bay, wrappers on the oils rack)
 *   needs a reason in words. Without one the move is refused with the field "reason", so the screen asks for it at
 *   the field. The reason is kept on the movement (put-away) or the transfer (move) and in the audit trail.
 *
 * Shelves outside the three item sections (QA area, returns, production, dock, sending-out bay) are not checked here.
 */
export type SectionFitLot = { lotNumber: string; itemKind: string; materialId: string | null; productId: string | null };
export type SectionFitPlace = { code: string; name: string; kind: string; section: string | null; takeoutShelf: boolean; warehouseId: string };

export async function assertPlaceFitsItems(tx: Tx, lots: SectionFitLot[], to: SectionFitPlace, reason: string | null | undefined): Promise<{ outside: boolean }> {
  if (to.kind !== "storage" || lots.length === 0) return { outside: false };
  const [wh] = await tx.select({ kind: warehouses.warehouseKind }).from(warehouses).where(eq(warehouses.id, to.warehouseId)).limit(1);
  const placeSection = sectionOf({ section: to.section, kind: to.kind }, wh?.kind);
  const matIds = [...new Set(lots.map((l) => l.materialId).filter((x): x is string => !!x))];
  const prodIds = [...new Set(lots.map((l) => l.productId).filter((x): x is string => !!x))];
  const mats = matIds.length ? await tx.select({ id: materials.id, name: materials.name, kind: materials.materialKind }).from(materials).where(inArray(materials.id, matIds)) : [];
  const prods = prodIds.length ? await tx.select({ id: products.id, name: products.name }).from(products).where(inArray(products.id, prodIds)) : [];
  const place = `${to.name} (${to.code})`;
  let outside = false;
  for (const lot of lots) {
    const mat = mats.find((m) => m.id === lot.materialId);
    const name = mat?.name ?? prods.find((p) => p.id === lot.productId)?.name ?? `lot ${lot.lotNumber}`;
    const itemSection = sectionForItem({ itemKind: lot.itemKind === "product" ? "product" : "material", materialKind: mat?.kind });
    if (to.takeoutShelf && lot.itemKind !== "product") {
      throw new DomainError("validation", `${place} is the online shop shelf: only finished products go there. Put ${name} on a ${SECTION_LABELS[itemSection].toLowerCase()} shelf.`, { field: "location", rule: "V-SHOP" });
    }
    if (outsideItemSection(itemSection, placeSection)) {
      outside = true;
      if (!reason || reason.trim().length < 3) {
        throw new DomainError(
          "validation",
          `${name} belongs in ${SECTION_LABELS[itemSection]}, but ${place} is in ${SECTION_LABELS[placeSection]}. Choose a ${SECTION_LABELS[itemSection].toLowerCase()} shelf, or say why it goes here.`,
          { field: "reason", rule: "V-SECTION", itemSection, placeSection },
        );
      }
    }
  }
  return { outside };
}
