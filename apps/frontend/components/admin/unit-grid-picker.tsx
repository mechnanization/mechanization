'use client';

import { useCallback, useEffect, useRef, useState, type PointerEvent as ReactPointerEvent, type ReactNode } from 'react';
import { useTranslations } from 'next-intl';
import { AlertTriangle, Minus, Plus, Trash2 } from 'lucide-react';
import {
  getLabels,
  defaultUnitTypeFor,
  isStructuralUnitType,
  type StructureType,
  type UnitType,
  type UnitTypeView,
} from '@mechanization/shared-schemas';
import { MATRIX_UNIT_TYPES } from '@/components/citizen/unit-fields';
import { chosenType, optionValueOf, unitTypeLabel, unitTypeOptions } from '@/lib/unit-types';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Field } from '@/components/ui/field';
import { SegmentedControl } from '@/components/ui/segmented-control';
import { canSpanLevels, unitLevelsLabel } from '@mechanization/shared-schemas';
import { Input } from '@/components/ui/input';
import { Sheet } from '@/components/ui/sheet';
import { UnitTypeChips } from './unit-type-chips';
import { useToast } from '@/components/ui/toast';
import { cn } from '@/lib/utils';
import { occupancyDot } from '@/lib/occupancy';
import { floorLabel } from './parcel-pin-picker';

import type { GridUnitDraft } from '@/lib/building-draft';

export type { GridUnitDraft } from '@/lib/building-draft';

/** Whether a drafted unit occupies `floor` — at its entrance or as an upper level. */
function onFloor(unit: GridUnitDraft, floor: number): boolean {
  return floor >= unit.floor && floor <= unit.floor + (unit.levels ?? 1) - 1;
}

export const MIN_HORIZONTAL_BLOCKS = 1;
/** The column ceiling `upsertUnitSchema` stores — a painted span above it
 *  would be refused server-side, so the grid never offers one. */
export const MAX_HORIZONTAL_BLOCKS = 20;
/**
 * The matrix opens 3×3, and the two halves of that are set here and in
 * `DEFAULT_VERTICAL_BLOCKS` below.
 *
 * Six columns was a guess at a wide block, and it made the common case worse:
 * a three-flat floor opened with three empty cells trailing it, which reads as
 * three flats somebody forgot to paint rather than as spare grid. A square
 * default reads as a blank canvas, which is what it is — and both dimensions
 * are one tap from anything else.
 */
export const DEFAULT_HORIZONTAL_BLOCKS = 3;

export const MIN_VERTICAL_BLOCKS = 1;
export const MAX_VERTICAL_BLOCKS = 100;
export const DEFAULT_VERTICAL_BLOCKS = 3;

export const MIN_BASEMENT_BLOCKS = 0;
/** `floorField`'s own lower bound — a deeper basement could hold no unit. */
export const MAX_BASEMENT_BLOCKS = 10;

// Backward-compatible alias
export const DEFAULT_GRID_SIZE = DEFAULT_HORIZONTAL_BLOCKS;

/**
 * One colour per confirmed unit, not per type — two adjacent apartments need
 * to read as different units at a glance. Same 10%-wash-background +
 * weighted-text idiom as `badge.tsx`'s `soft-*` variants, for a family
 * resemblance with the rest of the app's status colouring rather than a
 * clashing new palette. The ten `identity-N` tokens (globals.css, COL-8), each measured
 * for its text on its own tint in both themes; the ring is full strength, not `/50`.
 */
const PALETTE = [
  { bg: 'bg-identity-1/15', text: 'text-identity-1', ring: 'ring-identity-1' },
  { bg: 'bg-identity-2/15', text: 'text-identity-2', ring: 'ring-identity-2' },
  { bg: 'bg-identity-3/15', text: 'text-identity-3', ring: 'ring-identity-3' },
  { bg: 'bg-identity-4/15', text: 'text-identity-4', ring: 'ring-identity-4' },
  { bg: 'bg-identity-5/15', text: 'text-identity-5', ring: 'ring-identity-5' },
  { bg: 'bg-identity-6/15', text: 'text-identity-6', ring: 'ring-identity-6' },
  { bg: 'bg-identity-7/15', text: 'text-identity-7', ring: 'ring-identity-7' },
  { bg: 'bg-identity-8/15', text: 'text-identity-8', ring: 'ring-identity-8' },
  { bg: 'bg-identity-9/15', text: 'text-identity-9', ring: 'ring-identity-9' },
  { bg: 'bg-identity-10/15', text: 'text-identity-10', ring: 'ring-identity-10' },
] as const;

/**
 * `units[].floor/unitType/startCol/endCol`, omitting `sequence` on purpose —
 * `create()` already derives it per floor from array order
 * (`buildings.service.ts`'s `usedByFloor` map), so sorting each floor's
 * confirmed units left-to-right before flattening is what makes `sequence`
 * come out as "1-based position within the floor," exactly like every other
 * unit in this codebase. `startCol`/`endCol` travel through unchanged so the
 * painted layout can be reconstructed later — see `Unit.startCol`.
 */
export function flattenGridUnits(
  units: GridUnitDraft[],
): Array<{ id: string; floor: number; unitType: UnitType; unitTypeId?: string; startCol: number; endCol: number; levels?: number }> {
  const byFloor = new Map<number, GridUnitDraft[]>();
  for (const unit of units) {
    const list = byFloor.get(unit.floor);
    if (list) list.push(unit);
    else byFloor.set(unit.floor, [unit]);
  }

  const out: Array<{
    id: string;
    floor: number;
    unitType: UnitType;
    unitTypeId?: string;
    startCol: number;
    endCol: number;
    levels?: number;
  }> = [];
  for (const [floor, floorUnits] of byFloor) {
    for (const unit of [...floorUnits].sort((a, b) => a.startCol - b.startCol)) {
      out.push({
        id: unit.clientId,
        floor,
        unitType: unit.unitType,
        ...(unit.unitTypeId ? { unitTypeId: unit.unitTypeId } : {}),
        startCol: unit.startCol,
        endCol: unit.endCol,
        // One level is the default and is not sent, so an offline body from before this stays the same shape (FX-17).
        ...((unit.levels ?? 1) > 1 ? { levels: unit.levels } : {}),
      });
    }
  }
  return out;
}

/** The furthest extent any confirmed unit currently occupies — shrinking the
 *  grid inside this would orphan painted work. `depth` is a magnitude: 2 means
 *  something is painted on B2. */
function highestOccupied(units: GridUnitDraft[]): { row: number; col: number; depth: number } {
  let row = 0;
  let col = 0;
  let depth = 0;
  for (const unit of units) {
    // A home's upper levels are rows the grid cannot shrink below (0095).
    row = Math.max(row, unit.floor + (unit.levels ?? 1));
    col = Math.max(col, unit.endCol);
    if (unit.floor < 0) depth = Math.max(depth, -unit.floor);
  }
  return { row, col, depth };
}

function cellsOverlap(a: { startCol: number; endCol: number }, col: number): boolean {
  return col >= a.startCol && col <= a.endCol;
}

interface PendingSelection {
  floor: number;
  /** Where the drag started — extension always measures from here. */
  anchorCol: number;
  startCol: number;
  endCol: number;
  /**
   * Where the pointer went down, and whether it was a mouse. Only a mouse drags (FX-15, D-4): a finger or a pen taps
   * one cell, and a finger that has travelled past `TAP_SLOP_PX` is scrolling the page, not selecting.
   */
  origin: { x: number; y: number; mouse: boolean };
}

/** How far a finger may drift between pointerdown and pointerup and still count as a tap. */
const TAP_SLOP_PX = 8;

interface Panel {
  mode: 'create' | 'edit';
  floor: number;
  startCol: number;
  endCol: number;
  unitType: UnitType;
  unitTypeId?: string;
  /** «عدد طوابق المسكن»: 1 for anything but a dwelling (FX-17). */
  levels: number;
  /** Only set in edit mode. */
  clientId?: string;
}

const NO_UNIT_TYPES: readonly UnitTypeView[] = [];

export function UnitGridPicker({
  locale,
  structureType,
  defaultUnitType,
  onStructureTypeChange,
  floorsCount,
  onFloorsCountChange,
  basementsCount = 0,
  onBasementsCountChange,
  gridSize,
  onGridSizeChange,
  units,
  onUnitsChange,
  unfinished = false,
  unitTypes = NO_UNIT_TYPES,
}: {
  locale: string;
  /**
   * The structure is still going up — «رخصة بناء صادرة» or «قيد الإنشاء».
   * Its top is drawn open rather than roofed: more storeys are expected, and a
   * finished roof line would say the drawing is complete when it is not.
   */
  unfinished?: boolean;
  /**
   * The municipality's unit types (0109), for the panel's type list and the
   * names on the blocks. Empty while it loads or offline with nothing kept: the
   * panel then offers the base types alone, and the server files each under its
   * base's system type.
   */
  unitTypes?: readonly UnitTypeView[];
  structureType: StructureType;
  /** What a new block above ground starts as: the building type's (0106), else the structure's. */
  defaultUnitType?: UnitType;
  /**
   * Raised when painting a second unit turns a «منزل مستقل» into a building.
   *
   * Optional so a read-only or single-purpose host can leave the
   * classification alone; without it the matrix still paints the unit and
   * simply does not reclassify, which is the honest behaviour for a caller
   * that does not own `structureType`.
   */
  onStructureTypeChange?: (next: StructureType) => void;
  /** Number of floors above ground (vertical height of the matrix). */
  floorsCount: number;
  /** Callback when vertical blocks (floors) is changed in the matrix. */
  onFloorsCountChange?: (floors: number) => void;
  /**
   * How far the grid extends below ground, as a depth: 2 draws B1 and B2.
   *
   * Separate from `floorsCount` rather than folded into one signed span,
   * because that is how the building records it — see `Building.basementsCount`
   * — and because the two are two different questions an officer answers from
   * two different places: the height from the pavement, the depth from the
   * stairwell.
   */
  basementsCount?: number;
  onBasementsCountChange?: (basements: number) => void;
  /** Number of horizontal blocks (columns). */
  gridSize: number;
  onGridSizeChange: (size: number) => void;
  units: GridUnitDraft[];
  onUnitsChange: (units: GridUnitDraft[]) => void;
}) {
  const en = locale === 'en';
  const labels = getLabels(locale);
  const toast = useToast();
  const tFloors = useTranslations('floorCount');
  const tLevels = useTranslations('unitLevels.picker');

  const colsCount = Math.max(MIN_HORIZONTAL_BLOCKS, gridSize || DEFAULT_HORIZONTAL_BLOCKS);
  const safeFloorsCount = Math.max(MIN_VERTICAL_BLOCKS, floorsCount || DEFAULT_VERTICAL_BLOCKS);
  const safeBasementsCount = Math.min(
    MAX_BASEMENT_BLOCKS,
    Math.max(MIN_BASEMENT_BLOCKS, basementsCount || 0),
  );

  const [verticalInput, setVerticalInput] = useState(String(safeFloorsCount));
  const [horizontalInput, setHorizontalInput] = useState(String(colsCount));
  const [basementInput, setBasementInput] = useState(String(safeBasementsCount));

  useEffect(() => {
    setVerticalInput(String(safeFloorsCount));
  }, [safeFloorsCount]);

  useEffect(() => {
    setHorizontalInput(String(colsCount));
  }, [colsCount]);

  useEffect(() => {
    setBasementInput(String(safeBasementsCount));
  }, [safeBasementsCount]);

  const [pending, setPending] = useState<PendingSelection | null>(null);
  const [panel, setPanel] = useState<Panel | null>(null);
  const [sizeError, setSizeError] = useState<string | null>(null);
  const nextColor = useRef(0);
  const pendingRef = useRef(pending);
  pendingRef.current = pending;

  const occupied = highestOccupied(units);
  const minFloorsAllowed = Math.max(MIN_VERTICAL_BLOCKS, occupied.row);
  const minColsAllowed = Math.max(MIN_HORIZONTAL_BLOCKS, occupied.col);
  const minBasementsAllowed = Math.max(MIN_BASEMENT_BLOCKS, occupied.depth);
  /** How much of the grid is a building that already stands. */
  const existingCount = units.filter((unit) => unit.existingId).length;

  const unitAt = useCallback(
    (floor: number, col: number): GridUnitDraft | undefined =>
      units.find((unit) => onFloor(unit, floor) && cellsOverlap(unit, col)),
    [units],
  );

  /**
   * The type a freshly painted block opens with — the structure's own, always.
   *
   * The first block on an empty grid used to open as «منزل مستقل» regardless,
   * on the reasoning that one block with no building around it *is* the whole
   * structure. That reasoning ignores the answer already given: نوع المنشأة is
   * chosen on step 1 of this wizard, and an officer who picked «مبنى سكني»
   * there and painted their first flat was handed «منزل مستقل» — and, if they
   * confirmed it without noticing, watched `reconcileStructureType` reclassify
   * the building they had just described back into a house.
   *
   * A default may restate what the officer said; it may not contradict it. The
   * type is still offered — `panelUnitTypes` keeps «منزل مستقل» on the list
   * while the block is the matrix's only one — so the person who really is
   * drawing a house inside a mis-typed structure picks it and the
   * reclassification does its job, deliberately rather than by default.
   *
   * Below ground `defaultUnitTypeFor` already overrides with مستودع: whatever
   * stands on the parcel, what is under it is storage.
   */
  const firstUnitTypeFor = (floor: number): UnitType =>
    // A building type may start its units as something else above ground (0106): a dispensary's as clinics.
    floor >= 0 && defaultUnitType ? defaultUnitType : defaultUnitTypeFor(structureType, floor);

  // ── Drag-to-select, via Pointer Events so mouse/touch/pen share one path ──
  useEffect(() => {
    if (!pending) return;

    const onPointerMove = (event: PointerEvent) => {
      const origin = pendingRef.current?.origin;
      if (origin && !origin.mouse) {
        // No drag on touch or pen: a move past the slop is a scroll, and a scroll opens nothing.
        if (Math.hypot(event.clientX - origin.x, event.clientY - origin.y) > TAP_SLOP_PX) setPending(null);
        return;
      }
      const target = document.elementFromPoint(event.clientX, event.clientY);
      const cell = target?.closest<HTMLElement>('[data-cell]');
      if (!cell) return;
      const floor = Number(cell.dataset.floor);
      const col = Number(cell.dataset.col);
      if (floor !== pending.floor) return;

      // Extend toward the pointer, clipped at the nearest already-confirmed
      // cell so a drag can never swallow another unit.
      setPending((current) => {
        if (!current) return current;
        const anchor = current.anchorCol;
        let start = Math.min(anchor, col);
        let end = Math.max(anchor, col);

        for (let c = anchor; c <= end; c += 1) {
          if (unitAt(floor, c)) {
            end = c - 1;
            break;
          }
        }
        for (let c = anchor; c >= start; c -= 1) {
          if (unitAt(floor, c)) {
            start = c + 1;
            break;
          }
        }
        return { ...current, floor, anchorCol: anchor, startCol: start, endCol: Math.max(start, end) };
      });
    };

    const onPointerUp = () => {
      const current = pendingRef.current;
      setPending(null);
      if (current) {
        setPanel({
          mode: 'create',
          floor: current.floor,
          startCol: current.startCol,
          endCol: current.endCol,
          unitType: firstUnitTypeFor(current.floor),
          levels: 1,
        });
      }
    };

    // A cancelled pointer — the system claimed the touch for a gesture of its
    // own — selected nothing. Left pending, the highlight stayed and the next
    // pointerup anywhere on the page opened the panel for the cancelled cell.
    const onPointerCancel = () => setPending(null);

    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', onPointerUp);
    window.addEventListener('pointercancel', onPointerCancel);
    return () => {
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerUp);
      window.removeEventListener('pointercancel', onPointerCancel);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [Boolean(pending), structureType, unitAt]);

  const startSelection = (floor: number, col: number, event: ReactPointerEvent) => {
    if (unitAt(floor, col)) return; // handled by onClick → edit, not a new selection
    setPending({
      floor,
      anchorCol: col,
      startCol: col,
      endCol: col,
      origin: { x: event.clientX, y: event.clientY, mouse: event.pointerType === 'mouse' },
    });
  };

  const openEdit = (unit: GridUnitDraft) => {
    setPanel({
      mode: 'edit',
      floor: unit.floor,
      startCol: unit.startCol,
      endCol: unit.endCol,
      unitType: unit.unitType,
      unitTypeId: unit.unitTypeId,
      levels: unit.levels ?? 1,
      clientId: unit.clientId,
    });
  };

  /**
   * Keeps `structureType` honest about what is painted on the grid — in the
   * one direction that is safe to take without asking.
   *
   * One block, typed as a house → the structure *is* that house. A matrix
   * holding a single منزل مستقل inside a «مبنى سكني» contradicts itself, and the
   * fee category and the census figures read the structure type, not the unit.
   * Converted and announced: the officer has just chosen «منزل مستقل» for the
   * only thing on the grid, so the classification follows their own answer.
   *
   * The other direction — a second block on a house — is deliberately *not*
   * here. It used to switch the structure to a building on the spot, with a
   * toast. That is now a question the host asks before the change lands
   * («هل تريد تحويلها من منزل إلى بناية؟», `requestUnits` in the building
   * editor), because a yes has to do more than flip the type: the seeded
   * «منزل مستقل» block must be re-typed, or the building contains a
   * standalone-house unit its own cards refuse. Doing both here as well would
   * change the type before the officer had answered, and the editor's reset
   * would then discard the grid they were being asked about.
   */
  const reconcileStructureType = (next: GridUnitDraft[]) => {
    const sole = next.length === 1 ? next[0] : null;

    if (sole?.unitType === 'INDEPENDENT_HOUSE' && structureType !== 'INDEPENDENT_HOUSE') {
      onStructureTypeChange?.('INDEPENDENT_HOUSE');
      toast.info(en ? 'Reclassified as a house' : 'أُعيد تصنيف المنشأة إلى منزل مستقل', {
        description: en
          ? 'The matrix holds one unit and it is an independent house, so the structure type was updated to match.'
          : 'المصفوفة تضم وحدة واحدة نوعها منزل مستقل، فحُدِّث نوع المنشأة ليطابقها.',
      });
    }
  };

  const confirmPanel = () => {
    if (!panel || levelsBlockedAt !== null) return;
    // Only a dwelling spans levels; anything else is one, whatever the segment last said.
    const levels = canSpanLevels(panel.unitType) ? panel.levels : 1;
    if (panel.mode === 'create') {
      const draft: GridUnitDraft = {
        clientId: crypto.randomUUID(),
        floor: panel.floor,
        startCol: panel.startCol,
        endCol: panel.endCol,
        unitType: panel.unitType,
        ...(panel.unitTypeId ? { unitTypeId: panel.unitTypeId } : {}),
        ...(levels > 1 ? { levels } : {}),
        colorIndex: nextColor.current++ % PALETTE.length,
      };
      const next = [...units, draft];
      onUnitsChange(next);
      reconcileStructureType(next);
    } else if (panel.clientId) {
      const next = units.map((unit) =>
        unit.clientId === panel.clientId
          ? {
              ...unit,
              unitType: panel.unitType,
              unitTypeId: panel.unitTypeId,
              startCol: panel.startCol,
              endCol: panel.endCol,
              levels,
            }
          : unit,
      );
      onUnitsChange(next);
      reconcileStructureType(next);
    }
    // The floor count follows the home's top level: it grows to hold it, and on a house it is the house's levels.
    const topCount = panel.floor + levels;
    if (panel.floor >= 0 && (houseMode ? topCount !== safeFloorsCount : topCount > safeFloorsCount)) {
      onFloorsCountChange?.(Math.min(MAX_VERTICAL_BLOCKS, Math.max(MIN_VERTICAL_BLOCKS, topCount)));
    }
    setPanel(null);
  };

  /** The lone block a house is drawn as, or nothing once there are two. */
  const soleUnit = units.length === 1 ? units[0] : null;
  /** A house is one unit on as many levels as it has: its floors and columns are not the officer's to set (FX-17). */
  const houseMode = structureType === 'INDEPENDENT_HOUSE';

  /**
   * The first floor above the panel's home where another unit is drawn on its columns, or null.
   * A home's upper levels are cells of their own on the floors above (0095): applying levels takes them, so they
   * must be free — here, before anything is sent, with the reason under the control.
   */
  const levelsBlockedAt = (() => {
    if (!panel || !canSpanLevels(panel.unitType) || panel.levels <= 1) return null;
    for (let level = 1; level < panel.levels; level += 1) {
      const floor = panel.floor + level;
      const clash = units.some(
        (other) =>
          other.clientId !== panel.clientId &&
          onFloor(other, floor) &&
          other.startCol <= panel.endCol &&
          panel.startCol <= other.endCol,
      );
      if (clash) return floor;
    }
    return null;
  })();

  /**
   * Whether the unit the panel is on would be the matrix's only one.
   *
   * `create` counts the units already painted; `edit` excludes the unit being
   * edited from that count, since it is the one in question rather than a
   * neighbour of it.
   */
  const panelIsSoleUnit = panel
    ? panel.mode === 'create'
      ? units.length === 0
      : units.filter((unit) => unit.clientId !== panel.clientId).length === 0
    : false;

  /**
   * What the type list offers, which is not the same list everywhere.
   *
   * `BUILDING_UNIT_TYPES` is «what a مبنى can contain», and it subtracts
   * `INDEPENDENT_HOUSE` for a good reason: a block of twelve flats does not
   * contain a منزل مستقل, and offering it there invites a floor plan that
   * contradicts itself.
   *
   * One block on its own is the case that reason does not cover. There is no
   * building around it to be a unit *of* — the block is the whole structure,
   * and «منزل مستقل» is what that structure is. Filing it as a شقة records a
   * flat in a building nobody entered, which is what the structure type, the
   * census figures and the fee category all then read.
   *
   * So the type appears exactly while it is true, and disappears the moment a
   * second unit makes it false — at which point the host has asked whether the
   * structure is now a building (see `reconcileStructureType`).
   *
   * `MATRIX_UNIT_TYPES` is the base rather than `BUILDING_UNIT_TYPES` because
   * this grid *is* the matrix: it is the one screen where «طابق أعمدة» is a
   * true answer, and the only screen from which one can be created. The citizen
   * form's own unit editor keeps the narrower list — see the note on
   * `MATRIX_UNIT_TYPES`.
   *
   * The sole-unit case adds «منزل مستقل» and subtracts nothing.
   *
   * It used to subtract the structural types, on the argument that one block
   * on its own *is* the structure and «a building consisting of nothing but
   * its own pilotis» describes nothing. That is true of a finished drawing and
   * false of the act of drawing one. `panelIsSoleUnit` is true on `create`
   * when `units.length === 0` — which is the first cell of an empty matrix,
   * the one an officer paints while standing in the building. A block on
   * columns with four storeys over it is surveyed from the bottom, so the
   * first true answer is «طابق أعمدة», and the list refused to offer it: the
   * officer had to file a flat that is not there, paint the storeys, then come
   * back and correct the ground floor. A rule about the finished state was
   * being enforced against every intermediate one.
   *
   * Nothing downstream needed the subtraction. `assertOccupiableUnit` guards
   * occupancy rather than creation, `buildingUnitSchema` refuses a structural
   * type on a citizen's card, and `sync_building_unit_counts` (0052/0054)
   * already leaves such a block out of `unitsTotal` — so a building part-way
   * through its survey reads as zero habitable units, which is what it is.
   */
  const panelUnitTypes = unitTypeOptions({
    types: unitTypes,
    locale,
    unitTypeLabels: labels.unitType,
    // With no list to read, the same bases as before 0109.
    fallback: panelIsSoleUnit ? ['INDEPENDENT_HOUSE', ...MATRIX_UNIT_TYPES] : MATRIX_UNIT_TYPES,
    // The list carries «منزل مستقل» like any type: it is offered only while it is the one block.
    omitBases: panelIsSoleUnit ? [] : ['INDEPENDENT_HOUSE'],
    current: panel,
    withStructural: true,
  });

  /** A block's type name: the municipality's name for its type, else its base's label. */
  const typeName = (unit: { unitType: UnitType; unitTypeId?: string | null }): string =>
    unitTypeLabel(unitTypes, unit, locale, labels.unitType);

  /**
   * Widens the grid by one column if it has to, then opens the create panel on
   * the block immediately to the right of the only unit — pre-set to «كراج»,
   * which is what an annexe beside a house nearly always is and is now a unit
   * type of its own rather than a warehouse standing in for one.
   */
  const addAdjacentUnit = () => {
    if (!soleUnit) return;
    const target = soleUnit.endCol + 1;
    if (target > colsCount) {
      if (target > MAX_HORIZONTAL_BLOCKS) return;
      onGridSizeChange(target);
    }
    setPanel({
      mode: 'create',
      floor: soleUnit.floor,
      startCol: target,
      endCol: target,
      unitType: 'GARAGE',
      levels: 1,
    });
  };

  const deletePanelUnit = () => {
    if (panel?.clientId) {
      const next = units.filter((unit) => unit.clientId !== panel.clientId);
      onUnitsChange(next);
      // Deleting back down to one unit is the same question in reverse — a
      // matrix that is now a single منزل مستقل describes a house again.
      reconcileStructureType(next);
    }
    setPanel(null);
  };

  /** Grows/shrinks the panel's own width to the right, clamped by the grid
   *  edge and the next confirmed unit on that floor. */
  const adjustPanelWidth = (delta: 1 | -1) => {
    setPanel((current) => {
      if (!current) return current;
      if (delta === -1) {
        if (current.endCol <= current.startCol) return current;
        return { ...current, endCol: current.endCol - 1 };
      }
      const nextCol = current.endCol + 1;
      if (nextCol > colsCount) return current;
      const blocked = units.some(
        (unit) =>
          unit.clientId !== current.clientId &&
          unit.floor === current.floor &&
          cellsOverlap(unit, nextCol),
      );
      if (blocked) return current;
      return { ...current, endCol: nextCol };
    });
  };

  const requestVerticalChange = (next: number) => {
    if (next < minFloorsAllowed) {
      setSizeError(
        en
          ? `Can't decrease floors below ${minFloorsAllowed} — units are already placed on floor ${minFloorsAllowed - 1}.`
          : `لا يمكن تقليل الطوابق لأقل من ${minFloorsAllowed} — توجد وحدات موضوعة على الطابق ${minFloorsAllowed - 1}.`,
      );
      return;
    }
    if (next > MAX_VERTICAL_BLOCKS || next < MIN_VERTICAL_BLOCKS) return;
    setSizeError(null);
    setVerticalInput(String(next));
    if (onFloorsCountChange) {
      onFloorsCountChange(next);
    }
  };

  const handleVerticalInputChange = (raw: string) => {
    setVerticalInput(raw);
    const val = parseInt(raw, 10);
    if (isNaN(val)) return;
    if (val < minFloorsAllowed) {
      setSizeError(
        en
          ? `Can't decrease floors below ${minFloorsAllowed} — units are already placed on floor ${minFloorsAllowed - 1}.`
          : `لا يمكن تقليل الطوابق لأقل من ${minFloorsAllowed} — توجد وحدات موضوعة على الطابق ${minFloorsAllowed - 1}.`,
      );
      return;
    }
    if (val > MAX_VERTICAL_BLOCKS) {
      setSizeError(
        en
          ? `Maximum allowed floors is ${MAX_VERTICAL_BLOCKS}.`
          : `الحد الأقصى لعدد الطوابق هو ${MAX_VERTICAL_BLOCKS}.`,
      );
      return;
    }
    setSizeError(null);
    if (onFloorsCountChange) {
      onFloorsCountChange(val);
    }
  };

  const handleVerticalInputBlur = () => {
    const val = parseInt(verticalInput, 10);
    if (isNaN(val) || val < minFloorsAllowed) {
      const fallback = Math.max(minFloorsAllowed, safeFloorsCount);
      setVerticalInput(String(fallback));
      if (onFloorsCountChange) {
        onFloorsCountChange(fallback);
      }
    } else if (val > MAX_VERTICAL_BLOCKS) {
      setVerticalInput(String(MAX_VERTICAL_BLOCKS));
      if (onFloorsCountChange) {
        onFloorsCountChange(MAX_VERTICAL_BLOCKS);
      }
    } else {
      setVerticalInput(String(val));
      if (onFloorsCountChange) {
        onFloorsCountChange(val);
      }
    }
  };

  const requestBasementChange = (next: number) => {
    if (next < minBasementsAllowed) {
      setSizeError(
        en
          ? `Can't remove basement B${minBasementsAllowed} — units are already placed on it.`
          : `لا يمكن حذف القبو B${minBasementsAllowed} — توجد وحدات موضوعة عليه.`,
      );
      return;
    }
    if (next > MAX_BASEMENT_BLOCKS || next < MIN_BASEMENT_BLOCKS) return;
    setSizeError(null);
    setBasementInput(String(next));
    onBasementsCountChange?.(next);
  };

  const handleBasementInputChange = (raw: string) => {
    setBasementInput(raw);
    const value = parseInt(raw, 10);
    if (isNaN(value)) return;
    if (value < minBasementsAllowed) {
      setSizeError(
        en
          ? `Can't remove basement B${minBasementsAllowed} — units are already placed on it.`
          : `لا يمكن حذف القبو B${minBasementsAllowed} — توجد وحدات موضوعة عليه.`,
      );
      return;
    }
    if (value > MAX_BASEMENT_BLOCKS) {
      setSizeError(
        en
          ? `Maximum allowed basements is ${MAX_BASEMENT_BLOCKS}.`
          : `الحد الأقصى لعدد الطوابق تحت الأرض هو ${MAX_BASEMENT_BLOCKS}.`,
      );
      return;
    }
    setSizeError(null);
    onBasementsCountChange?.(value);
  };

  const handleBasementInputBlur = () => {
    const value = parseInt(basementInput, 10);
    const settled =
      isNaN(value) || value < minBasementsAllowed
        ? Math.max(minBasementsAllowed, safeBasementsCount)
        : Math.min(value, MAX_BASEMENT_BLOCKS);
    setBasementInput(String(settled));
    onBasementsCountChange?.(settled);
  };

  const requestHorizontalChange = (next: number) => {
    if (next < minColsAllowed) {
      setSizeError(
        en
          ? `Can't decrease columns below ${minColsAllowed} — units are already painted in column ${minColsAllowed}.`
          : `لا يمكن تقليل الأعمدة لأقل من ${minColsAllowed} — توجد وحدات موضوعة في العمود ${minColsAllowed}.`,
      );
      return;
    }
    if (next > MAX_HORIZONTAL_BLOCKS || next < MIN_HORIZONTAL_BLOCKS) return;
    setSizeError(null);
    setHorizontalInput(String(next));
    onGridSizeChange(next);
  };

  const handleHorizontalInputChange = (raw: string) => {
    setHorizontalInput(raw);
    const val = parseInt(raw, 10);
    if (isNaN(val)) return;
    if (val < minColsAllowed) {
      setSizeError(
        en
          ? `Can't decrease columns below ${minColsAllowed} — units are already painted in column ${minColsAllowed}.`
          : `لا يمكن تقليل الأعمدة لأقل من ${minColsAllowed} — توجد وحدات موضوعة في العمود ${minColsAllowed}.`,
      );
      return;
    }
    if (val > MAX_HORIZONTAL_BLOCKS) {
      setSizeError(
        en
          ? `Maximum allowed columns is ${MAX_HORIZONTAL_BLOCKS}.`
          : `الحد الأقصى لعدد الأعمدة هو ${MAX_HORIZONTAL_BLOCKS}.`,
      );
      return;
    }
    setSizeError(null);
    onGridSizeChange(val);
  };

  const handleHorizontalInputBlur = () => {
    const val = parseInt(horizontalInput, 10);
    if (isNaN(val) || val < minColsAllowed) {
      const fallback = Math.max(minColsAllowed, colsCount);
      setHorizontalInput(String(fallback));
      onGridSizeChange(fallback);
    } else if (val > MAX_HORIZONTAL_BLOCKS) {
      setHorizontalInput(String(MAX_HORIZONTAL_BLOCKS));
      onGridSizeChange(MAX_HORIZONTAL_BLOCKS);
    } else {
      setHorizontalInput(String(val));
      onGridSizeChange(val);
    }
  };

  /** Top-down, the way the building stands: the top storey first, ground in
   *  the middle, and the basements below it in increasing depth. */
  const rows = Array.from(
    { length: safeFloorsCount + safeBasementsCount },
    (_, i) => safeFloorsCount - 1 - i,
  );
  /** The confirmed unit the open panel is editing, for the facts the panel
   *  itself does not carry — its code and whether it may be removed. */
  const panelUnit = panel?.clientId
    ? units.find((unit) => unit.clientId === panel.clientId)
    : undefined;
  const panelTitle = panel
    ? en
      ? `${floorLabel(panel.floor, true)} floor — ${
          panel.mode === 'edit'
            ? `${panel.endCol - panel.startCol + 1} column(s)`
            : `column ${panel.startCol}${panel.endCol > panel.startCol ? `–${panel.endCol}` : ''}`
        }`
      : `طابق ${floorLabel(panel.floor, false)} — ${
          panel.mode === 'edit'
            ? `${panel.endCol - panel.startCol + 1} خانة`
            : `الخانة ${panel.startCol}${panel.endCol > panel.startCol ? `–${panel.endCol}` : ''}`
        }`
    : '';

  return (
    <div className="space-y-3">
      {/*
        ── Header with Matrix Dimensions ──────────────────────────────────

        Stacked until `lg` rather than until `sm`.

        A tablet is the width where the old breakpoint did the most damage: the
        row went horizontal at 640px, which left the three stepper groups
        competing with a paragraph of instructions for about 300px and wrapping
        into each other. The controls now get the full width of the panel until
        there is genuinely room beside the text, which is around 1024px.
      */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-2.5">
        <div className="max-w-sm space-y-1">


          {existingCount > 0 ? (
            <p className="text-xs leading-snug text-muted-foreground">
              {en
                ? 'Cells showing a unit code are already in the census. Paint on the empty blocks to add floors or units to it.'
                : 'الخانات التي تحمل رمز وحدة مسجَّلة في سجل المباني. ارسم على الخانات الفارغة لإضافة طوابق أو وحدات جديدة.'}
            </p>
          ) : null}
        </div>

        {/*
          ── Matrix Dimensions Controls ──────────────────────────────────

          A responsive grid rather than a wrapping flex row, and the difference
          is the whole of this fix.

          Three groups of «[−] number [+]» used to wrap at whatever width ran
          out. On a tablet that produced two groups on one line and the third
          orphaned below, with the 24px steppers of one group sitting a few
          pixels from the numeric input of the next — near enough that a thumb
          aimed at «زيادة الطوابق» hit «تحت الأرض» instead, and the two adjacent
          rounded corners read as one control that had gone wrong.

          Now: one group per row, at every width. Each owns a full-width box, so
          its parts can never sit beside another group's, and the gap between
          boxes is never smaller than the gap inside one.

          Stacked rather than three-across even where there is room, because the
          three are read as a list — height, depth, width — and a row of three
          identical «[−] n [+]» clusters gives the eye nothing to tell them apart
          but a label it has to read twice. One per line, each label at the start
          of its own row, is scannable at a glance.

          The targets themselves go from `size-6` (24px) to 40px on touch
          widths, dropping back to 32px only from `lg` where a pointer is doing
          the aiming. 24px is below every touch-target guideline there is, and
          these are the controls an officer uses while standing up.
        */}
        {/* A house is one unit: its floors follow its levels and it has one column to be drawn in (FX-17). */}
        {houseMode ? null : (
        <div className="grid w-full grid-cols-1 gap-2 lg:w-80 lg:shrink-0">
          {/* Vertical / Floors */}
          <div className="flex min-w-0 items-center justify-between gap-2 rounded-lg border bg-background/80 px-2.5 py-1.5 shadow-2xs">
            {/*
              «الطوابق المسقوفة» — built levels under a roof, the ground floor
              and a pilotis among them; never the roof (decision of 2026-10-07).
            */}
            <span className="min-w-0 truncate text-xs font-medium text-muted-foreground">{tFloors('label')}</span>
            <div className="flex shrink-0 items-center gap-1.5">
              <Button
                type="button"
                variant="outline"
                size="icon"
                className="size-10 shrink-0 lg:size-8"
                onClick={() => requestVerticalChange(safeFloorsCount - 1)}
                disabled={safeFloorsCount <= MIN_VERTICAL_BLOCKS || safeFloorsCount <= minFloorsAllowed}
                aria-label={tFloors('fewer')}
              >
                <Minus className="size-4" />
              </Button>
              <Input
                type="number"
                min={MIN_VERTICAL_BLOCKS}
                max={MAX_VERTICAL_BLOCKS}
                step={1}
                inputMode="numeric"
                pattern="[0-9]*"
                value={verticalInput}
                onChange={(e) => handleVerticalInputChange(e.target.value)}
                onBlur={handleVerticalInputBlur}
                aria-label={tFloors('aria')}
                className="h-10 w-12 shrink-0 px-1 py-0 text-center font-mono text-base font-semibold [appearance:textfield] lg:h-8 lg:text-xs [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none"
                dir="ltr"
              />
              <Button
                type="button"
                variant="outline"
                size="icon"
                className="size-10 shrink-0 lg:size-8"
                onClick={() => requestVerticalChange(safeFloorsCount + 1)}
                disabled={safeFloorsCount >= MAX_VERTICAL_BLOCKS}
                aria-label={tFloors('more')}
              >
                <Plus className="size-4" />
              </Button>
            </div>
          </div>

          {/* Below ground / Basements */}
          <div className="flex min-w-0 items-center justify-between gap-2 rounded-lg border bg-background/80 px-2.5 py-1.5 shadow-2xs">
            <span className="min-w-0 truncate text-xs font-medium text-muted-foreground">
              {en ? 'Below ground (B)' : 'تحت الأرض (B)'}
            </span>
            <div className="flex shrink-0 items-center gap-1.5">
              <Button
                type="button"
                variant="outline"
                size="icon"
                className="size-10 shrink-0 lg:size-8"
                onClick={() => requestBasementChange(safeBasementsCount - 1)}
                disabled={
                  safeBasementsCount <= MIN_BASEMENT_BLOCKS ||
                  safeBasementsCount <= minBasementsAllowed
                }
                aria-label={en ? 'Fewer basements' : 'إنقاص الطوابق تحت الأرض'}
              >
                <Minus className="size-4" />
              </Button>
              <Input
                type="number"
                min={MIN_BASEMENT_BLOCKS}
                max={MAX_BASEMENT_BLOCKS}
                step={1}
                inputMode="numeric"
                pattern="[0-9]*"
                value={basementInput}
                onChange={(e) => handleBasementInputChange(e.target.value)}
                onBlur={handleBasementInputBlur}
                aria-label={en ? 'Levels below ground' : 'عدد الطوابق تحت الأرض'}
                className="h-10 w-12 shrink-0 px-1 py-0 text-center font-mono text-base font-semibold [appearance:textfield] lg:h-8 lg:text-xs [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none"
                dir="ltr"
              />
              <Button
                type="button"
                variant="outline"
                size="icon"
                className="size-10 shrink-0 lg:size-8"
                onClick={() => requestBasementChange(safeBasementsCount + 1)}
                disabled={safeBasementsCount >= MAX_BASEMENT_BLOCKS}
                aria-label={en ? 'More basements' : 'زيادة الطوابق تحت الأرض'}
              >
                <Plus className="size-4" />
              </Button>
            </div>
          </div>

          {/* Horizontal / Columns */}
          <div className="flex min-w-0 items-center justify-between gap-2 rounded-lg border bg-background/80 px-2.5 py-1.5 shadow-2xs">
            <span className="min-w-0 truncate text-xs font-medium text-muted-foreground">
              {en ? 'Horizontal (Cols)' : 'أفقي (الأعمدة)'}
            </span>
            <div className="flex shrink-0 items-center gap-1.5">
              <Button
                type="button"
                variant="outline"
                size="icon"
                className="size-10 shrink-0 lg:size-8"
                onClick={() => requestHorizontalChange(colsCount - 1)}
                disabled={colsCount <= MIN_HORIZONTAL_BLOCKS || colsCount <= minColsAllowed}
                aria-label={en ? 'Fewer columns' : 'إنقاص الأعمدة'}
              >
                <Minus className="size-4" />
              </Button>
              <Input
                type="number"
                min={MIN_HORIZONTAL_BLOCKS}
                max={MAX_HORIZONTAL_BLOCKS}
                step={1}
                inputMode="numeric"
                pattern="[0-9]*"
                value={horizontalInput}
                onChange={(e) => handleHorizontalInputChange(e.target.value)}
                onBlur={handleHorizontalInputBlur}
                aria-label={en ? 'Number of columns' : 'عدد الأعمدة'}
                className="h-10 w-12 shrink-0 px-1 py-0 text-center font-mono text-base font-semibold [appearance:textfield] lg:h-8 lg:text-xs [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none"
                dir="ltr"
              />
              <Button
                type="button"
                variant="outline"
                size="icon"
                className="size-10 shrink-0 lg:size-8"
                onClick={() => requestHorizontalChange(colsCount + 1)}
                disabled={colsCount >= MAX_HORIZONTAL_BLOCKS}
                aria-label={en ? 'More columns' : 'زيادة الأعمدة'}
              >
                <Plus className="size-4" />
              </Button>
            </div>
          </div>
        </div>
        )}
      </div>

      {sizeError ? (
        <p role="alert" className="flex items-center gap-1.5 text-xs text-destructive">
          <AlertTriangle className="size-3.5 shrink-0" />
          {sizeError}
        </p>
      ) : null}

      {/* What the height counts, and a duplex — the two answers officers asked for in the field. */}
      <div className="space-y-0.5 text-xs leading-relaxed text-muted-foreground">
        <p>{tFloors('help')}</p>
        <p>{tFloors('duplexHelp')}</p>
      </div>

      {/*
        «إضافة كراج / ملحق» — the one-block case, made reachable.

        A house is drawn as a single block on a one-column grid, and the way to
        put a garage beside it was to work out that the *columns* control had to
        be widened first, then drag on the block that appeared. Nobody works
        that out while standing in front of the house. This does both steps.

        Shown only while the grid holds exactly one unit, which is what makes it
        unambiguous where "beside" is: there is one block, and the new one goes
        to its right. On a house, painting it raises the same «هل تريد
        تحويلها من منزل إلى بناية؟» question as any other second unit.
      */}
      {soleUnit ? (
        <div className="flex flex-wrap items-center gap-2 rounded-lg border border-dashed border-border bg-muted/20 p-2.5 text-xs">
          <span className="text-muted-foreground">
            {en
              ? 'Need a garage or an annexe beside it?'
              : 'هل يوجد كراج أو ملحق بجانبها؟'}
          </span>
          <Button
            type="button"
            variant="outline"
            size="sm"
            className={houseMode ? 'h-12 gap-1.5 text-sm' : 'h-7 gap-1.5 text-xs'}
            onClick={addAdjacentUnit}
          >
            <Plus className={houseMode ? 'size-4' : 'size-3'} />
            {houseMode
              ? en
                ? 'Add another unit (shop, warehouse…)'
                : 'إضافة وحدة أخرى (محل، مستودع…)'
              : en
                ? 'Add adjacent unit'
                : 'إضافة وحدة ملاصقة'}
          </Button>
        </div>
      ) : null}

      {/* ── Mobile Scroll & Unit Count Hint ── */}
      <div className="sm:hidden flex items-center justify-between text-xs text-muted-foreground px-0.5">
        <span>{en ? 'Scroll horizontally for more columns →' : 'مرّر أفقياً لعرض باقي الخانات ←'}</span>
        <span className="font-mono">{units.length} {en ? 'units' : 'وحدة'}</span>
      </div>

      {/*
        ── Compact Grid Container with Fixed/Max Height ──────────────────

        `overscroll-x-contain` so a horizontal swipe that runs out of grid does
        not turn into a back-navigation gesture on the tablet browsers that map
        one to the other. Painting a unit is a drag, and a drag that overshoots
        the last column used to leave the page.
      */}
      <div dir="ltr" className="overflow-x-auto overscroll-x-contain max-h-[360px] sm:max-h-[420px] overflow-y-auto rounded-xl border border-border/80 bg-muted/10 p-2 sm:p-2.5">
        {/*
          `inline-flex` with `min-w-full`, and both halves are load-bearing.

          `min-w-full` is what makes the matrix fill the panel when it is
          narrower than the box — so this is already the "fill the width" half,
          without stretching any cell beyond its share.

          `inline-flex` is what lets it grow *past* the box when twenty columns
          do not fit, so the rows span the whole scrollable width rather than
          being clipped at the viewport edge. A plain `flex` would cap every row
          at 100% of the scroll port, and the ground floor's pavement rule —
          the dashed border that separates the basements from everything above
          them — would stop dead in the middle of the grid on any building wide
          enough to scroll.
        */}
        <div className="inline-flex min-w-full flex-col gap-1.5">
          {rows.map((floor) => {
            /*
              One grid item per *unit*, not per column.

              A unit painted across three blocks used to be three buttons with
              their inner corners squared off, which is not the same picture: a
              1fr grid puts its `gap` between every item, so the three-block
              warehouse an officer drew came back as three touching-but-separate
              boxes with two hairlines through it — indistinguishable at a
              glance from three one-block units side by side. That is the one
              distinction the matrix exists to show.

              Spanning a single element over the columns instead removes the
              gaps inside the unit (a `gap` applies between items, never within
              one) and gives the label one box to be centred in, rather than
              centring it in the first block of three.

              Empty cells stay one element per column: they are the drag
              target, and `startSelection` needs a `data-col` per block.
            */
            const cells: ReactNode[] = [];
            for (let col = 1; col <= colsCount; ) {
              const unit = unitAt(floor, col);

              if (!unit) {
                const isPendingCell =
                  pending?.floor === floor && col >= pending.startCol && col <= pending.endCol;
                const thisCol = col;
                cells.push(
                  <button
                    key={`empty-${thisCol}`}
                    type="button"
                    data-cell
                    data-floor={floor}
                    data-col={thisCol}
                    onPointerDown={(event) => {
                      event.preventDefault();
                      startSelection(floor, thisCol, event);
                    }}
                    aria-label={
                      en
                        ? `Empty — ${floorLabel(floor, en)}, column ${thisCol}`
                        : `فارغ — ${floorLabel(floor, en)}، العمود ${thisCol}`
                    }
                    className={cn(
                      // A fixed height, not `aspect-square`: `1fr` columns on a
                      // wide screen made square cells hundreds of pixels tall, so
                      // three floors overflowed their box. 48px is the
                      // touch-target floor (LAY-7); `touch-manipulation`, not
                      // `touch-none`, so a finger on the grid still scrolls the page.
                      'group relative flex h-12 touch-manipulation select-none items-center justify-center rounded-[4px] border text-xs font-semibold leading-none transition-colors',
                      /*
                        Air, not a missing flat. A solid box here made a
                        setback floor read as six storeys with a hole in each,
                        so the building's real outline disappeared into the
                        grid. A faint dashed outline keeps every cell visible
                        and paintable — a half-built storey, or a flat not yet
                        recorded, is drawn by dragging across these — while the
                        painted units are what reads as the building.
                      */
                      isPendingCell
                        ? 'border-primary bg-primary/15'
                        : 'border-dashed border-border/40 bg-transparent hover:border-primary/60 hover:bg-primary/5 cursor-pointer',
                    )}
                  >
                    {isPendingCell ? null : (
                      <Plus
                        aria-hidden
                        className="size-3 text-primary opacity-0 transition-opacity group-hover:opacity-70"
                      />
                    )}
                  </button>,
                );
                col += 1;
                continue;
              }

              // Clamped, because a unit may have been painted wider than the
              // grid the officer has since narrowed to — it is listed as
              // stranded elsewhere rather than drawn outside the matrix.
              const start = Math.max(unit.startCol, 1);
              const end = Math.min(unit.endCol, colsCount);
              const span = Math.max(1, end - start + 1);
              const palette = PALETTE[unit.colorIndex % PALETTE.length];
              /*
                A طابق أعمدة is drawn as structure, not as a unit.

                The palette exists to tell two adjacent flats apart at a glance;
                a column floor has nothing to be told apart from, and giving it
                a sky-blue block would make it read as the fifth flat on a
                four-flat drawing — which is the misreading this type was added
                to end. So it takes the hatch instead: no colour of its own,
                diagonal ruling, and the label says what the level *is* rather
                than naming it, because its `unitCode` is an address nobody will
                ever knock on.
              */
              const structural = isStructuralUnitType(unit.unitType);

              /*
                The roof — every stretch of this unit with nothing painted on
                the floor above it. Per column rather than per unit, so a
                setback shows: a ground floor wider than the storeys over it is
                roofed only where it sticks out. Above ground only; the top of a
                basement is the ground.
              */
              const roofRuns: Array<{ from: number; to: number }> = [];
              if (floor >= 0) {
                for (let c = start; c <= end; c += 1) {
                  if (unitAt(floor + 1, c)) continue;
                  const last = roofRuns[roofRuns.length - 1];
                  if (last && last.to === c - 1) last.to = c;
                  else roofRuns.push({ from: c, to: c });
                }
              }

              cells.push(
                <button
                  key={`unit-${unit.clientId}`}
                  type="button"
                  data-cell
                  data-floor={floor}
                  data-col={start}
                  style={{
                    gridColumn: `span ${span} / span ${span}`,
                    ...(structural
                      ? {
                          backgroundImage:
                            'repeating-linear-gradient(45deg, currentColor 0 1px, transparent 1px 7px)',
                        }
                      : {}),
                  }}
                  title={
                    structural
                      ? typeName(unit)
                      : [unit.unitCode, typeName(unit)].filter(Boolean).join(' — ')
                  }
                  onPointerDown={(event) => {
                    event.preventDefault();
                    startSelection(floor, start, event);
                  }}
                  onClick={() => openEdit(unit)}
                  className={cn(
                    'relative h-12 touch-manipulation select-none cursor-pointer rounded-[4px] border border-transparent ring-1 px-1 transition-colors',
                    structural
                      ? 'bg-muted/40 text-muted-foreground ring-border'
                      : [palette?.bg, palette?.text, palette?.ring],
                  )}
                >
                  {/* Centred across the whole merged rectangle. The type name
                      is what an officer reads the floor plan by; the code is
                      shown once it exists, since a standing flat is known by
                      it. Both are truncated rather than wrapped — a two-line
                      label would push the row taller than its neighbours. */}
                  <span className="absolute inset-0 flex flex-col items-center justify-center gap-px overflow-hidden px-0.5 text-center">
                    {/* The hatch is behind the label, so the label gets the
                        cell's own background back to sit on — ruled text
                        is unreadable. */}
                    <span
                      className={cn(
                        'max-w-full truncate text-xs font-bold leading-tight',
                        structural && 'rounded-sm bg-background/85 px-1',
                      )}
                    >
                      {structural ? typeName(unit) : (unit.unitCode ?? typeName(unit))}
                    </span>
                    {!structural && unit.unitCode && span > 1 ? (
                      <span className="max-w-full truncate text-xs font-medium leading-tight opacity-80">
                        {typeName(unit)}
                      </span>
                    ) : null}
                  </span>
                  {(() => {
                    const dot = structural ? null : occupancyDot(unit.unitStatus);
                    if (!dot) return null;
                    const text = unit.unitStatus ? labels.unitStatus[unit.unitStatus] : '';
                    return (
                      <span
                        role="img"
                        aria-label={text}
                        title={text}
                        className={cn(
                          'pointer-events-none absolute end-1 top-1 size-2 rounded-full ring-1 ring-background',
                          dot === 'occupied' && 'bg-success',
                          dot === 'vacant' && 'bg-muted-foreground/60',
                          dot === 'seasonal' && 'border-2 border-success bg-transparent',
                        )}
                      />
                    );
                  })()}
                  {/*
                    A slab where the building is finished; an open, dashed edge
                    where it is still going up, since the next storey is
                    expected there. Either way it sits in the gap above the
                    cell and takes no pointer, so the empty cells over it can
                    still be painted.
                  */}
                  {roofRuns.map((run) => (
                    <span
                      key={`roof-${run.from}`}
                      aria-hidden
                      className={cn(
                        'pointer-events-none absolute -top-[5px]',
                        unfinished
                          ? 'h-0 border-t-2 border-dashed border-warning'
                          : 'h-[3px] rounded-full bg-foreground/55',
                      )}
                      style={{
                        left: `${((run.from - start) / span) * 100}%`,
                        width: `${((run.to - run.from + 1) / span) * 100}%`,
                      }}
                    />
                  ))}
                </button>,
              );
              col = end + 1;
            }

            return (
              <div
                key={floor}
                className={cn(
                  'flex items-center gap-2',
                  /*
                    The pavement. Drawn under the ground-floor row so the
                    basements below it read as below it, rather than as three
                    more storeys whose labels happen to start with a B.

                    Red, and `red-500` rather than `border-destructive`: this is
                    a datum line, not a failure. Every other red in this app
                    means something is wrong — a refused save, a flat that
                    cannot be deleted — and borrowing that token here would make
                    ground level read as an error state on every building with a
                    basement. A literal colour says "this is the line" and
                    claims nothing else.

                    The same hue in both themes, which is why it is not
                    theme-scoped: it sits on `bg-muted/10` either way, and the
                    500 weight carries against both.
                  */
                  /*
                    Drawn on every building now, not only one with a basement:
                    with the empty cells drawn as air, this is the line the
                    building visibly stands on.
                  */
                  floor === 0 && 'border-b-2 border-dashed border-foreground/50 pb-1.5',
                )}
              >
                {/*
                  The frozen floor gutter — and `pointer-events-none` on it.

                  It is `sticky`, so on a grid wider than the viewport it slides
                  over the leftmost cells as the officer scrolls. That is the
                  standard frozen-column behaviour and it is wanted: a matrix
                  whose floor labels scroll away is a matrix you cannot read.
                  What was not wanted is that a `<span>` sitting on top of a
                  column of buttons *swallowed their taps* — an officer trying to
                  paint the first column of a scrolled grid tapped the label,
                  nothing happened, and nothing on screen explained why.

                  A label has no behaviour of its own, so it has no business
                  intercepting a pointer. With this, the only thing it does is
                  be legible.

                  Opaque rather than `/95` + blur for the same reason: a cell
                  half-visible through a translucent label reads as two controls
                  overlapping, which is exactly what it must not look like now
                  that one of them is unreachable there.
                */}
                <span
                  className={cn(
                    'pointer-events-none sticky left-0 z-10 w-14 sm:w-20 shrink-0 text-end text-xs sm:text-xs font-medium tabular-nums px-1.5 py-1 rounded shadow-2xs select-none bg-card dark:bg-muted',
                    floor < 0 ? 'font-mono text-foreground/70' : 'text-muted-foreground',
                  )}
                >
                  {floorLabel(floor, en)}
                </span>
                {/*
                  `minmax(2.25rem, 1fr)` rather than `1.5rem`.

                  24px was below every touch-target guideline there is, and these
                  cells are dragged across by somebody standing in a stairwell
                  with a tablet. 36px is the smallest that can be hit reliably;
                  twenty of them still fit inside 800px, so the widest grid the
                  picker can produce is no more scroll-bound on a tablet than it
                  was before. `gap-1.5` separates them by 6px so two adjacent
                  cells cannot be caught by one thumb.
                */}
                <div
                  className={cn(
                    'grid flex-1 gap-1.5',
                    /* Below the line, the ground: a basement row sits in earth.
                       No padding, which would knock its columns out of line
                       with the storeys above; the tint shows in the gaps. */
                    floor < 0 && 'rounded-md bg-illustration-concrete/15',
                  )}
                  style={{ gridTemplateColumns: `repeat(${colsCount}, minmax(2.25rem, 1fr))` }}
                >
                  {cells}
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {unfinished ? (
        <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
          <span aria-hidden className="inline-block w-5 border-t-2 border-dashed border-warning" />
          {en
            ? 'Under construction — the top is left open; storeys and units can still be added above it.'
            : 'قيد الإنشاء — السقف مفتوح، ويمكن إضافة طوابق ووحدات فوقه.'}
        </p>
      ) : null}

      {/* ── Compact Surveyed Units Tally ── */}
      {units.length > 0 ? (
        <div className="flex flex-wrap items-center gap-1.5 pt-1.5 border-t border-border/40 text-xs">
          <span className="text-muted-foreground font-medium text-xs">
            {en ? 'Units Summary:' : 'ملخص الوحدات:'}
          </span>
          {/*
            Counts what the census will count, which is not how many blocks are
            painted. A طابق أعمدة occupies a cell and is excluded from
            `buildings.unitsTotal` by `sync_building_unit_counts` (migration
            0052) — so a tally of cells here would read «5 إجمالي» beside a
            building record saying four, and the officer who painted it would
            have no way to tell which number was wrong. The structural cells are
            not hidden: they get their own badge from the type breakdown below.
          */}
          <Badge variant="secondary" className="font-mono text-xs h-5 px-2">
            {units.filter((unit) => !isStructuralUnitType(unit.unitType)).length}{' '}
            {en ? 'Total' : 'إجمالي'}
          </Badge>
          {/* Only where the two kinds coexist — on a new building every cell is
              new, and saying so on all of them says nothing. */}
          {existingCount > 0 && units.length > existingCount ? (
            <Badge variant="soft-success" className="text-xs h-5 px-2 gap-1 font-normal">
              <span>{en ? 'New on save:' : 'تُضاف عند الحفظ:'}</span>
              <span className="font-semibold font-mono">{units.length - existingCount}</span>
            </Badge>
          ) : null}
          {/* Derived from what is actually painted rather than from
              `BUILDING_UNIT_TYPES`. That list excludes «منزل مستقل» — correctly,
              as a list of what a building contains — so counting against it
              silently omitted the one-block house from its own tally. */}
          {[...new Set(units.map((unit) => typeName(unit)))].map((name) => {
            const count = units.filter((u) => typeName(u) === name).length;
            if (count === 0) return null;
            return (
              <Badge key={name} variant="outline" className="text-xs h-5 px-2 gap-1 font-normal">
                <span>{name}:</span>
                <span className="font-semibold font-mono">{count}</span>
              </Badge>
            );
          })}
        </div>
      ) : null}

      {/* ── Sheet for unit creation & editing ── */}
      <Sheet
        open={Boolean(panel)}
        onClose={() => setPanel(null)}
        closeLabel={en ? 'Close' : 'إغلاق'}
        title={panelTitle}
      >
        {panel ? (
          <div className="space-y-4">
            {panelUnit?.existingId ? (
              <p className="rounded-md border bg-muted/30 px-2.5 py-2 text-xs leading-relaxed text-muted-foreground">
                {en
                  ? `Unit ${panelUnit.unitCode ?? ''} is already in the census. Changes here are saved against it rather than creating a second unit.`
                  : `الوحدة ${panelUnit.unitCode ?? ''} مسجَّلة في سجل المباني. يُحفظ التعديل عليها ولا تُنشأ وحدة ثانية.`}
              </p>
            ) : null}

            <Field label={en ? 'Unit Type' : 'نوع الوحدة'} htmlFor="grid-unit-type" required>
              <UnitTypeChips
                id="grid-unit-type"
                options={panelUnitTypes}
                value={optionValueOf(panel, panelUnitTypes)}
                onChange={(value) => {
                  const chosen = chosenType(value, panelUnitTypes);
                  if (!chosen) return;
                  setPanel((current) =>
                    current
                      ? {
                          ...current,
                          unitType: chosen.unitType,
                          unitTypeId: chosen.unitTypeId,
                          // A shop on two levels is refused: retyping to one that cannot span puts it back to one.
                          levels: canSpanLevels(chosen.unitType) ? current.levels : 1,
                        }
                      : current,
                  );
                }}
              />
            </Field>

            {canSpanLevels(panel.unitType) ? (
              <Field label={tLevels('label')} htmlFor="grid-unit-levels" required error={levelsBlockedAt !== null ? tLevels('blocked', { floor: floorLabel(levelsBlockedAt, en) }) : undefined}>
                <SegmentedControl
                  aria-label={tLevels('label')}
                  size="field"
                  value={String(panel.levels)}
                  invalid={levelsBlockedAt !== null}
                  options={[
                    { value: '1', label: tLevels('one') },
                    { value: '2', label: unitLevelsLabel(2, locale) ?? '' },
                    { value: '3', label: unitLevelsLabel(3, locale) ?? '' },
                    // A home loaded with more keeps what it has; the segment only offers up to a triplex.
                    ...(panel.levels > 3 ? [{ value: String(panel.levels), label: unitLevelsLabel(panel.levels, locale) ?? '' }] : []),
                  ]}
                  onChange={(value) => setPanel((current) => (current ? { ...current, levels: Number(value) } : current))}
                />
                <p className="text-xs leading-relaxed text-muted-foreground">{tLevels('help')}</p>
              </Field>
            ) : null}

            <Field label={en ? 'Width (columns)' : 'العرض (خانات)'} htmlFor="grid-unit-width">
              <div className="flex items-center gap-2">
                <Button
                  type="button"
                  variant="outline"
                  size="icon"
                  className="size-8"
                  onClick={() => adjustPanelWidth(-1)}
                  disabled={panel.endCol <= panel.startCol}
                  aria-label={en ? 'Narrower' : 'أضيق'}
                >
                  <Minus className="size-3.5" />
                </Button>
                <span className="w-10 text-center font-mono text-sm font-semibold" dir="ltr">
                  {panel.endCol - panel.startCol + 1}
                </span>
                <Button
                  type="button"
                  variant="outline"
                  size="icon"
                  className="size-8"
                  onClick={() => adjustPanelWidth(1)}
                  disabled={
                    panel.endCol >= colsCount ||
                    units.some(
                      (u) =>
                        u.clientId !== panel.clientId &&
                        u.floor === panel.floor &&
                        cellsOverlap(u, panel.endCol + 1),
                    )
                  }
                  aria-label={en ? 'Wider' : 'أوسع'}
                >
                  <Plus className="size-3.5" />
                </Button>
              </div>
            </Field>

            <div className="flex items-center gap-2 pt-2">
              <Button type="button" onClick={confirmPanel} disabled={levelsBlockedAt !== null} className="flex-1 h-9">
                {panel.mode === 'edit' ? (en ? 'Save changes' : 'حفظ التعديل') : en ? 'Add unit' : 'إضافة الوحدة'}
              </Button>
              {panel.mode === 'edit' ? (
                <Button
                  type="button"
                  variant="outline"
                  onClick={deletePanelUnit}
                  disabled={Boolean(panelUnit?.undeletableReason)}
                  title={panelUnit?.undeletableReason}
                  className="h-9 px-3 coarse:min-w-12 text-destructive hover:bg-destructive/10 hover:text-destructive"
                  aria-label={en ? 'Delete unit' : 'حذف الوحدة'}
                >
                  <Trash2 className="size-4" />
                </Button>
              ) : (
                <Button type="button" variant="outline" className="h-9" onClick={() => setPanel(null)}>
                  {en ? 'Cancel' : 'إلغاء'}
                </Button>
              )}
            </div>

            {panelUnit?.undeletableReason ? (
              <p className="text-xs leading-relaxed text-muted-foreground">
                {panelUnit.undeletableReason}
              </p>
            ) : null}
          </div>
        ) : null}
      </Sheet>
    </div>
  );
}
