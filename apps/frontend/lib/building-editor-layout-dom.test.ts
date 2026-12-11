import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

/*
  FX-12 (D3-689): the building editor is one centred column, step 1 puts the map beside a 340px
  column at `lg`, and the five free-text controls are 16px on a phone (TYP-6). jsdom computes no
  layout, so this reads the classes the markup carries: the width and the grid in the editor, the
  twin size on each control. The pixels are the browser pass's.
*/
const dir = join(__dirname, "../components/admin");
const read = (p: string): string => readFileSync(join(dir, p), "utf8");

describe("building editor layout", () => {
  const editor = read("building-editor.tsx");

  it("centres the editor in a max-w-5xl column and keeps LAY-1 padding", () => {
    expect(editor).toMatch(
      /className="mx-auto w-full max-w-5xl space-y-6 px-4 py-6 sm:px-6 lg:px-8/,
    );
  });

  it("puts the map in the main column and the four sections in a 340px side column at lg", () => {
    expect(editor).toContain("lg:grid-cols-[minmax(0,1fr)_340px]");
    expect(editor).toMatch(
      /min-w-0 lg:col-start-1 lg:row-start-1 lg:row-span-4">\s*<MapSection/,
    );
    for (const [row, name] of [
      [1, "SectorSection"],
      [2, "ParcelSection"],
      [3, "PartitionSection"],
      [4, "SharedParcelsSection"],
    ] as const) {
      expect(editor).toMatch(
        new RegExp(String.raw`lg:col-start-2 lg:row-start-${row}">\s*<${name}`),
      );
    }
  });

  it("keeps the reading order sector, map, parcel, partition, shared", () => {
    const at = [
      "<SectorSection",
      "<MapSection",
      "<ParcelSection",
      "<PartitionSection",
      "<SharedParcelsSection",
    ].map((t) => editor.indexOf(t));
    expect(at.every((i) => i > 0)).toBe(true);
    expect([...at].sort((a, b) => a - b)).toEqual(at);
  });

  it("makes the two textareas 16px on a phone", () => {
    expect(read("building-editor/map-section.tsx")).toContain(
      "min-h-[56px] text-base sm:text-sm",
    );
    expect(read("building-editor/duplicates-prompt.tsx")).toContain(
      "min-h-[64px] text-base sm:text-sm",
    );
  });

  it("makes the three grid number inputs 16px on a phone and smaller only at lg", () => {
    const grid = read("unit-grid-picker.tsx");
    const inputs = grid
      .split("\n")
      .filter((l) => l.includes("[appearance:textfield]"));
    expect(inputs).toHaveLength(3);
    for (const l of inputs) {
      expect(l).toContain("text-base");
      expect(l).toContain("lg:text-xs");
      expect(l).not.toMatch(/(^|\s)text-sm(\s|")/);
    }
  });
});
