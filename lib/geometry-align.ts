import { PointMm } from './mix-packer';
import { SequinItem } from './sequin-types';

export type ShapeKind = 'line' | 'arc' | 'curve' | 'circle';

export interface SampledSequinPose {
  xMm: number;
  yMm: number;
  rotation: number;
}

export interface CurveBendPoint extends PointMm {
  locked?: boolean;
  lockedTangent?: {
    vx: number;
    vy: number;
  };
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

export interface CurveSegmentBezier {
  p0: PointMm;
  p1: PointMm;
  p2: PointMm;
  p3: PointMm;
}

export interface CurveSolveResult {
  isLine: boolean;
  p1: PointMm;
  u: number;
  lengthMm: number;
  localRadiusMm?: number;
  lut: CurveLutEntry[];
  segments: CurveSegmentBezier[];
  nodeTs: number[];
  nodeTangents: Array<{ vx: number; vy: number }>;
  nodeRadiiMm: Array<number | undefined>;
}

export interface ShapeDraft {
  kind: ShapeKind;
  a: PointMm; // line/arc start OR circle center
  m: PointMm; // line/arc middle control point (synced with bends[0])
  b: PointMm; // line/arc end OR circle circumference handle
  bends?: CurveBendPoint[];
  hasManualBend?: boolean;
  overlapPercent: number;
  reverseOrder: boolean;
  offsetSide?: 1 | -1; // parallel/concentric step direction for "+ Ряд"
}

export interface AlignDraft {
  kind: ShapeKind;
  sequinIds: string[];
  a: PointMm; // line/arc start OR circle center
  m: PointMm; // line/arc middle control point (synced with bends[0])
  b: PointMm; // line/arc end OR circle circumference handle
  bends?: CurveBendPoint[];
  overlapPercent: number;
  hasManualEdit?: boolean;
}

export function getCurveBends(draft: {
  m: PointMm;
  bends?: CurveBendPoint[];
}): CurveBendPoint[] {
  return draft.bends && draft.bends.length > 0 ? draft.bends : [draft.m];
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

function normalizeVec(vx: number, vy: number, fbX = 1, fbY = 0): { vx: number; vy: number } {
  const len = Math.hypot(vx, vy);
  if (len > 1e-6 && Number.isFinite(len)) {
    return { vx: vx / len, vy: vy / len };
  }
  const fbLen = Math.hypot(fbX, fbY) || 1;
  return { vx: fbX / fbLen, vy: fbY / fbLen };
}

function cubicBezierPoint(seg: CurveSegmentBezier, t: number): PointMm {
  const mt = 1 - t;
  const mt2 = mt * mt;
  const t2 = t * t;
  return {
    xMm:
      mt2 * mt * seg.p0.xMm +
      3 * mt2 * t * seg.p1.xMm +
      3 * mt * t2 * seg.p2.xMm +
      t2 * t * seg.p3.xMm,
    yMm:
      mt2 * mt * seg.p0.yMm +
      3 * mt2 * t * seg.p1.yMm +
      3 * mt * t2 * seg.p2.yMm +
      t2 * t * seg.p3.yMm,
  };
}

function cubicBezierDeriv1(seg: CurveSegmentBezier, t: number): { dx: number; dy: number } {
  const mt = 1 - t;
  return {
    dx:
      3 * mt * mt * (seg.p1.xMm - seg.p0.xMm) +
      6 * mt * t * (seg.p2.xMm - seg.p1.xMm) +
      3 * t * t * (seg.p3.xMm - seg.p2.xMm),
    dy:
      3 * mt * mt * (seg.p1.yMm - seg.p0.yMm) +
      6 * mt * t * (seg.p2.yMm - seg.p1.yMm) +
      3 * t * t * (seg.p3.yMm - seg.p2.yMm),
  };
}

function cubicBezierCurvatureRadius(seg: CurveSegmentBezier, t: number): number | undefined {
  const mt = 1 - t;
  const d1 = cubicBezierDeriv1(seg, t);
  const ddx =
    6 * mt * (seg.p2.xMm - 2 * seg.p1.xMm + seg.p0.xMm) +
    6 * t * (seg.p3.xMm - 2 * seg.p2.xMm + seg.p1.xMm);
  const ddy =
    6 * mt * (seg.p2.yMm - 2 * seg.p1.yMm + seg.p0.yMm) +
    6 * t * (seg.p3.yMm - 2 * seg.p2.yMm + seg.p1.yMm);
  const speed = Math.hypot(d1.dx, d1.dy);
  const cross = Math.abs(d1.dx * ddy - d1.dy * ddx);
  const r = cross > 1e-4 ? (speed * speed * speed) / cross : Infinity;
  return Number.isFinite(r) && r <= 2500 ? r : undefined;
}

/**
 * Solve a smooth asymmetric curve passing strictly through A -> bends[0..] -> B.
 * - Single unlocked bend uses a clean asymmetric quadratic Bezier.
 * - Multiple bends (or a locked bend) use a centripetal Hermite spline with local
 *   tangent invariance on locked nodes so fixing one radius keeps that section frozen
 *   while adjusting the opposite end.
 */
export function solveCurveFromPoints(
  a: PointMm,
  bends: CurveBendPoint[],
  b: PointMm
): CurveSolveResult {
  const chordDx = b.xMm - a.xMm;
  const chordDy = b.yMm - a.yMm;
  const chordLen = Math.hypot(chordDx, chordDy);
  const chordAngle = Math.atan2(chordDy, chordDx);
  const chordUnit = normalizeVec(chordDx, chordDy);

  const makeLineFallback = (): CurveSolveResult => {
    const mid = bends[0] ?? midpointMm(a, b);
    const p1 = {
      xMm: a.xMm + chordDx * (1 / 3),
      yMm: a.yMm + chordDy * (1 / 3),
    };
    const p2 = {
      xMm: a.xMm + chordDx * (2 / 3),
      yMm: a.yMm + chordDy * (2 / 3),
    };
    return {
      isLine: true,
      p1: mid,
      u: 0.5,
      lengthMm: chordLen,
      lut: [
        { t: 0, xMm: a.xMm, yMm: a.yMm, len: 0, angle: chordAngle },
        { t: 1, xMm: b.xMm, yMm: b.yMm, len: chordLen, angle: chordAngle },
      ],
      segments: [{ p0: a, p1, p2, p3: b }],
      nodeTs: [0, ...bends.map((_, i) => (i + 1) / (bends.length + 1)), 1],
      nodeTangents: [chordUnit, ...bends.map(() => chordUnit), chordUnit],
      nodeRadiiMm: bends.map(() => undefined),
    };
  };

  if (chordLen < 0.05 || bends.length === 0) {
    return makeLineFallback();
  }

  let maxSagitta = 0;
  for (const pt of bends) {
    const cross = Math.abs((pt.xMm - a.xMm) * chordDy - (pt.yMm - a.yMm) * chordDx);
    const sag = cross / chordLen;
    if (sag > maxSagitta) maxSagitta = sag;
  }
  if (maxSagitta < 0.12) {
    return makeLineFallback();
  }

  // Single bend: fast, clean asymmetric quadratic Bezier (zero jump when toggling lock)
  if (bends.length === 1) {
    const m = bends[0];
    const s = ((m.xMm - a.xMm) * chordDx + (m.yMm - a.yMm) * chordDy) / (chordLen * chordLen);
    const u =
      s < 0.25
        ? Math.max(0.08, Math.sqrt(Math.max(0.0064, s)))
        : s > 0.75
          ? Math.min(0.92, 1 - Math.sqrt(Math.max(0.0064, 1 - s)))
          : 0.5;

    const denom = 2 * u * (1 - u);
    const oneMinusU = 1 - u;
    const p1Quad: PointMm = {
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
      const xMm = mt * mt * a.xMm + 2 * mt * t * p1Quad.xMm + t * t * b.xMm;
      const yMm = mt * mt * a.yMm + 2 * mt * t * p1Quad.yMm + t * t * b.yMm;
      if (i > 0) {
        accLen += Math.hypot(xMm - prevX, yMm - prevY);
      }
      const dx = 2 * mt * (p1Quad.xMm - a.xMm) + 2 * t * (b.xMm - p1Quad.xMm);
      const dy = 2 * mt * (p1Quad.yMm - a.yMm) + 2 * t * (b.yMm - p1Quad.yMm);
      const angle = Math.hypot(dx, dy) > 1e-6 ? Math.atan2(dy, dx) : chordAngle;
      lut.push({ t, xMm, yMm, len: accLen, angle });
      prevX = xMm;
      prevY = yMm;
    }

    const tx0 = p1Quad.xMm - a.xMm;
    const ty0 = p1Quad.yMm - a.yMm;
    const txU = 2 * oneMinusU * (p1Quad.xMm - a.xMm) + 2 * u * (b.xMm - p1Quad.xMm);
    const tyU = 2 * oneMinusU * (p1Quad.yMm - a.yMm) + 2 * u * (b.yMm - p1Quad.yMm);
    const tx1 = b.xMm - p1Quad.xMm;
    const ty1 = b.yMm - p1Quad.yMm;

    const ddx = 2 * (a.xMm - 2 * p1Quad.xMm + b.xMm);
    const ddy = 2 * (a.yMm - 2 * p1Quad.yMm + b.yMm);
    const speedU = Math.hypot(txU, tyU);
    const cross2 = Math.abs(txU * ddy - tyU * ddx);
    const rawLocalR = cross2 > 1e-4 ? (speedU * speedU * speedU) / cross2 : Infinity;
    const localRadiusMm =
      Number.isFinite(rawLocalR) && rawLocalR <= 2500 ? rawLocalR : undefined;

    // Degree-elevate to single cubic Bezier for unified rendering
    const c1: PointMm = {
      xMm: a.xMm + (2 / 3) * (p1Quad.xMm - a.xMm),
      yMm: a.yMm + (2 / 3) * (p1Quad.yMm - a.yMm),
    };
    const c2: PointMm = {
      xMm: b.xMm + (2 / 3) * (p1Quad.xMm - b.xMm),
      yMm: b.yMm + (2 / 3) * (p1Quad.yMm - b.yMm),
    };

    return {
      isLine: false,
      p1: p1Quad,
      u,
      lengthMm: accLen,
      localRadiusMm,
      lut,
      segments: [{ p0: a, p1: c1, p2: c2, p3: b }],
      nodeTs: [0, u, 1],
      nodeTangents: [
        normalizeVec(tx0, ty0, chordUnit.vx, chordUnit.vy),
        normalizeVec(txU, tyU, chordUnit.vx, chordUnit.vy),
        normalizeVec(tx1, ty1, chordUnit.vx, chordUnit.vy),
      ],
      nodeRadiiMm: [localRadiusMm],
    };
  }

  // Multi-point (or locked) curve: Centripetal Cubic Hermite Spline
  const nodes: PointMm[] = [a, ...bends, b];
  const numNodes = nodes.length;
  const numSegs = numNodes - 1;

  const segLens: number[] = [];
  const segDirs: Array<{ vx: number; vy: number }> = [];
  for (let i = 0; i < numSegs; i++) {
    const dx = nodes[i + 1].xMm - nodes[i].xMm;
    const dy = nodes[i + 1].yMm - nodes[i].yMm;
    const d = Math.max(0.05, Math.hypot(dx, dy));
    segLens.push(d);
    segDirs.push(normalizeVec(dx, dy, chordUnit.vx, chordUnit.vy));
  }

  const nodeTangents: Array<{ vx: number; vy: number }> = new Array(numNodes);

  // 1. Interior tangents (index 1 .. numNodes - 2)
  for (let i = 1; i <= numNodes - 2; i++) {
    const bend = bends[i - 1];
    if (bend.locked && bend.lockedTangent) {
      nodeTangents[i] = normalizeVec(
        bend.lockedTangent.vx,
        bend.lockedTangent.vy,
        segDirs[i - 1].vx,
        segDirs[i - 1].vy
      );
      continue;
    }

    const dt1 = Math.sqrt(segLens[i - 1]);
    const dt2 = Math.sqrt(segLens[i]);
    const s1x = (nodes[i].xMm - nodes[i - 1].xMm) / dt1;
    const s1y = (nodes[i].yMm - nodes[i - 1].yMm) / dt1;
    const s2x = (nodes[i + 1].xMm - nodes[i].xMm) / dt2;
    const s2y = (nodes[i + 1].yMm - nodes[i].yMm) / dt2;
    const tx = (s1x * dt2 + s2x * dt1) / (dt1 + dt2);
    const ty = (s1y * dt2 + s2y * dt1) / (dt1 + dt2);
    nodeTangents[i] = normalizeVec(
      tx,
      ty,
      nodes[i + 1].xMm - nodes[i - 1].xMm,
      nodes[i + 1].yMm - nodes[i - 1].yMm
    );
  }

  // 2. Endpoint tangents via natural chord reflection (depends ONLY on adjacent node+tangent!)
  const reflectAcrossChord = (
    tVec: { vx: number; vy: number },
    chordDir: { vx: number; vy: number }
  ) => {
    const dot = tVec.vx * chordDir.vx + tVec.vy * chordDir.vy;
    const rx = 2 * dot * chordDir.vx - tVec.vx;
    const ry = 2 * dot * chordDir.vy - tVec.vy;
    const res = normalizeVec(rx, ry, chordDir.vx, chordDir.vy);
    if (res.vx * chordDir.vx + res.vy * chordDir.vy < 0.1) {
      return normalizeVec(res.vx + chordDir.vx * 0.5, res.vy + chordDir.vy * 0.5, chordDir.vx, chordDir.vy);
    }
    return res;
  };

  nodeTangents[0] = reflectAcrossChord(nodeTangents[1], segDirs[0]);
  nodeTangents[numNodes - 1] = reflectAcrossChord(
    nodeTangents[numNodes - 2],
    segDirs[numSegs - 1]
  );

  // 3. Build cubic Bezier segments
  const segments: CurveSegmentBezier[] = [];
  for (let i = 0; i < numSegs; i++) {
    const d = segLens[i];
    const e = segDirs[i];
    const u0 = nodeTangents[i];
    const u1 = nodeTangents[i + 1];

    const dot0 = Math.max(0.45, Math.min(1, u0.vx * e.vx + u0.vy * e.vy));
    const dot1 = Math.max(0.45, Math.min(1, u1.vx * e.vx + u1.vy * e.vy));
    const lenOut = Math.min(d * 0.46, d / (3 * dot0));
    const lenIn = Math.min(d * 0.46, d / (3 * dot1));

    const p0 = nodes[i];
    const p3 = nodes[i + 1];
    const p1: PointMm = {
      xMm: p0.xMm + u0.vx * lenOut,
      yMm: p0.yMm + u0.vy * lenOut,
    };
    const p2: PointMm = {
      xMm: p3.xMm - u1.vx * lenIn,
      yMm: p3.yMm - u1.vy * lenIn,
    };
    segments.push({ p0, p1, p2, p3 });
  }

  // 4. Arc-length lookup table across all segments
  const subSteps = 36;
  const lut: CurveLutEntry[] = [];
  let accLen = 0;
  let prevX = a.xMm;
  let prevY = a.yMm;
  const nodeTs: number[] = [0];

  for (let sIdx = 0; sIdx < numSegs; sIdx++) {
    const seg = segments[sIdx];
    const startStep = sIdx === 0 ? 0 : 1;
    for (let j = startStep; j <= subSteps; j++) {
      const localT = j / subSteps;
      const globalT = (sIdx + localT) / numSegs;
      const pt = cubicBezierPoint(seg, localT);
      if (lut.length > 0) {
        accLen += Math.hypot(pt.xMm - prevX, pt.yMm - prevY);
      }
      const d1 = cubicBezierDeriv1(seg, localT);
      const angle =
        Math.hypot(d1.dx, d1.dy) > 1e-6
          ? Math.atan2(d1.dy, d1.dx)
          : Math.atan2(segDirs[sIdx].vy, segDirs[sIdx].vx);
      lut.push({ t: globalT, xMm: pt.xMm, yMm: pt.yMm, len: accLen, angle });
      prevX = pt.xMm;
      prevY = pt.yMm;
    }
    nodeTs.push((sIdx + 1) / numSegs);
  }

  const nodeRadiiMm: Array<number | undefined> = [];
  for (let i = 1; i <= numNodes - 2; i++) {
    const rLeft = cubicBezierCurvatureRadius(segments[i - 1], 1);
    const rRight = cubicBezierCurvatureRadius(segments[i], 0);
    if (rLeft !== undefined && rRight !== undefined) {
      nodeRadiiMm.push((rLeft + rRight) / 2);
    } else {
      nodeRadiiMm.push(rLeft ?? rRight);
    }
  }

  return {
    isLine: false,
    p1: segments[0].p1,
    u: nodeTs[1] ?? 0.5,
    lengthMm: accLen,
    localRadiusMm: nodeRadiiMm[0],
    lut,
    segments,
    nodeTs,
    nodeTangents,
    nodeRadiiMm,
  };
}

/**
 * Convenience wrapper for 3-point curve solving (single middle control point).
 */
export function solveCurveFromThreePoints(
  a: PointMm,
  m: PointMm,
  b: PointMm
): CurveSolveResult {
  return solveCurveFromPoints(a, [m], b);
}

/**
 * Insert a new bend point along the curve/arc in topological order (matching parametric pathT in [0, 1]).
 */
export function insertCurveBendAtPathT(
  draft: { kind: ShapeKind; a: PointMm; m: PointMm; b: PointMm; bends?: CurveBendPoint[] },
  newPoint: PointMm,
  pathT: number
): { bends: CurveBendPoint[]; insertedIndex: number } {
  const newBend: CurveBendPoint = { xMm: newPoint.xMm, yMm: newPoint.yMm };

  if (draft.kind === 'line') {
    return { bends: [newBend], insertedIndex: 0 };
  }

  if (draft.kind === 'arc') {
    const arc = solveArcFromThreePoints(draft.a, draft.m, draft.b);
    let mT = 0.5;
    if (!arc.isLine && Math.abs(arc.deltaAngle) > 1e-4) {
      const angM = Math.atan2(draft.m.yMm - arc.cy, draft.m.xMm - arc.cx);
      const rel =
        arc.deltaAngle >= 0
          ? normalizeAngle0To2Pi(angM - arc.startAngle)
          : normalizeAngle0To2Pi(arc.startAngle - angM);
      mT = Math.max(0.05, Math.min(0.95, rel / Math.abs(arc.deltaAngle)));
    }
    const existing: CurveBendPoint = { xMm: draft.m.xMm, yMm: draft.m.yMm };
    return pathT < mT
      ? { bends: [newBend, existing], insertedIndex: 0 }
      : { bends: [existing, newBend], insertedIndex: 1 };
  }

  const currentBends = getCurveBends(draft).map((bp) => ({ ...bp }));
  const solved = solveCurveFromPoints(draft.a, currentBends, draft.b);
  let insertIdx = currentBends.length;
  for (let i = 0; i < currentBends.length; i++) {
    const nodeT = solved.nodeTs[i + 1] ?? (i + 1) / (currentBends.length + 1);
    if (pathT < nodeT) {
      insertIdx = i;
      break;
    }
  }
  const nextBends = [...currentBends];
  nextBends.splice(insertIdx, 0, newBend);
  return { bends: nextBends, insertedIndex: insertIdx };
}

/**
 * Lock or unlock a bend point (freezing both its position and local curve tangent).
 * Automatically promotes 'arc' to 'curve' when locking so subsequent edits preserve the fixed radius.
 */
export function toggleCurveBendLock(
  draft: { kind: ShapeKind; a: PointMm; m: PointMm; b: PointMm; bends?: CurveBendPoint[] },
  bendIndex: number
): { kind: ShapeKind; bends: CurveBendPoint[]; locked: boolean } {
  const baseBends: CurveBendPoint[] =
    draft.kind === 'arc'
      ? [{ xMm: draft.m.xMm, yMm: draft.m.yMm }]
      : getCurveBends(draft).map((bp) => ({ ...bp }));

  const idx = Math.max(0, Math.min(baseBends.length - 1, bendIndex));
  const target = baseBends[idx];
  const nextLocked = !target.locked;

  if (!nextLocked) {
    baseBends[idx] = { xMm: target.xMm, yMm: target.yMm, locked: false };
    return {
      kind: draft.kind === 'arc' ? 'curve' : draft.kind,
      bends: baseBends,
      locked: false,
    };
  }

  let tangent: { vx: number; vy: number } = normalizeVec(
    draft.b.xMm - draft.a.xMm,
    draft.b.yMm - draft.a.yMm
  );

  if (draft.kind === 'arc') {
    const arc = solveArcFromThreePoints(draft.a, draft.m, draft.b);
    if (!arc.isLine) {
      const angM = Math.atan2(target.yMm - arc.cy, target.xMm - arc.cx);
      const tOffset = arc.deltaAngle >= 0 ? Math.PI / 2 : -Math.PI / 2;
      tangent = {
        vx: Math.cos(angM + tOffset),
        vy: Math.sin(angM + tOffset),
      };
    }
  } else {
    const solved = solveCurveFromPoints(draft.a, baseBends, draft.b);
    const nodeTan = solved.nodeTangents[idx + 1];
    if (nodeTan) {
      tangent = { vx: nodeTan.vx, vy: nodeTan.vy };
    }
  }

  baseBends[idx] = {
    xMm: target.xMm,
    yMm: target.yMm,
    locked: true,
    lockedTangent: tangent,
  };

  return {
    kind: draft.kind === 'line' ? 'curve' : draft.kind === 'arc' ? 'curve' : draft.kind,
    bends: baseBends,
    locked: true,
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
 * Find the closest point along a line, circular arc, or multi-bend curve
 * so the user can grab, bend, or insert new bend points anywhere along the path.
 */
export function findClosestPointOnDraftPath(
  kind: ShapeKind,
  a: PointMm,
  m: PointMm,
  b: PointMm,
  targetMm: PointMm,
  bends?: CurveBendPoint[]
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
    const activeBends = bends && bends.length > 0 ? bends : [m];
    const solved = solveCurveFromPoints(a, activeBends, b);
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
      for (const entry of solved.lut) {
        samples.push({ xMm: entry.xMm, yMm: entry.yMm, t: entry.t });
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
 * Sample evenly distributed points along a line, 3-point circular arc, or multi-bend curve
 * from A to B so both endpoints align cleanly and interior spacing matches overlapPercent closely.
 */
export function sampleEvenPointsOnLineOrArc(
  kind: 'line' | 'arc' | 'curve',
  a: PointMm,
  m: PointMm,
  b: PointMm,
  diameterMm: number,
  overlapPercent: number,
  bends?: CurveBendPoint[],
  selectedBendIndex?: number
): {
  points: SampledSequinPose[];
  stepMm: number;
  lengthMm: number;
  arc: ArcSolveResult;
  radiusMm?: number;
} {
  const nominalStep = Math.max(0.5, diameterMm * (1 - overlapPercent / 100));

  if (kind === 'curve') {
    const activeBends = bends && bends.length > 0 ? bends : [m];
    const curve = solveCurveFromPoints(a, activeBends, b);
    const lengthMm = curve.lengthMm;
    const activeR =
      selectedBendIndex !== undefined &&
      selectedBendIndex >= 0 &&
      selectedBendIndex < curve.nodeRadiiMm.length
        ? curve.nodeRadiiMm[selectedBendIndex]
        : curve.localRadiusMm;

    const fallbackArc: ArcSolveResult = {
      isLine: curve.isLine,
      cx: 0,
      cy: 0,
      radiusMm: activeR ?? Infinity,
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
        radiusMm: activeR,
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
      radiusMm: activeR,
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
    const base: Omit<AlignDraft, 'overlapPercent'> = {
      kind: draftKind,
      sequinIds,
      a: aPt,
      m: mPt,
      b: bPt,
      bends: draftKind === 'curve' ? [{ xMm: mPt.xMm, yMm: mPt.yMm }] : undefined,
    };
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
  draft: Pick<AlignDraft, 'kind' | 'sequinIds' | 'a' | 'm' | 'b' | 'bends'>,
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
    const curve = solveCurveFromPoints(draft.a, getCurveBends(draft), draft.b);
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
      ? Math.max(0.5, solveCurveFromPoints(draft.a, getCurveBends(draft), draft.b).lengthMm)
      : Math.max(0.5, solveArcFromThreePoints(draft.a, draft.m, draft.b).lengthMm);
  const targetLengthMm = Math.max(0.5, (n - 1) * targetStepMm);
  const scale = targetLengthMm / curLen;
  const pivot = midpointMm(draft.a, draft.b);
  const scalePt = (p: PointMm): PointMm => ({
    xMm: pivot.xMm + (p.xMm - pivot.xMm) * scale,
    yMm: pivot.yMm + (p.yMm - pivot.yMm) * scale,
  });
  const nextBends = draft.bends?.map((bp) => ({
    ...bp,
    ...scalePt(bp),
  }));

  return {
    ...draft,
    a: scalePt(draft.a),
    m: nextBends && nextBends.length > 0 ? { xMm: nextBends[0].xMm, yMm: nextBends[0].yMm } : scalePt(draft.m),
    b: scalePt(draft.b),
    bends: nextBends,
    overlapPercent: clampedOverlap,
  };
}

/**
 * Compute evenly spaced aligned coordinates for the selected existing sequins
 * according to the current AlignDraft geometry while preserving spatial order.
 */
export function computeAlignedSequinUpdates(
  sequinsById: Map<string, SequinItem>,
  draft: AlignDraft,
  selectedBendIndex?: number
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
    const activeBends = getCurveBends(draft);
    const curve = solveCurveFromPoints(draft.a, activeBends, draft.b);
    const activeR =
      selectedBendIndex !== undefined &&
      selectedBendIndex >= 0 &&
      selectedBendIndex < curve.nodeRadiiMm.length
        ? curve.nodeRadiiMm[selectedBendIndex]
        : curve.localRadiusMm;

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
        radiusMm: activeR,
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
    const activeBends = getCurveBends(draft);
    const curve = solveCurveFromPoints(draft.a, activeBends, draft.b);
    if (!curve.isLine) {
      const normalShift = (
        p: PointMm,
        tangent: { vx: number; vy: number }
      ): PointMm => ({
        xMm: p.xMm + -tangent.vy * stepMm * side,
        yMm: p.yMm + tangent.vx * stepMm * side,
      });

      const nextA = normalShift(draft.a, curve.nodeTangents[0]);
      const nextB = normalShift(
        draft.b,
        curve.nodeTangents[curve.nodeTangents.length - 1]
      );
      const nextBends: CurveBendPoint[] = activeBends.map((bp, i) => ({
        ...bp,
        ...normalShift(bp, curve.nodeTangents[i + 1] ?? curve.nodeTangents[0]),
      }));

      return {
        ...draft,
        offsetSide: side,
        a: nextA,
        m: nextBends[0]
          ? { xMm: nextBends[0].xMm, yMm: nextBends[0].yMm }
          : draft.m,
        b: nextB,
        bends: nextBends,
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

