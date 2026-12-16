import { PointMm } from './mix-packer';
import { SequinItem } from './sequin-types';

export type ShapeKind = 'line' | 'arc' | 'curve' | 'circle';

export interface SampledSequinPose {
  xMm: number;
  yMm: number;
  rotation: number;
}

export interface ArcSolveResult {
  isLine: boolean;
  cx: number;
  cy: number;
  radiusMm: number;
  startAngle: number;
  deltaAngle: number;
  lengthMm: number;
}

export interface CurveLutEntry {
  t: number;
  xMm: number;
  yMm: number;
  len: number;
  angle: number;
}

export interface CurveSolveResult {
  isLine: boolean;
  p1: PointMm;
  u: number;
  lengthMm: number;
  localRadiusMm?: number;
  lut: CurveLutEntry[];
}

export interface ShapeDraft {
  kind: ShapeKind;
  a: PointMm; // line/arc start OR circle center
  m: PointMm; // line/arc middle control point
  b: PointMm; // line/arc end OR circle circumference handle
  overlapPercent: number;
  reverseOrder: boolean;
  offsetSide?: 1 | -1; // parallel/concentric step direction for "+ Ряд"
}

export interface AlignDraft {
  kind: ShapeKind;
  sequinIds: string[];
  a: PointMm; // line/arc start OR circle center
  m: PointMm; // line/arc middle control point
  b: PointMm; // line/arc end OR circle circumference handle
  overlapPercent: number;
  hasManualEdit?: boolean;
}

export interface DuplicateGroupDraft {
  items: SequinItem[];
  centerMm: PointMm;
  offsetXMm: number;
  offsetYMm: number;
  anchorOffsetXMm: number;
  anchorOffsetYMm: number;
  defaultStepXMm: number;
  defaultStepYMm: number;
  rotationRad: number;
  flipX: boolean;
  flipY: boolean;
  resamplePhotoColors: boolean;
}

export function midpointMm(a: PointMm, b: PointMm): PointMm {
  return {
    xMm: (a.xMm + b.xMm) / 2,
    yMm: (a.yMm + b.yMm) / 2,
  };
}

export function snapPoint45Deg(anchor: PointMm, target: PointMm): PointMm {
  const dx = target.xMm - anchor.xMm;
  const dy = target.yMm - anchor.yMm;
  const dist = Math.hypot(dx, dy);
  if (dist < 1e-4) return { ...target };
  const angle = Math.atan2(dy, dx);
  const step = Math.PI / 4; // 45 degrees
  const snapped = Math.round(angle / step) * step;
  const proj = dx * Math.cos(snapped) + dy * Math.sin(snapped);
  const len = Math.max(0, proj);
  return {
    xMm: anchor.xMm + Math.cos(snapped) * len,
    yMm: anchor.yMm + Math.sin(snapped) * len,
  };
}

function normalizeAngle0To2Pi(a: number): number {
  const twoPi = Math.PI * 2;
  let res = a % twoPi;
  if (res < 0) res += twoPi;
  return res;
}

/**
 * Solve circular arc passing strictly through points A -> M -> B.
 * Falls back cleanly to a straight segment when sagitta is below 0.15 mm.
 */
export function solveArcFromThreePoints(
  a: PointMm,
  m: PointMm,
  b: PointMm
): ArcSolveResult {
  const chordDx = b.xMm - a.xMm;
  const chordDy = b.yMm - a.yMm;
  const chordLen = Math.hypot(chordDx, chordDy);

  if (chordLen < 0.05) {
    return {
      isLine: true,
      cx: a.xMm,
      cy: a.yMm,
      radiusMm: 0,
      startAngle: 0,
      deltaAngle: 0,
      lengthMm: chordLen,
    };
  }

  // Perpendicular distance (sagitta) of M from line AB
  const cross =
    (m.xMm - a.xMm) * chordDy - (m.yMm - a.yMm) * chordDx;
  const sagittaAbs = Math.abs(cross) / chordLen;

  if (sagittaAbs < 0.15) {
    return {
      isLine: true,
      cx: 0,
      cy: 0,
      radiusMm: Infinity,
      startAngle: Math.atan2(chordDy, chordDx),
      deltaAngle: 0,
      lengthMm: chordLen,
    };
  }

  // Circumcircle determinant
  const ax = a.xMm;
  const ay = a.yMm;
  const mx = m.xMm;
  const my = m.yMm;
  const bx = b.xMm;
  const by = b.yMm;

  const d = 2 * (ax * (my - by) + mx * (by - ay) + bx * (ay - my));
  if (Math.abs(d) < 1e-6) {
    return {
      isLine: true,
      cx: 0,
      cy: 0,
      radiusMm: Infinity,
      startAngle: Math.atan2(chordDy, chordDx),
      deltaAngle: 0,
      lengthMm: chordLen,
    };
  }

  const a2 = ax * ax + ay * ay;
  const m2 = mx * mx + my * my;
  const b2 = bx * bx + by * by;

  const cx = (a2 * (my - by) + m2 * (by - ay) + b2 * (ay - my)) / d;
  const cy = (a2 * (bx - mx) + m2 * (ax - bx) + b2 * (mx - ax)) / d;
  const radiusMm = Math.hypot(ax - cx, ay - cy);

  // Guard against extreme radius spikes (> 2500 mm ~ straight)
  if (!Number.isFinite(radiusMm) || radiusMm > 2500) {
    return {
      isLine: true,
      cx: 0,
      cy: 0,
      radiusMm: Infinity,
      startAngle: Math.atan2(chordDy, chordDx),
      deltaAngle: 0,
      lengthMm: chordLen,
    };
  }

  const angA = Math.atan2(ay - cy, ax - cx);
  const angM = Math.atan2(my - cy, mx - cx);
  const angB = Math.atan2(by - cy, bx - cx);

  const ccwAM = normalizeAngle0To2Pi(angM - angA);
  const ccwAB = normalizeAngle0To2Pi(angB - angA);

  // Sweep goes CCW if angM falls inside [angA, angB] CCW, else CW
  const deltaAngle = ccwAM <= ccwAB ? ccwAB : ccwAB - Math.PI * 2;
  const lengthMm = Math.abs(deltaAngle) * radiusMm;

  return {
    isLine: false,
    cx,
    cy,
    radiusMm,
    startAngle: angA,
    deltaAngle,
    lengthMm,
  };
}

/**
 * Solve a smooth asymmetric quadratic Bezier curve passing strictly through A -> M -> B,
 * placing the curvature peak / tightest local radius right at M (e.g. 1/4, 1/2, 2/3).
 */
export function solveCurveFromThreePoints(
  a: PointMm,
  m: PointMm,
  b: PointMm
): CurveSolveResult {
  const chordDx = b.xMm - a.xMm;
  const chordDy = b.yMm - a.yMm;
  const chordLen = Math.hypot(chordDx, chordDy);
  const chordAngle = Math.atan2(chordDy, chordDx);

  const makeLineFallback = (): CurveSolveResult => ({
    isLine: true,
    p1: midpointMm(a, b),
    u: 0.5,
    lengthMm: chordLen,
    lut: [
      { t: 0, xMm: a.xMm, yMm: a.yMm, len: 0, angle: chordAngle },
      { t: 1, xMm: b.xMm, yMm: b.yMm, len: chordLen, angle: chordAngle },
    ],
  });

  if (chordLen < 0.05) {
    return makeLineFallback();
  }

  const cross = (m.xMm - a.xMm) * chordDy - (m.yMm - a.yMm) * chordDx;
  const sagittaAbs = Math.abs(cross) / chordLen;
  if (sagittaAbs < 0.12) {
    return makeLineFallback();
  }

  const s = ((m.xMm - a.xMm) * chordDx + (m.yMm - a.yMm) * chordDy) / (chordLen * chordLen);
  const u =
    s < 0.25
      ? Math.max(0.08, Math.sqrt(Math.max(0.0064, s)))
      : s > 0.75
        ? Math.min(0.92, 1 - Math.sqrt(Math.max(0.0064, 1 - s)))
        : 0.5;

  const denom = 2 * u * (1 - u);
  const oneMinusU = 1 - u;
  const p1: PointMm = {
    xMm: (m.xMm - oneMinusU * oneMinusU * a.xMm - u * u * b.xMm) / denom,
    yMm: (m.yMm - oneMinusU * oneMinusU * a.yMm - u * u * b.yMm) / denom,
  };

  const steps = 96;
  const lut: CurveLutEntry[] = [];
  let accLen = 0;
  let prevX = a.xMm;
  let prevY = a.yMm;

  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const mt = 1 - t;
    const xMm = mt * mt * a.xMm + 2 * mt * t * p1.xMm + t * t * b.xMm;
    const yMm = mt * mt * a.yMm + 2 * mt * t * p1.yMm + t * t * b.yMm;
    if (i > 0) {
      accLen += Math.hypot(xMm - prevX, yMm - prevY);
    }
    const dx = 2 * mt * (p1.xMm - a.xMm) + 2 * t * (b.xMm - p1.xMm);
    const dy = 2 * mt * (p1.yMm - a.yMm) + 2 * t * (b.yMm - p1.yMm);
    const angle = Math.hypot(dx, dy) > 1e-6 ? Math.atan2(dy, dx) : chordAngle;
    lut.push({ t, xMm, yMm, len: accLen, angle });
    prevX = xMm;
    prevY = yMm;
  }

  // Local radius of curvature right at t = u (point M)
  const txU = 2 * oneMinusU * (p1.xMm - a.xMm) + 2 * u * (b.xMm - p1.xMm);
  const tyU = 2 * oneMinusU * (p1.yMm - a.yMm) + 2 * u * (b.yMm - p1.yMm);
  const ddx = 2 * (a.xMm - 2 * p1.xMm + b.xMm);
  const ddy = 2 * (a.yMm - 2 * p1.yMm + b.yMm);
  const speedU = Math.hypot(txU, tyU);
  const cross2 = Math.abs(txU * ddy - tyU * ddx);
  const rawLocalR = cross2 > 1e-4 ? (speedU * speedU * speedU) / cross2 : Infinity;
  const localRadiusMm =
    Number.isFinite(rawLocalR) && rawLocalR <= 2500 ? rawLocalR : undefined;

  return {
    isLine: false,
    p1,
    u,
    lengthMm: accLen,
    localRadiusMm,
    lut,
  };
}

function sampleCurveAtDistance(lut: CurveLutEntry[], targetLen: number): SampledSequinPose {
  if (lut.length === 0) return { xMm: 0, yMm: 0, rotation: 0 };
  if (targetLen <= 0 || lut.length === 1) {
    return { xMm: lut[0].xMm, yMm: lut[0].yMm, rotation: lut[0].angle };
  }
  const last = lut[lut.length - 1];
  if (targetLen >= last.len) {
    return { xMm: last.xMm, yMm: last.yMm, rotation: last.angle };
  }
  let lo = 0;
  let hi = lut.length - 1;
  while (lo + 1 < hi) {
    const mid = (lo + hi) >> 1;
    if (lut[mid].len <= targetLen) lo = mid;
    else hi = mid;
  }
  const e0 = lut[lo];
  const e1 = lut[hi];
  const span = e1.len - e0.len;
  const f = span > 1e-6 ? (targetLen - e0.len) / span : 0;
  let dAng = e1.angle - e0.angle;
  while (dAng > Math.PI) dAng -= Math.PI * 2;
  while (dAng < -Math.PI) dAng += Math.PI * 2;
  return {
    xMm: e0.xMm + (e1.xMm - e0.xMm) * f,
    yMm: e0.yMm + (e1.yMm - e0.yMm) * f,
    rotation: e0.angle + dAng * f,
  };
}

/**
 * Find the closest point along a line, circular arc, or flexible Bezier curve
 * so the user can grab and bend the draft at any location (1/4, 1/2, 2/3, etc.).
 */
export function findClosestPointOnDraftPath(
  kind: ShapeKind,
  a: PointMm,
  m: PointMm,
  b: PointMm,
  targetMm: PointMm
): { closestMm: PointMm; distMm: number; t: number } | null {
  if (kind === 'circle') return null;

  const samples: Array<{ xMm: number; yMm: number; t: number }> = [];
  const N = 64;

  if (kind === 'line') {
    for (let i = 0; i <= N; i++) {
      const t = i / N;
      samples.push({
        xMm: a.xMm + (b.xMm - a.xMm) * t,
        yMm: a.yMm + (b.yMm - a.yMm) * t,
        t,
      });
    }
  } else if (kind === 'curve') {
    const solved = solveCurveFromThreePoints(a, m, b);
    if (solved.isLine) {
      for (let i = 0; i <= N; i++) {
        const t = i / N;
        samples.push({
          xMm: a.xMm + (b.xMm - a.xMm) * t,
          yMm: a.yMm + (b.yMm - a.yMm) * t,
          t,
        });
      }
    } else {
      for (let i = 0; i <= N; i++) {
        const t = i / N;
        const mt = 1 - t;
        samples.push({
          xMm: mt * mt * a.xMm + 2 * mt * t * solved.p1.xMm + t * t * b.xMm,
          yMm: mt * mt * a.yMm + 2 * mt * t * solved.p1.yMm + t * t * b.yMm,
          t,
        });
      }
    }
  } else {
    const arc = solveArcFromThreePoints(a, m, b);
    if (arc.isLine) {
      for (let i = 0; i <= N; i++) {
        const t = i / N;
        samples.push({
          xMm: a.xMm + (b.xMm - a.xMm) * t,
          yMm: a.yMm + (b.yMm - a.yMm) * t,
          t,
        });
      }
    } else {
      for (let i = 0; i <= N; i++) {
        const t = i / N;
        const ang = arc.startAngle + arc.deltaAngle * t;
        samples.push({
          xMm: arc.cx + arc.radiusMm * Math.cos(ang),
          yMm: arc.cy + arc.radiusMm * Math.sin(ang),
          t,
        });
      }
    }
  }

  let bestDistSq = Infinity;
  let bestPt: PointMm = a;
  let bestT = 0;

  for (let i = 0; i < samples.length - 1; i++) {
    const p0 = samples[i];
    const p1 = samples[i + 1];
    const dx = p1.xMm - p0.xMm;
    const dy = p1.yMm - p0.yMm;
    const lenSq = dx * dx + dy * dy;
    const segT =
      lenSq > 1e-8
        ? Math.max(
            0,
            Math.min(1, ((targetMm.xMm - p0.xMm) * dx + (targetMm.yMm - p0.yMm) * dy) / lenSq)
          )
        : 0;
    const px = p0.xMm + segT * dx;
    const py = p0.yMm + segT * dy;
    const dSq = (targetMm.xMm - px) * (targetMm.xMm - px) + (targetMm.yMm - py) * (targetMm.yMm - py);
    if (dSq < bestDistSq) {
      bestDistSq = dSq;
      bestPt = { xMm: px, yMm: py };
      bestT = p0.t + (p1.t - p0.t) * segT;
    }
  }

  return {
    closestMm: bestPt,
    distMm: Math.sqrt(bestDistSq),
    t: bestT,
  };
}

/**
 * Sample evenly distributed points along a line, 3-point circular arc, or asymmetric Bezier curve
 * from A to B so both endpoints align cleanly and interior spacing matches overlapPercent closely.
 */
export function sampleEvenPointsOnLineOrArc(
  kind: 'line' | 'arc' | 'curve',
  a: PointMm,
  m: PointMm,
  b: PointMm,
  diameterMm: number,
  overlapPercent: number
): {
  points: SampledSequinPose[];
  stepMm: number;
  lengthMm: number;
  arc: ArcSolveResult;
  radiusMm?: number;
} {
  const nominalStep = Math.max(0.5, diameterMm * (1 - overlapPercent / 100));

  if (kind === 'curve') {
    const curve = solveCurveFromThreePoints(a, m, b);
    const lengthMm = curve.lengthMm;
    const fallbackArc: ArcSolveResult = {
      isLine: curve.isLine,
      cx: 0,
      cy: 0,
      radiusMm: curve.localRadiusMm ?? Infinity,
      startAngle: Math.atan2(b.yMm - a.yMm, b.xMm - a.xMm),
      deltaAngle: 0,
      lengthMm,
    };

    if (lengthMm < nominalStep * 0.35) {
      return {
        points: [{ xMm: a.xMm, yMm: a.yMm, rotation: fallbackArc.startAngle }],
        stepMm: 0,
        lengthMm,
        arc: fallbackArc,
        radiusMm: curve.localRadiusMm,
      };
    }

    const count = Math.max(2, Math.round(lengthMm / nominalStep) + 1);
    const stepMm = lengthMm / (count - 1);
    const points: SampledSequinPose[] = [];
    for (let i = 0; i < count; i++) {
      const targetLen = (i / (count - 1)) * lengthMm;
      points.push(sampleCurveAtDistance(curve.lut, targetLen));
    }

    return {
      points,
      stepMm,
      lengthMm,
      arc: fallbackArc,
      radiusMm: curve.localRadiusMm,
    };
  }

  const arc =
    kind === 'line'
      ? {
          isLine: true,
          cx: 0,
          cy: 0,
          radiusMm: Infinity,
          startAngle: Math.atan2(b.yMm - a.yMm, b.xMm - a.xMm),
          deltaAngle: 0,
          lengthMm: Math.hypot(b.xMm - a.xMm, b.yMm - a.yMm),
        }
      : solveArcFromThreePoints(a, m, b);

  const lengthMm = arc.lengthMm;

  if (lengthMm < nominalStep * 0.35) {
    return {
      points: [{ xMm: a.xMm, yMm: a.yMm, rotation: arc.startAngle }],
      stepMm: 0,
      lengthMm,
      arc,
      radiusMm: arc.isLine ? undefined : arc.radiusMm,
    };
  }

  const count = Math.max(2, Math.round(lengthMm / nominalStep) + 1);
  const stepMm = lengthMm / (count - 1);
  const points: SampledSequinPose[] = [];

  if (arc.isLine) {
    const dx = b.xMm - a.xMm;
    const dy = b.yMm - a.yMm;
    const angle = Math.atan2(dy, dx);
    for (let i = 0; i < count; i++) {
      const t = i / (count - 1);
      points.push({
        xMm: a.xMm + dx * t,
        yMm: a.yMm + dy * t,
        rotation: angle,
      });
    }
  } else {
    const tangentOffset = arc.deltaAngle >= 0 ? Math.PI / 2 : -Math.PI / 2;
    for (let i = 0; i < count; i++) {
      const t = i / (count - 1);
      const ang = arc.startAngle + arc.deltaAngle * t;
      points.push({
        xMm: arc.cx + arc.radiusMm * Math.cos(ang),
        yMm: arc.cy + arc.radiusMm * Math.sin(ang),
        rotation: ang + tangentOffset,
      });
    }
  }

  return {
    points,
    stepMm,
    lengthMm,
    arc,
    radiusMm: arc.isLine ? undefined : arc.radiusMm,
  };
}

/**
 * Sample evenly distributed points around a closed circle specified by center & rim point.
 */
export function sampleEvenPointsOnCircle(
  center: PointMm,
  rim: PointMm,
  diameterMm: number,
  overlapPercent: number
): {
  points: SampledSequinPose[];
  stepMm: number;
  lengthMm: number;
  radiusMm: number;
} {
  const radiusMm = Math.max(
    0.5,
    Math.hypot(rim.xMm - center.xMm, rim.yMm - center.yMm)
  );
  const lengthMm = Math.PI * 2 * radiusMm;
  const nominalStep = Math.max(0.5, diameterMm * (1 - overlapPercent / 100));
  const count = Math.max(3, Math.round(lengthMm / nominalStep));
  const stepMm = lengthMm / count;
  const baseAngle = Math.atan2(rim.yMm - center.yMm, rim.xMm - center.xMm);
  const points: SampledSequinPose[] = [];

  for (let i = 0; i < count; i++) {
    const ang = baseAngle + (Math.PI * 2 * i) / count;
    points.push({
      xMm: center.xMm + radiusMm * Math.cos(ang),
      yMm: center.yMm + radiusMm * Math.sin(ang),
      rotation: ang + Math.PI / 2,
    });
  }

  return { points, stepMm, lengthMm, radiusMm };
}

export function isPointInOrNearPolygon(
  xMm: number,
  yMm: number,
  polygon: PointMm[],
  toleranceMm = 0.35
): boolean {
  if (polygon.length < 3) return false;
  let inside = false;
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
    const xi = polygon[i].xMm;
    const yi = polygon[i].yMm;
    const xj = polygon[j].xMm;
    const yj = polygon[j].yMm;
    const intersect =
      yi > yMm !== yj > yMm &&
      xMm < ((xj - xi) * (yMm - yi)) / (yj - yi + 1e-9) + xi;
    if (intersect) inside = !inside;
  }
  if (inside) return true;
  if (toleranceMm <= 0) return false;

  const tolSq = toleranceMm * toleranceMm;
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
    const ax = polygon[j].xMm;
    const ay = polygon[j].yMm;
    const bx = polygon[i].xMm;
    const by = polygon[i].yMm;
    const dx = bx - ax;
    const dy = by - ay;
    const lenSq = dx * dx + dy * dy;
    const t =
      lenSq === 0
        ? 0
        : Math.max(0, Math.min(1, ((xMm - ax) * dx + (yMm - ay) * dy) / lenSq));
    const px = ax + t * dx;
    const py = ay + t * dy;
    const dSq = (xMm - px) * (xMm - px) + (yMm - py) * (yMm - py);
    if (dSq <= tolSq) return true;
  }
  return false;
}

function fitKasaCircle(points: PointMm[]): {
  cx: number;
  cy: number;
  radiusMm: number;
  rmsError: number;
} | null {
  const n = points.length;
  if (n < 3) return null;

  let mx = 0;
  let my = 0;
  for (const p of points) {
    mx += p.xMm;
    my += p.yMm;
  }
  mx /= n;
  my /= n;

  let suu = 0;
  let svv = 0;
  let suv = 0;
  let suuu = 0;
  let svvv = 0;
  let suvv = 0;
  let svuu = 0;

  for (const p of points) {
    const u = p.xMm - mx;
    const v = p.yMm - my;
    const uu = u * u;
    const vv = v * v;
    suu += uu;
    svv += vv;
    suv += u * v;
    suuu += uu * u;
    svvv += vv * v;
    suvv += u * vv;
    svuu += v * uu;
  }

  const det = suu * svv - suv * suv;
  if (Math.abs(det) < 1e-6) return null;

  const rhs1 = 0.5 * (suuu + suvv);
  const rhs2 = 0.5 * (svvv + svuu);
  const uc = (rhs1 * svv - rhs2 * suv) / det;
  const vc = (suu * rhs2 - suv * rhs1) / det;

  const cx = mx + uc;
  const cy = my + vc;
  if (!Number.isFinite(cx) || !Number.isFinite(cy)) return null;

  let rSum = 0;
  for (const p of points) {
    rSum += Math.hypot(p.xMm - cx, p.yMm - cy);
  }
  const radiusMm = rSum / n;
  if (!Number.isFinite(radiusMm) || radiusMm < 0.5) return null;

  let sqErr = 0;
  for (const p of points) {
    const dr = Math.hypot(p.xMm - cx, p.yMm - cy) - radiusMm;
    sqErr += dr * dr;
  }

  return {
    cx,
    cy,
    radiusMm,
    rmsError: Math.sqrt(sqErr / n),
  };
}

/**
 * Compute best-fit geometry (line, arc, or circle) and control handles for an existing group of sequins.
 */
export function fitBestGeometryForSequins(
  items: SequinItem[],
  forcedKind?: ShapeKind
): AlignDraft | null {
  if (items.length < 2) return null;

  const points: PointMm[] = items.map((s) => ({ xMm: s.xMm, yMm: s.yMm }));
  const n = points.length;

  let mx = 0;
  let my = 0;
  for (const p of points) {
    mx += p.xMm;
    my += p.yMm;
  }
  mx /= n;
  my /= n;

  // PCA principal axis for line fit
  let cxx = 0;
  let cyy = 0;
  let cxy = 0;
  for (const p of points) {
    const dx = p.xMm - mx;
    const dy = p.yMm - my;
    cxx += dx * dx;
    cyy += dy * dy;
    cxy += dx * dy;
  }

  const trace = cxx + cyy;
  const diff = cxx - cyy;
  const disc = Math.sqrt(diff * diff + 4 * cxy * cxy);
  const lambda1 = 0.5 * (trace + disc);

  let ux = 1;
  let uy = 0;
  if (Math.abs(cxy) > 1e-8) {
    ux = lambda1 - cyy;
    uy = cxy;
  } else if (cyy > cxx) {
    ux = 0;
    uy = 1;
  }
  const uLen = Math.hypot(ux, uy) || 1;
  ux /= uLen;
  uy /= uLen;
  const vx = -uy;
  const vy = ux;

  // Project onto PCA frame
  const projected = items.map((item, idx) => {
    const dx = item.xMm - mx;
    const dy = item.yMm - my;
    return {
      item,
      idx,
      t: dx * ux + dy * uy,
      perp: dx * vx + dy * vy,
    };
  });
  projected.sort((p1, p2) => p1.t - p2.t);

  const tMin = projected[0].t;
  const tMax = projected[projected.length - 1].t;
  const chordLen = Math.max(2, tMax - tMin);

  const lineA: PointMm = { xMm: mx + ux * tMin, yMm: my + uy * tMin };
  const lineB: PointMm = { xMm: mx + ux * tMax, yMm: my + uy * tMax };
  const lineMid = midpointMm(lineA, lineB);

  let lineSqErr = 0;
  for (const p of projected) {
    lineSqErr += p.perp * p.perp;
  }
  const rmsLine = Math.sqrt(lineSqErr / n);

  // Midpoint sagitta estimate for 3-pt arc along PCA axis
  const centerBand = projected.filter(
    (p) => Math.abs(p.t - (tMin + tMax) / 2) <= chordLen * 0.28
  );
  const avgCenterPerp =
    centerBand.length > 0
      ? centerBand.reduce((acc, p) => acc + p.perp, 0) / centerBand.length
      : projected[Math.floor(n / 2)].perp;
  const arcMGuess: PointMm = {
    xMm: lineMid.xMm + vx * avgCenterPerp,
    yMm: lineMid.yMm + vy * avgCenterPerp,
  };

  const circleFit = n >= 3 ? fitKasaCircle(points) : null;

  let chosenKind: ShapeKind = forcedKind ?? 'line';

  if (!forcedKind && n >= 3 && circleFit) {
    // Check angular gap around fitted circle center
    const angles = points
      .map((p) => normalizeAngle0To2Pi(Math.atan2(p.yMm - circleFit.cy, p.xMm - circleFit.cx)))
      .sort((a1, a2) => a1 - a2);

    let maxGap = 0;
    for (let i = 0; i < angles.length; i++) {
      const nextAngle =
        i === angles.length - 1 ? angles[0] + Math.PI * 2 : angles[i + 1];
      const gap = nextAngle - angles[i];
      if (gap > maxGap) maxGap = gap;
    }

    // Closed ring check: covers > ~235° and fits circle better than straight line
    if (
      n >= 5 &&
      maxGap < Math.PI * 0.7 &&
      circleFit.radiusMm <= chordLen * 2.5 &&
      circleFit.rmsError < rmsLine * 0.9
    ) {
      chosenKind = 'circle';
    } else if (
      Math.abs(avgCenterPerp) > Math.max(1.2, chordLen * 0.08) &&
      circleFit.rmsError < rmsLine * 0.75
    ) {
      chosenKind = 'arc';
    }
  }

  const buildDraft = (
    draftKind: ShapeKind,
    sequinIds: string[],
    aPt: PointMm,
    mPt: PointMm,
    bPt: PointMm
  ): AlignDraft => {
    const base = { kind: draftKind, sequinIds, a: aPt, m: mPt, b: bPt };
    const map = new Map<string, SequinItem>();
    for (const s of items) map.set(s.id, s);
    return {
      ...base,
      overlapPercent: estimateOverlapFromAlignDraft(base, map),
    };
  };

  if (chosenKind === 'circle') {
    if (circleFit && circleFit.radiusMm <= Math.max(chordLen * 2.5, 45)) {
      const firstAng = Math.atan2(
        items[0].yMm - circleFit.cy,
        items[0].xMm - circleFit.cx
      );
      const center = { xMm: circleFit.cx, yMm: circleFit.cy };
      const rim = {
        xMm: circleFit.cx + circleFit.radiusMm * Math.cos(firstAng),
        yMm: circleFit.cy + circleFit.radiusMm * Math.sin(firstAng),
      };
      return buildDraft('circle', items.map((s) => s.id), center, midpointMm(center, rim), rim);
    }
    // Sensible circle fallback if collinear points were forced into circle mode
    const fallbackR = Math.max(3, chordLen / Math.PI);
    const center = { xMm: mx, yMm: my };
    const rim = { xMm: mx + fallbackR, yMm: my };
    return buildDraft('circle', items.map((s) => s.id), center, midpointMm(center, rim), rim);
  }

  if ((chosenKind === 'arc' || chosenKind === 'curve') && n >= 3) {
    const startItem = projected[0].item;
    const endItem = projected[projected.length - 1].item;
    const aPt = { xMm: startItem.xMm, yMm: startItem.yMm };
    const bPt = { xMm: endItem.xMm, yMm: endItem.yMm };
    let mPt = arcMGuess;

    if (chosenKind === 'curve') {
      const chordDx = bPt.xMm - aPt.xMm;
      const chordDy = bPt.yMm - aPt.yMm;
      const chordD = Math.hypot(chordDx, chordDy);
      if (chordD > 1) {
        let bestAbs = 0;
        for (const p of projected) {
          const frac =
            ((p.item.xMm - aPt.xMm) * chordDx + (p.item.yMm - aPt.yMm) * chordDy) /
            (chordD * chordD);
          if (frac < 0.15 || frac > 0.85) continue;
          const distPerp =
            Math.abs(
              (p.item.xMm - aPt.xMm) * chordDy - (p.item.yMm - aPt.yMm) * chordDx
            ) / chordD;
          if (distPerp > bestAbs) {
            bestAbs = distPerp;
            mPt = { xMm: p.item.xMm, yMm: p.item.yMm };
          }
        }
      }
    }

    // Give a gentle initial curve if forced into arc/curve mode from a nearly straight row
    const sagittaCheck = Math.abs(
      (mPt.xMm - aPt.xMm) * (bPt.yMm - aPt.yMm) -
        (mPt.yMm - aPt.yMm) * (bPt.xMm - aPt.xMm)
    ) / Math.max(1, Math.hypot(bPt.xMm - aPt.xMm, bPt.yMm - aPt.yMm));

    if (sagittaCheck < 0.8) {
      const midPt = midpointMm(aPt, bPt);
      const bump = Math.max(2.5, chordLen * 0.14);
      mPt = { xMm: midPt.xMm + vx * bump, yMm: midPt.yMm + vy * bump };
    }

    return buildDraft(
      chosenKind,
      projected.map((p) => p.item.id),
      aPt,
      mPt,
      bPt
    );
  }

  return buildDraft(
    'line',
    projected.map((p) => p.item.id),
    lineA,
    lineMid,
    lineB
  );
}

/**
 * Estimate effective overlap percentage (0..60) from current AlignDraft geometry and captured sequins.
 */
export function estimateOverlapFromAlignDraft(
  draft: Pick<AlignDraft, 'kind' | 'sequinIds' | 'a' | 'm' | 'b'>,
  sequinsById: Map<string, SequinItem>
): number {
  const items = draft.sequinIds
    .map((id) => sequinsById.get(id))
    .filter((s): s is SequinItem => Boolean(s));
  const n = items.length;
  if (n < 2) return 0;

  const avgDiameterMm = Math.max(
    0.5,
    items.reduce((acc, s) => acc + s.diameterMm, 0) / n
  );

  let stepMm = avgDiameterMm;
  if (draft.kind === 'circle') {
    const radiusMm = Math.max(0.5, Math.hypot(draft.b.xMm - draft.a.xMm, draft.b.yMm - draft.a.yMm));
    stepMm = (Math.PI * 2 * radiusMm) / n;
  } else if (draft.kind === 'line') {
    const len = Math.hypot(draft.b.xMm - draft.a.xMm, draft.b.yMm - draft.a.yMm);
    stepMm = len / (n - 1);
  } else if (draft.kind === 'curve') {
    const curve = solveCurveFromThreePoints(draft.a, draft.m, draft.b);
    stepMm = curve.lengthMm / (n - 1);
  } else {
    const arc = solveArcFromThreePoints(draft.a, draft.m, draft.b);
    stepMm = arc.lengthMm / (n - 1);
  }

  const pct = Math.round((1 - stepMm / avgDiameterMm) * 100);
  return Math.max(0, Math.min(60, pct));
}

/**
 * Resize an AlignDraft around its center so sequin spacing matches the target overlapPercent (0..60).
 */
export function rescaleAlignDraftOverlap(
  draft: AlignDraft,
  sequinsById: Map<string, SequinItem>,
  nextOverlapPercent: number
): AlignDraft {
  const clampedOverlap = Math.max(0, Math.min(60, Math.round(nextOverlapPercent)));
  const items = draft.sequinIds
    .map((id) => sequinsById.get(id))
    .filter((s): s is SequinItem => Boolean(s));
  const n = items.length;
  if (n < 2) {
    return { ...draft, overlapPercent: clampedOverlap };
  }

  const avgDiameterMm = Math.max(
    0.5,
    items.reduce((acc, s) => acc + s.diameterMm, 0) / n
  );
  const targetStepMm = Math.max(0.5, avgDiameterMm * (1 - clampedOverlap / 100));

  if (draft.kind === 'circle') {
    const targetLengthMm = n * targetStepMm;
    const targetRadiusMm = Math.max(0.5, targetLengthMm / (Math.PI * 2));
    const ang = Math.atan2(draft.b.yMm - draft.a.yMm, draft.b.xMm - draft.a.xMm);
    const nextB = {
      xMm: draft.a.xMm + Math.cos(ang) * targetRadiusMm,
      yMm: draft.a.yMm + Math.sin(ang) * targetRadiusMm,
    };
    return {
      ...draft,
      b: nextB,
      m: midpointMm(draft.a, nextB),
      overlapPercent: clampedOverlap,
    };
  }

  if (draft.kind === 'line') {
    const targetLengthMm = Math.max(0.5, (n - 1) * targetStepMm);
    const dx = draft.b.xMm - draft.a.xMm;
    const dy = draft.b.yMm - draft.a.yMm;
    const curLen = Math.hypot(dx, dy);
    const ux = curLen > 1e-4 ? dx / curLen : 1;
    const uy = curLen > 1e-4 ? dy / curLen : 0;
    const mid = midpointMm(draft.a, draft.b);
    const half = targetLengthMm / 2;
    const nextA = { xMm: mid.xMm - ux * half, yMm: mid.yMm - uy * half };
    const nextB = { xMm: mid.xMm + ux * half, yMm: mid.yMm + uy * half };
    return {
      ...draft,
      a: nextA,
      m: mid,
      b: nextB,
      overlapPercent: clampedOverlap,
    };
  }

  const curLen =
    draft.kind === 'curve'
      ? Math.max(0.5, solveCurveFromThreePoints(draft.a, draft.m, draft.b).lengthMm)
      : Math.max(0.5, solveArcFromThreePoints(draft.a, draft.m, draft.b).lengthMm);
  const targetLengthMm = Math.max(0.5, (n - 1) * targetStepMm);
  const scale = targetLengthMm / curLen;
  const pivot = midpointMm(draft.a, draft.b);
  const scalePt = (p: PointMm): PointMm => ({
    xMm: pivot.xMm + (p.xMm - pivot.xMm) * scale,
    yMm: pivot.yMm + (p.yMm - pivot.yMm) * scale,
  });

  return {
    ...draft,
    a: scalePt(draft.a),
    m: scalePt(draft.m),
    b: scalePt(draft.b),
    overlapPercent: clampedOverlap,
  };
}

/**
 * Compute evenly spaced aligned coordinates for the selected existing sequins
 * according to the current AlignDraft geometry while preserving spatial order.
 */
export function computeAlignedSequinUpdates(
  sequinsById: Map<string, SequinItem>,
  draft: AlignDraft
): {
  updates: Array<{ id: string; xMm: number; yMm: number; rotation: number }>;
  stepMm: number;
  lengthMm: number;
  radiusMm?: number;
} {
  const items = draft.sequinIds
    .map((id) => sequinsById.get(id))
    .filter((s): s is SequinItem => Boolean(s));

  const n = items.length;
  if (n === 0) {
    return { updates: [], stepMm: 0, lengthMm: 0 };
  }
  if (n === 1) {
    return {
      updates: [{ id: items[0].id, xMm: draft.a.xMm, yMm: draft.a.yMm, rotation: items[0].rotation }],
      stepMm: 0,
      lengthMm: 0,
    };
  }

  if (draft.kind === 'circle') {
    const cx = draft.a.xMm;
    const cy = draft.a.yMm;
    const radiusMm = Math.max(0.5, Math.hypot(draft.b.xMm - cx, draft.b.yMm - cy));
    const baseAngle = Math.atan2(draft.b.yMm - cy, draft.b.xMm - cx);
    const ordered = [...items].sort((s1, s2) => {
      const a1 = normalizeAngle0To2Pi(Math.atan2(s1.yMm - cy, s1.xMm - cx) - baseAngle);
      const a2 = normalizeAngle0To2Pi(Math.atan2(s2.yMm - cy, s2.xMm - cx) - baseAngle);
      return a1 - a2;
    });

    const lengthMm = Math.PI * 2 * radiusMm;
    const stepMm = lengthMm / n;
    const updates = ordered.map((item, i) => {
      const ang = baseAngle + (Math.PI * 2 * i) / n;
      return {
        id: item.id,
        xMm: cx + radiusMm * Math.cos(ang),
        yMm: cy + radiusMm * Math.sin(ang),
        rotation: ang + Math.PI / 2,
      };
    });
    return { updates, stepMm, lengthMm, radiusMm };
  }

  if (draft.kind === 'curve') {
    const curve = solveCurveFromThreePoints(draft.a, draft.m, draft.b);
    if (!curve.isLine && curve.lut.length >= 2) {
      const ordered = [...items].sort((s1, s2) => {
        const nearestLen = (s: SequinItem) => {
          let bestD = Infinity;
          let bestL = 0;
          for (const e of curve.lut) {
            const d = (s.xMm - e.xMm) * (s.xMm - e.xMm) + (s.yMm - e.yMm) * (s.yMm - e.yMm);
            if (d < bestD) {
              bestD = d;
              bestL = e.len;
            }
          }
          return bestL;
        };
        return nearestLen(s1) - nearestLen(s2);
      });

      const updates = ordered.map((item, i) => {
        const pose = sampleCurveAtDistance(curve.lut, (i / (n - 1)) * curve.lengthMm);
        return {
          id: item.id,
          xMm: pose.xMm,
          yMm: pose.yMm,
          rotation: pose.rotation,
        };
      });

      return {
        updates,
        stepMm: curve.lengthMm / (n - 1),
        lengthMm: curve.lengthMm,
        radiusMm: curve.localRadiusMm,
      };
    }
  }

  const arc =
    draft.kind === 'line' || draft.kind === 'curve'
      ? {
          isLine: true,
          cx: 0,
          cy: 0,
          radiusMm: Infinity,
          startAngle: Math.atan2(draft.b.yMm - draft.a.yMm, draft.b.xMm - draft.a.xMm),
          deltaAngle: 0,
          lengthMm: Math.hypot(draft.b.xMm - draft.a.xMm, draft.b.yMm - draft.a.yMm),
        }
      : solveArcFromThreePoints(draft.a, draft.m, draft.b);

  if (arc.isLine) {
    const dx = draft.b.xMm - draft.a.xMm;
    const dy = draft.b.yMm - draft.a.yMm;
    const len = Math.max(1e-4, Math.hypot(dx, dy));
    const ux = dx / len;
    const uy = dy / len;
    const angle = Math.atan2(dy, dx);

    const ordered = [...items].sort((s1, s2) => {
      const t1 = (s1.xMm - draft.a.xMm) * ux + (s1.yMm - draft.a.yMm) * uy;
      const t2 = (s2.xMm - draft.a.xMm) * ux + (s2.yMm - draft.a.yMm) * uy;
      return t1 - t2;
    });

    const updates = ordered.map((item, i) => {
      const t = i / (n - 1);
      return {
        id: item.id,
        xMm: draft.a.xMm + dx * t,
        yMm: draft.a.yMm + dy * t,
        rotation: angle,
      };
    });
    return { updates, stepMm: len / (n - 1), lengthMm: len };
  }

  // Sort along arc direction from startAngle
  const ordered = [...items].sort((s1, s2) => {
    const progress = (s: SequinItem) => {
      const ang = Math.atan2(s.yMm - arc.cy, s.xMm - arc.cx);
      let rel =
        arc.deltaAngle >= 0
          ? normalizeAngle0To2Pi(ang - arc.startAngle)
          : normalizeAngle0To2Pi(arc.startAngle - ang);
      const absDelta = Math.abs(arc.deltaAngle);
      // Wrap slightly negative overshoot (near start) before positive overshoot past end
      if (rel > absDelta + (Math.PI * 2 - absDelta) * 0.5) {
        rel -= Math.PI * 2;
      }
      return rel;
    };
    return progress(s1) - progress(s2);
  });

  const tangentOffset = arc.deltaAngle >= 0 ? Math.PI / 2 : -Math.PI / 2;
  const updates = ordered.map((item, i) => {
    const t = i / (n - 1);
    const ang = arc.startAngle + arc.deltaAngle * t;
    return {
      id: item.id,
      xMm: arc.cx + arc.radiusMm * Math.cos(ang),
      yMm: arc.cy + arc.radiusMm * Math.sin(ang),
      rotation: ang + tangentOffset,
    };
  });

  return {
    updates,
    stepMm: arc.lengthMm / (n - 1),
    lengthMm: arc.lengthMm,
    radiusMm: arc.radiusMm,
  };
}

/**
 * Shift a ShapeDraft parallel (line) or concentrically radially (arc / circle)
 * by one row step = diameterMm * (1 - overlapPercent / 100).
 */
export function offsetShapeDraftParallel(
  draft: ShapeDraft,
  diameterMm: number
): ShapeDraft {
  const side: 1 | -1 = draft.offsetSide === -1 ? -1 : 1;
  const stepMm = Math.max(0.5, diameterMm * (1 - draft.overlapPercent / 100));

  if (draft.kind === 'circle') {
    const dx = draft.b.xMm - draft.a.xMm;
    const dy = draft.b.yMm - draft.a.yMm;
    const radius = Math.hypot(dx, dy);
    const ux = radius > 1e-4 ? dx / radius : 1;
    const uy = radius > 1e-4 ? dy / radius : 0;
    const nextR = Math.max(1.2, radius + stepMm * side);
    const nextB = {
      xMm: draft.a.xMm + ux * nextR,
      yMm: draft.a.yMm + uy * nextR,
    };
    return {
      ...draft,
      offsetSide: side,
      b: nextB,
      m: midpointMm(draft.a, nextB),
    };
  }

  if (draft.kind === 'arc') {
    const arc = solveArcFromThreePoints(draft.a, draft.m, draft.b);
    if (!arc.isLine && Number.isFinite(arc.radiusMm) && arc.radiusMm > 0.25) {
      const nextR = Math.max(1.2, arc.radiusMm + stepMm * side);
      const scale = nextR / arc.radiusMm;
      const scalePt = (p: PointMm): PointMm => ({
        xMm: arc.cx + (p.xMm - arc.cx) * scale,
        yMm: arc.cy + (p.yMm - arc.cy) * scale,
      });
      return {
        ...draft,
        offsetSide: side,
        a: scalePt(draft.a),
        m: scalePt(draft.m),
        b: scalePt(draft.b),
      };
    }
  }

  if (draft.kind === 'curve') {
    const curve = solveCurveFromThreePoints(draft.a, draft.m, draft.b);
    if (!curve.isLine) {
      const normalShift = (p: PointMm, tx: number, ty: number): PointMm => {
        const tLen = Math.hypot(tx, ty);
        if (tLen < 1e-4) {
          const cdx = draft.b.xMm - draft.a.xMm;
          const cdy = draft.b.yMm - draft.a.yMm;
          const cl = Math.hypot(cdx, cdy) || 1;
          return {
            xMm: p.xMm + (-cdy / cl) * stepMm * side,
            yMm: p.yMm + (cdx / cl) * stepMm * side,
          };
        }
        return {
          xMm: p.xMm + (-ty / tLen) * stepMm * side,
          yMm: p.yMm + (tx / tLen) * stepMm * side,
        };
      };
      const tAx = curve.p1.xMm - draft.a.xMm;
      const tAy = curve.p1.yMm - draft.a.yMm;
      const oneMinusU = 1 - curve.u;
      const tMx =
        2 * oneMinusU * (curve.p1.xMm - draft.a.xMm) +
        2 * curve.u * (draft.b.xMm - curve.p1.xMm);
      const tMy =
        2 * oneMinusU * (curve.p1.yMm - draft.a.yMm) +
        2 * curve.u * (draft.b.yMm - curve.p1.yMm);
      const tBx = draft.b.xMm - curve.p1.xMm;
      const tBy = draft.b.yMm - curve.p1.yMm;

      return {
        ...draft,
        offsetSide: side,
        a: normalShift(draft.a, tAx, tAy),
        m: normalShift(draft.m, tMx, tMy),
        b: normalShift(draft.b, tBx, tBy),
      };
    }
  }

  const dx = draft.b.xMm - draft.a.xMm;
  const dy = draft.b.yMm - draft.a.yMm;
  const len = Math.max(1e-4, Math.hypot(dx, dy));
  const nx = (-dy / len) * stepMm * side;
  const ny = (dx / len) * stepMm * side;
  const shiftPt = (p: PointMm): PointMm => ({
    xMm: p.xMm + nx,
    yMm: p.yMm + ny,
  });

  return {
    ...draft,
    offsetSide: side,
    a: shiftPt(draft.a),
    m: shiftPt(draft.m),
    b: shiftPt(draft.b),
  };
}

/**
 * Create an interactive DuplicateGroupDraft from a set of sequins, computing
 * an intelligent initial perpendicular offset so the copy sits cleanly next to the original.
 */
export function createDuplicateDraftFromSequins(
  items: SequinItem[],
  canvasWidthMm: number,
  canvasHeightMm: number
): DuplicateGroupDraft | null {
  const n = items.length;
  if (n === 0) return null;

  let cx = 0;
  let cy = 0;
  let diamSum = 0;
  for (const s of items) {
    cx += s.xMm;
    cy += s.yMm;
    diamSum += s.diameterMm;
  }
  cx /= n;
  cy /= n;
  const avgDiam = Math.max(1.5, diamSum / n);
  const stepDist = Math.max(1.5, avgDiam * 0.72);

  let stepX = stepDist;
  let stepY = 0;

  if (n >= 2) {
    let cxx = 0;
    let cyy = 0;
    let cxy = 0;
    for (const s of items) {
      const dx = s.xMm - cx;
      const dy = s.yMm - cy;
      cxx += dx * dx;
      cyy += dy * dy;
      cxy += dx * dy;
    }
    const trace = cxx + cyy;
    const diff = cxx - cyy;
    const disc = Math.sqrt(diff * diff + 4 * cxy * cxy);
    const lambda1 = 0.5 * (trace + disc);
    let ux = 1;
    let uy = 0;
    if (Math.abs(cxy) > 1e-8) {
      ux = lambda1 - cyy;
      uy = cxy;
    } else if (cyy > cxx) {
      ux = 0;
      uy = 1;
    }
    const uLen = Math.hypot(ux, uy) || 1;
    ux /= uLen;
    uy /= uLen;
    const vx = -uy;
    const vy = ux;

    let minU = Infinity;
    let maxU = -Infinity;
    let minV = Infinity;
    let maxV = -Infinity;
    for (const s of items) {
      const dx = s.xMm - cx;
      const dy = s.yMm - cy;
      const u = dx * ux + dy * uy;
      const v = dx * vx + dy * vy;
      if (u < minU) minU = u;
      if (u > maxU) maxU = u;
      if (v < minV) minV = v;
      if (v > maxV) maxV = v;
    }
    const spanU = maxU - minU;
    const spanV = maxV - minV;

    if (spanV > spanU * 0.72 && spanV > avgDiam * 2.5) {
      stepX = stepDist;
      stepY = stepDist;
    } else {
      stepX = vx * stepDist;
      stepY = vy * stepDist;
    }
  }

  // Flip initial offset inside sheet boundaries if positive side leaves the canvas
  if (
    cx + stepX < 1 ||
    cx + stepX > canvasWidthMm - 1 ||
    cy + stepY < 1 ||
    cy + stepY > canvasHeightMm - 1
  ) {
    const flippedX = cx - stepX;
    const flippedY = cy - stepY;
    if (
      flippedX >= 1 &&
      flippedX <= canvasWidthMm - 1 &&
      flippedY >= 1 &&
      flippedY <= canvasHeightMm - 1
    ) {
      stepX = -stepX;
      stepY = -stepY;
    }
  }

  const roundedStepX = Math.round(stepX * 100) / 100;
  const roundedStepY = Math.round(stepY * 100) / 100;

  return {
    items: items.map((s) => ({ ...s })),
    centerMm: { xMm: cx, yMm: cy },
    offsetXMm: roundedStepX,
    offsetYMm: roundedStepY,
    anchorOffsetXMm: 0,
    anchorOffsetYMm: 0,
    defaultStepXMm: roundedStepX,
    defaultStepYMm: roundedStepY,
    rotationRad: 0,
    flipX: false,
    flipY: false,
    resamplePhotoColors: false,
  };
}

/**
 * Compute transformed positions, rotations, and bounding box for a DuplicateGroupDraft.
 */
export function computeDuplicateGroupSequins(draft: DuplicateGroupDraft): {
  items: Array<{
    template: SequinItem;
    xMm: number;
    yMm: number;
    rotation: number;
  }>;
  bbox: { minX: number; minY: number; maxX: number; maxY: number };
} {
  const cos = Math.cos(draft.rotationRad);
  const sin = Math.sin(draft.rotationRad);
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;

  const items = draft.items.map((src) => {
    const lx = src.xMm - draft.centerMm.xMm;
    const ly = src.yMm - draft.centerMm.yMm;
    const fx = draft.flipX ? -lx : lx;
    const fy = draft.flipY ? -ly : ly;
    const rx = fx * cos - fy * sin;
    const ry = fx * sin + fy * cos;
    const xMm = draft.centerMm.xMm + draft.offsetXMm + rx;
    const yMm = draft.centerMm.yMm + draft.offsetYMm + ry;

    let vx = Math.cos(src.rotation);
    let vy = Math.sin(src.rotation);
    if (draft.flipX) vx = -vx;
    if (draft.flipY) vy = -vy;
    const nvx = vx * cos - vy * sin;
    const nvy = vx * sin + vy * cos;
    const rotation = Math.atan2(nvy, nvx);

    const r = src.diameterMm / 2;
    if (xMm - r < minX) minX = xMm - r;
    if (yMm - r < minY) minY = yMm - r;
    if (xMm + r > maxX) maxX = xMm + r;
    if (yMm + r > maxY) maxY = yMm + r;

    return { template: src, xMm, yMm, rotation };
  });

  if (items.length === 0) {
    minX = 0;
    minY = 0;
    maxX = 0;
    maxY = 0;
  }

  return {
    items,
    bbox: { minX, minY, maxX, maxY },
  };
}

