import { describe, expect, it } from "vitest";
import fixtures from "./fixtures/recorded-before-adr147.json";
import { renderFrozen } from "@/modules/documents/renderers/registry";
import type { FrozenDataset } from "@/modules/documents/renderers/types";

/**
 * ADR-147 keeps every recorded document reproducible (ADR-026): documents recorded before the print frame, taken from
 * the lite demo (fictional data) with the checksum stored when they were recorded, must re-render to the same bytes.
 * The frame is new renderer versions; the old versions stay registered and unchanged.
 */
type Fixture = { kind: string; templateKind: string; definition: unknown; dataset: FrozenDataset; checksum: string };

describe("documents recorded before ADR-147 still re-render to their checksum", () => {
  for (const f of fixtures as unknown as Fixture[]) {
    it(`${f.kind} (${(f.definition as { renderer: { id: string; version: number } }).renderer.id} v${(f.definition as { renderer: { version: number } }).renderer.version})`, () => {
      expect(renderFrozen(f.definition, f.templateKind, f.dataset).checksumSha256).toBe(f.checksum);
    });
  }
});
