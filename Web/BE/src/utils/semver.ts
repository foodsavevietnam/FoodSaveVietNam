/** Phiên bản dạng x.y.z (chỉ số nguyên không âm, không hậu tố). */
export type SemVer = readonly [number, number, number];

const SEMVER_PATTERN = /^(\d{1,9})\.(\d{1,9})\.(\d{1,9})$/;

/** Tách "x.y.z" thành bộ ba số; chuỗi sai định dạng trả null. */
export const parseSemver = (value: unknown): SemVer | null => {
  if (typeof value !== "string") return null;
  const match = SEMVER_PATTERN.exec(value.trim());
  if (!match) return null;
  return [Number(match[1]), Number(match[2]), Number(match[3])];
};

/** So sánh hai phiên bản: -1 nếu a < b, 0 nếu bằng, 1 nếu a > b; null nếu một trong hai sai định dạng. */
export const compareSemver = (a: string, b: string): -1 | 0 | 1 | null => {
  const left = parseSemver(a);
  const right = parseSemver(b);
  if (!left || !right) return null;
  const [lMajor, lMinor, lPatch] = left;
  const [rMajor, rMinor, rPatch] = right;
  if (lMajor !== rMajor) return lMajor < rMajor ? -1 : 1;
  if (lMinor !== rMinor) return lMinor < rMinor ? -1 : 1;
  if (lPatch !== rPatch) return lPatch < rPatch ? -1 : 1;
  return 0;
};
