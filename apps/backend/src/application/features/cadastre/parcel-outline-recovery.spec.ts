import * as turf from '@turf/turf';
import type { ParcelPoint } from './kmz-parser';
import { recoverFaces, type LabelledFace, type ParcelFace } from './parcel-outline-recovery';

const ORIGIN = { longitude: 35.27, latitude: 33.25 };
const M_PER_DEG_LAT = 111_320;
const M_PER_DEG_LNG = M_PER_DEG_LAT * Math.cos((ORIGIN.latitude * Math.PI) / 180);

const at = (x: number, y: number): [number, number] => [
  ORIGIN.longitude + x / M_PER_DEG_LNG,
  ORIGIN.latitude + y / M_PER_DEG_LAT,
];

const label = (parcelNumber: string, x: number, y: number): ParcelPoint => {
  const [longitude, latitude] = at(x, y);
  return { parcelNumber, longitude, latitude };
};

/** A rectangle between two corners, in metres. */
const face = (left: number, bottom: number, right: number, top: number): ParcelFace => {
  const polygon = turf.polygon([
    [at(left, bottom), at(right, bottom), at(right, top), at(left, top), at(left, bottom)],
  ]);
  return { polygon, bbox: turf.bbox(polygon), areaSqM: turf.area(polygon) };
};

const facesOf = (labels: readonly LabelledFace[]) => labels.map((l) => l.face);

describe('recoverFaces', () => {
  const a = label('A', 10, 10);
  const b = label('B', 30, 10);
  const weld = face(0, 0, 40, 20);
  const left = face(0, 0, 20, 20);
  const right = face(20, 0, 40, 20);

  it('gives a parcel with no face the one the finer trace found', () => {
    expect(facesOf(recoverFaces([{ point: a, face: null }], [left, right]))).toEqual([left]);
  });

  it('never touches a face that carries one number, whatever the finer trace says', () => {
    const whole = { point: a, face: weld };
    expect(recoverFaces([whole], [left, right])).toEqual([whole]);
  });

  it('reads two labels of one number on a face as one parcel, not a weld', () => {
    const labels = [
      { point: a, face: weld },
      { point: label('A', 30, 10), face: weld },
    ];
    expect(facesOf(recoverFaces(labels, [left, right]))).toEqual([weld, weld]);
  });

  it('splits a weld when each number gets a face of its own', () => {
    const labels = [
      { point: a, face: weld },
      { point: b, face: weld },
    ];
    expect(facesOf(recoverFaces(labels, [left, right]))).toEqual([left, right]);
  });

  it('leaves a weld whole when one of its numbers would be left with nothing', () => {
    const labels = [
      { point: a, face: weld },
      { point: b, face: weld },
    ];
    expect(facesOf(recoverFaces(labels, [left]))).toEqual([weld, weld]);
  });

  it('refuses a face that also holds another number', () => {
    const labels = [
      { point: a, face: null },
      { point: b, face: null },
    ];
    expect(facesOf(recoverFaces(labels, [weld]))).toEqual([null, null]);
  });

  it('refuses a sliver', () => {
    const sliver = face(9, 9, 12, 12);
    expect(facesOf(recoverFaces([{ point: a, face: null }], [sliver]))).toEqual([null]);
  });

  it('refuses a face that lies over a parcel already outlined', () => {
    // B's label is outside the face proposed for A, but half of B's land is under it.
    const neighbour = { point: label('B', 38, 10), face: face(20, 0, 40, 20) };
    const labels = [{ point: a, face: null }, neighbour];
    expect(facesOf(recoverFaces(labels, [face(0, 0, 30, 20)]))).toEqual([null, neighbour.face]);
  });
});
