import React, { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { ExplodablePart } from '../ExplodablePart';
import { getWatchMaterials } from '../materials';
import { useWatchStore } from '../../store/watchStore';

/**
 * STRICT SCENE COORDINATE CONTRACT (1 unit = 10 mm)
 * - Dial faces +Z | 12h = +Y | 3h = +X | Caseback = -Z
 * - Dial radius = 1.52, base plane at z = +0.24
 * - Authentic Calibre 4130 tri-compax geometry:
 *   3h & 9h subdials sit slightly above horizontal meridian (y = +0.06)
 */
const DIAL_RADIUS = 1.52;
const DIAL_THICKNESS = 0.04;
const DIAL_SURFACE_Z = 0.24;

const SUBDIAL_RADIUS = 0.38;
const SUBDIAL_3H = { x: 0.66, y: 0.06 } as const; // 30-min chronograph counter
const SUBDIAL_6H = { x: 0.0, y: -0.68 } as const; // Continuous small seconds
const SUBDIAL_9H = { x: -0.66, y: 0.06 } as const; // 12-hr chronograph counter

const NUMERAL_RADIUS = 1.155;
const RACING_RED_HEX = '#d42028';
const RACING_RED_BRIGHT = '#e2262e';

type Point2 = [number, number];

// ============================================================================
// DETERMINISTIC PRNG FOR TEXTURES
// ============================================================================
function createRng(seedInit: number): () => number {
  let seed = seedInit >>> 0;
  return () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };
}

// ============================================================================
// 2D POLYGON & VECTOR GLYPH BUILDERS (3D APPLIED RACING ARABIC NUMERALS)
// ============================================================================
function signedArea(pts: Point2[]): number {
  let area = 0;
  for (let i = 0; i < pts.length; i++) {
    const [x1, y1] = pts[i];
    const [x2, y2] = pts[(i + 1) % pts.length];
    area += x1 * y2 - x2 * y1;
  }
  return area * 0.5;
}

function ensureWinding(pts: Point2[], ccw: boolean): Point2[] {
  const area = signedArea(pts);
  if ((ccw && area < 0) || (!ccw && area > 0)) {
    return [...pts].reverse();
  }
  return pts;
}

/**
 * Adds a closed polygon with subtly rounded corners to a THREE.Shape or THREE.Path.
 */
function traceRoundedPolygon(
  target: THREE.Path,
  rawPts: Point2[],
  cornerRadius: number,
  ccw: boolean
): void {
  const pts = ensureWinding(rawPts, ccw);
  const n = pts.length;
  if (n < 3) return;

  for (let i = 0; i < n; i++) {
    const prev = pts[(i - 1 + n) % n];
    const curr = pts[i];
    const next = pts[(i + 1) % n];

    const v1x = prev[0] - curr[0];
    const v1y = prev[1] - curr[1];
    const len1 = Math.hypot(v1x, v1y);

    const v2x = next[0] - curr[0];
    const v2y = next[1] - curr[1];
    const len2 = Math.hypot(v2x, v2y);

    const r = Math.min(cornerRadius, len1 * 0.35, len2 * 0.35);

    const pStartX = curr[0] + (v1x / (len1 || 1)) * r;
    const pStartY = curr[1] + (v1y / (len1 || 1)) * r;
    const pEndX = curr[0] + (v2x / (len2 || 1)) * r;
    const pEndY = curr[1] + (v2y / (len2 || 1)) * r;

    if (i === 0) {
      target.moveTo(pStartX, pStartY);
    } else {
      target.lineTo(pStartX, pStartY);
    }
    if (r > 0.0005) {
      target.quadraticCurveTo(curr[0], curr[1], pEndX, pEndY);
    } else {
      target.lineTo(curr[0], curr[1]);
    }
  }
  target.closePath();
}

function buildRoundedShape(
  outerPts: Point2[],
  holesPts: Point2[][] = [],
  cornerRadius = 0.032
): THREE.Shape {
  const shape = new THREE.Shape();
  traceRoundedPolygon(shape, outerPts, cornerRadius, true);
  for (const hPts of holesPts) {
    const hole = new THREE.Path();
    traceRoundedPolygon(hole, hPts, cornerRadius * 0.72, false);
    shape.holes.push(hole);
  }
  return shape;
}

/**
 * Expands an open polyline into a clean uniform-width mitered closed polygon
 * with optional end-cap inset (used so the Chromalight lume sits inside a
 * uniform 18k white-gold perimeter border on every stroke and endcap).
 */
function createStrokePolygon(
  centerline: Point2[],
  halfWidth: number,
  capInset = 0
): Point2[] {
  const n = centerline.length;
  const pts: Point2[] = centerline.map(([x, y]) => [x, y]);

  if (capInset > 0 && n >= 2) {
    // Inset start point
    const dx0 = pts[1][0] - pts[0][0];
    const dy0 = pts[1][1] - pts[0][1];
    const len0 = Math.hypot(dx0, dy0) || 1;
    pts[0] = [pts[0][0] + (dx0 / len0) * capInset, pts[0][1] + (dy0 / len0) * capInset];

    // Inset end point
    const dx1 = pts[n - 1][0] - pts[n - 2][0];
    const dy1 = pts[n - 1][1] - pts[n - 2][1];
    const len1 = Math.hypot(dx1, dy1) || 1;
    pts[n - 1] = [
      pts[n - 1][0] - (dx1 / len1) * capInset,
      pts[n - 1][1] - (dy1 / len1) * capInset,
    ];
  }

  const left: Point2[] = [];
  const right: Point2[] = [];

  for (let i = 0; i < n; i++) {
    if (i === 0) {
      const dx = pts[1][0] - pts[0][0];
      const dy = pts[1][1] - pts[0][1];
      const len = Math.hypot(dx, dy) || 1;
      const nx = -dy / len;
      const ny = dx / len;
      left.push([pts[0][0] + nx * halfWidth, pts[0][1] + ny * halfWidth]);
      right.push([pts[0][0] - nx * halfWidth, pts[0][1] - ny * halfWidth]);
    } else if (i === n - 1) {
      const dx = pts[n - 1][0] - pts[n - 2][0];
      const dy = pts[n - 1][1] - pts[n - 2][1];
      const len = Math.hypot(dx, dy) || 1;
      const nx = -dy / len;
      const ny = dx / len;
      left.push([pts[n - 1][0] + nx * halfWidth, pts[n - 1][1] + ny * halfWidth]);
      right.push([pts[n - 1][0] - nx * halfWidth, pts[n - 1][1] - ny * halfWidth]);
    } else {
      const dx1 = pts[i][0] - pts[i - 1][0];
      const dy1 = pts[i][1] - pts[i - 1][1];
      const len1 = Math.hypot(dx1, dy1) || 1;
      const n1x = -dy1 / len1;
      const n1y = dx1 / len1;

      const dx2 = pts[i + 1][0] - pts[i][0];
      const dy2 = pts[i + 1][1] - pts[i][1];
      const len2 = Math.hypot(dx2, dy2) || 1;
      const n2x = -dy2 / len2;
      const n2y = dx2 / len2;

      let bx = n1x + n2x;
      let by = n1y + n2y;
      const bLen = Math.hypot(bx, by);
      if (bLen < 0.001) {
        bx = n1x;
        by = n1y;
      } else {
        bx /= bLen;
        by /= bLen;
      }

      const denom = Math.max(0.46, bx * n2x + by * n2y);
      const miter = halfWidth / denom;
      left.push([pts[i][0] + bx * miter, pts[i][1] + by * miter]);
      right.push([pts[i][0] - bx * miter, pts[i][1] - by * miter]);
    }
  }

  return [...left, ...right.reverse()];
}

interface DigitShapes {
  outer: THREE.Shape;
  lume: THREE.Shape;
}

/**
 * Generates authentic Ref. 116509 squared-motorsport Arabic numeral shapes
 * normalized to x in [-0.46, +0.46], y in [-0.50, +0.50], paired with
 * exact concentrically inset Chromalight lume shapes.
 */
function buildRacingDigitShapes(digit: string): DigitShapes {
  const outerHW = 0.112;
  const lumeHW = 0.052;
  const lumeCapInset = 0.058;

  switch (digit) {
    case '1': {
      const path: Point2[] = [
        [-0.22, 0.21],
        [0.06, 0.34],
        [0.06, -0.45],
      ];
      return {
        outer: buildRoundedShape(createStrokePolygon(path, outerHW, 0), [], 0.025),
        lume: buildRoundedShape(createStrokePolygon(path, lumeHW, lumeCapInset), [], 0.014),
      };
    }
    case '2': {
      const path: Point2[] = [
        [-0.33, 0.21],
        [-0.33, 0.38],
        [0.33, 0.38],
        [0.33, 0.05],
        [-0.33, -0.09],
        [-0.33, -0.38],
        [0.38, -0.38],
      ];
      return {
        outer: buildRoundedShape(createStrokePolygon(path, outerHW, 0), [], 0.042),
        lume: buildRoundedShape(createStrokePolygon(path, lumeHW, lumeCapInset), [], 0.022),
      };
    }
    case '4': {
      const outerPts: Point2[] = [
        [0.09, -0.48],
        [0.31, -0.48],
        [0.31, -0.25],
        [0.44, -0.25],
        [0.44, -0.03],
        [0.31, -0.03],
        [0.31, 0.48],
        [0.0, 0.48],
        [-0.46, -0.05],
        [-0.46, -0.25],
        [0.09, -0.25],
      ];
      const outerHole: Point2[] = [
        [-0.15, -0.03],
        [0.09, 0.24],
        [0.09, -0.03],
      ];
      const lumePts: Point2[] = [
        [0.15, -0.42],
        [0.25, -0.42],
        [0.25, -0.19],
        [0.38, -0.19],
        [0.38, -0.09],
        [0.25, -0.09],
        [0.25, 0.42],
        [0.04, 0.42],
        [-0.38, -0.05],
        [-0.38, -0.19],
        [0.15, -0.19],
      ];
      const lumeHole: Point2[] = [
        [-0.23, -0.09],
        [0.15, 0.34],
        [0.15, -0.09],
      ];
      return {
        outer: buildRoundedShape(outerPts, [outerHole], 0.024),
        lume: buildRoundedShape(lumePts, [lumeHole], 0.012),
      };
    }
    case '5': {
      const path: Point2[] = [
        [0.35, 0.38],
        [-0.33, 0.38],
        [-0.33, 0.04],
        [0.33, 0.04],
        [0.33, -0.38],
        [-0.35, -0.38],
      ];
      return {
        outer: buildRoundedShape(createStrokePolygon(path, outerHW, 0), [], 0.042),
        lume: buildRoundedShape(createStrokePolygon(path, lumeHW, lumeCapInset), [], 0.022),
      };
    }
    case '7': {
      const path: Point2[] = [
        [-0.36, 0.38],
        [0.26, 0.38],
        [-0.15, -0.44],
      ];
      return {
        outer: buildRoundedShape(createStrokePolygon(path, outerHW, 0), [], 0.026),
        lume: buildRoundedShape(createStrokePolygon(path, lumeHW, lumeCapInset), [], 0.014),
      };
    }
    case '8': {
      const outerPts: Point2[] = [
        [-0.45, -0.49],
        [0.45, -0.49],
        [0.45, -0.07],
        [0.40, 0.01],
        [0.44, 0.09],
        [0.44, 0.49],
        [-0.44, 0.49],
        [-0.44, 0.09],
        [-0.40, 0.01],
        [-0.45, -0.07],
      ];
      const upperHoleOuter: Point2[] = [
        [-0.22, 0.11],
        [0.22, 0.11],
        [0.22, 0.28],
        [-0.22, 0.28],
      ];
      const lowerHoleOuter: Point2[] = [
        [-0.23, -0.28],
        [0.23, -0.28],
        [0.23, -0.10],
        [-0.23, -0.10],
      ];

      const lumePts: Point2[] = [
        [-0.39, -0.43],
        [0.39, -0.43],
        [0.39, -0.06],
        [0.35, 0.01],
        [0.38, 0.08],
        [0.38, 0.43],
        [-0.38, 0.43],
        [-0.38, 0.08],
        [-0.35, 0.01],
        [-0.39, -0.06],
      ];
      const upperHoleLume: Point2[] = [
        [-0.28, 0.055],
        [0.28, 0.055],
        [0.28, 0.335],
        [-0.28, 0.335],
      ];
      const lowerHoleLume: Point2[] = [
        [-0.29, -0.335],
        [0.29, -0.335],
        [0.29, -0.045],
        [-0.29, -0.045],
      ];
      return {
        outer: buildRoundedShape(outerPts, [upperHoleOuter, lowerHoleOuter], 0.05),
        lume: buildRoundedShape(lumePts, [upperHoleLume, lowerHoleLume], 0.028),
      };
    }
    case '0':
    default: {
      const outerPts: Point2[] = [
        [-0.44, -0.49],
        [0.44, -0.49],
        [0.44, 0.49],
        [-0.44, 0.49],
      ];
      const outerHole: Point2[] = [
        [-0.21, -0.26],
        [0.21, -0.26],
        [0.21, 0.26],
        [-0.21, 0.26],
      ];
      const lumePts: Point2[] = [
        [-0.38, -0.43],
        [0.38, -0.43],
        [0.38, 0.43],
        [-0.38, 0.43],
      ];
      const lumeHole: Point2[] = [
        [-0.27, -0.32],
        [0.27, -0.32],
        [0.27, 0.32],
        [-0.27, 0.32],
      ];
      return {
        outer: buildRoundedShape(outerPts, [outerHole], 0.075),
        lume: buildRoundedShape(lumePts, [lumeHole], 0.045),
      };
    }
  }
}

// ============================================================================
// PROCEDURAL CANVAS TEXTURES (2048x2048 MAIN DIAL + 1024x1024 SUBDIALS)
// ============================================================================

/**
 * Helper to draw evenly spaced tracked text centered horizontally.
 */
function drawTrackedText(
  ctx: CanvasRenderingContext2D,
  text: string,
  cx: number,
  cy: number,
  trackingPx: number
): void {
  const chars = Array.from(text);
  const widths = chars.map((ch) => ctx.measureText(ch).width);
  const totalWidth =
    widths.reduce((acc, w) => acc + w, 0) + trackingPx * Math.max(0, chars.length - 1);

  let x = cx - totalWidth * 0.5;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  for (let i = 0; i < chars.length; i++) {
    ctx.fillText(chars[i], x, cy);
    x += widths[i] + trackingPx;
  }
}

/**
 * Draws text curved along a circular arc around (cx, cy).
 * angleRad = 0 is 12 o'clock (top), positive goes clockwise.
 */
function drawCurvedText(
  ctx: CanvasRenderingContext2D,
  text: string,
  cx: number,
  cy: number,
  radius: number,
  centerAngleRad: number,
  charSpacingRad: number,
  flipBottom = false
): void {
  const chars = Array.from(text);
  const halfSpan = ((chars.length - 1) * charSpacingRad) * 0.5;

  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  for (let i = 0; i < chars.length; i++) {
    const angle = flipBottom
      ? centerAngleRad + halfSpan - i * charSpacingRad
      : centerAngleRad - halfSpan + i * charSpacingRad;

    const px = cx + Math.sin(angle) * radius;
    const py = cy - Math.cos(angle) * radius;

    ctx.save();
    ctx.translate(px, py);
    ctx.rotate(flipBottom ? angle - Math.PI : angle);
    ctx.fillText(chars[i], 0, 0);
    ctx.restore();
  }
}

/**
 * 2048x2048 Ref. 116509 Black Arabic "Racing" Dial CanvasTexture.
 * Exact planar CircleGeometry UV mapping:
 *   world (x, y) -> canvas (1024 + (x / DIAL_RADIUS) * 1024, 1024 - (y / DIAL_RADIUS) * 1024)
 */
function createMainDialTexture(): THREE.CanvasTexture | null {
  if (typeof document === 'undefined') return null;

  const size = 2048;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  const cx = size / 2;
  const cy = size / 2;
  const pxPerUnit = (size / 2) / DIAL_RADIUS;
  const toX = (wx: number) => cx + wx * pxPerUnit;
  const toY = (wy: number) => cy - wy * pxPerUnit;
  const toR = (wr: number) => wr * pxPerUnit;

  // 1. Rich satin-matte charcoal-black dial base with subtle radial depth
  const baseGrad = ctx.createRadialGradient(cx, cy - 120, 40, cx, cy, size * 0.52);
  baseGrad.addColorStop(0, '#181a20');
  baseGrad.addColorStop(0.55, '#121318');
  baseGrad.addColorStop(0.88, '#0e0f13');
  baseGrad.addColorStop(1, '#090a0d');
  ctx.fillStyle = baseGrad;
  ctx.fillRect(0, 0, size, size);

  // Subtle sunburst micro-sheen & fine matte lacquer grain
  const rng = createRng(1165091);
  ctx.save();
  ctx.translate(cx, cy);
  for (let i = 0; i < 480; i++) {
    const a = (i / 480) * Math.PI * 2;
    const alpha = 0.012 + rng() * 0.016;
    ctx.strokeStyle =
      i % 2 === 0 ? `rgba(255,255,255,${alpha})` : `rgba(0,0,0,${alpha * 1.4})`;
    ctx.lineWidth = 1.5 + rng() * 2.5;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(Math.cos(a) * size * 0.52, Math.sin(a) * size * 0.52);
    ctx.stroke();
  }
  ctx.restore();

  // Ultra-fine satin grain dots
  for (let i = 0; i < 4500; i++) {
    const gx = rng() * size;
    const gy = rng() * size;
    const bright = rng() > 0.5 ? 255 : 0;
    ctx.fillStyle = `rgba(${bright},${bright},${bright},0.025)`;
    ctx.fillRect(gx, gy, 2, 2);
  }

  // 2. Subtle concentric snailed micro-groove zones beneath the 3 subdials
  //    (visible when subdial-rings explodes forward, adds authentic machining depth)
  const subdialZones = [SUBDIAL_3H, SUBDIAL_6H, SUBDIAL_9H];
  for (const sd of subdialZones) {
    const sx = toX(sd.x);
    const sy = toY(sd.y);
    const sr = toR(SUBDIAL_RADIUS * 0.99);

    ctx.save();
    ctx.beginPath();
    ctx.arc(sx, sy, sr, 0, Math.PI * 2);
    ctx.fillStyle = '#0c0d11';
    ctx.fill();

    for (let r = 10; r < sr; r += 3.5) {
      ctx.strokeStyle = r % 7 < 3.5 ? 'rgba(255,255,255,0.045)' : 'rgba(0,0,0,0.22)';
      ctx.lineWidth = 1.1;
      ctx.beginPath();
      ctx.arc(sx, sy, r, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.restore();
  }

  // 3. ICONIC RED OUTER RACING 1/5th-SECOND MINUTE TRACK
  const rTrackOuter = toR(1.488);
  const rTrackInner = toR(1.388);
  const rTrackRailInner = toR(1.372);

  // Subtle deep red channel tint
  ctx.save();
  ctx.strokeStyle = 'rgba(212, 32, 40, 0.10)';
  ctx.lineWidth = rTrackOuter - rTrackInner;
  ctx.beginPath();
  ctx.arc(cx, cy, (rTrackOuter + rTrackInner) * 0.5, 0, Math.PI * 2);
  ctx.stroke();

  // Crisp outer & inner crimson track rings
  ctx.strokeStyle = RACING_RED_HEX;
  ctx.lineWidth = 3.2;
  ctx.beginPath();
  ctx.arc(cx, cy, rTrackOuter, 0, Math.PI * 2);
  ctx.stroke();

  ctx.strokeStyle = 'rgba(212, 32, 40, 0.85)';
  ctx.lineWidth = 2.4;
  ctx.beginPath();
  ctx.arc(cx, cy, rTrackInner, 0, Math.PI * 2);
  ctx.stroke();

  ctx.strokeStyle = 'rgba(212, 32, 40, 0.42)';
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  ctx.arc(cx, cy, rTrackRailInner, 0, Math.PI * 2);
  ctx.stroke();

  // 300 precision 1/5th-second ticks (60 seconds * 5 divisions)
  for (let i = 0; i < 300; i++) {
    const angle = (i / 300) * Math.PI * 2; // 0 = 12 o'clock, CW
    const sinA = Math.sin(angle);
    const cosA = -Math.cos(angle);

    const isHour = i % 25 === 0;
    const isSecond = i % 5 === 0;

    if (isHour) {
      // Bold 5-second/hour red bar + crisp tiny white-silver accent pip at outer edge
      ctx.strokeStyle = RACING_RED_BRIGHT;
      ctx.lineWidth = 6.5;
      ctx.beginPath();
      ctx.moveTo(cx + sinA * (rTrackInner - 6), cy + cosA * (rTrackInner - 6));
      ctx.lineTo(cx + sinA * rTrackOuter, cy + cosA * rTrackOuter);
      ctx.stroke();

      // Tiny crisp white-silver inner dot at each hour tick (except 6h where SWISS MADE sits)
      if (i !== 150) {
        ctx.fillStyle = '#eaedf2';
        ctx.beginPath();
        ctx.arc(cx + sinA * (rTrackInner - 14), cy + cosA * (rTrackInner - 14), 3.2, 0, Math.PI * 2);
        ctx.fill();
      }
    } else if (isSecond) {
      // Full 1-second red graduation
      ctx.strokeStyle = RACING_RED_BRIGHT;
      ctx.lineWidth = 4.0;
      ctx.beginPath();
      ctx.moveTo(cx + sinA * rTrackInner, cy + cosA * rTrackInner);
      ctx.lineTo(cx + sinA * rTrackOuter, cy + cosA * rTrackOuter);
      ctx.stroke();
    } else {
      // Fine 1/5th-second racing tick
      ctx.strokeStyle = RACING_RED_HEX;
      ctx.lineWidth = 2.1;
      ctx.beginPath();
      ctx.moveTo(cx + sinA * (rTrackInner + 6), cy + cosA * (rTrackInner + 6));
      ctx.lineTo(cx + sinA * (rTrackOuter - 4), cy + cosA * (rTrackOuter - 4));
      ctx.stroke();
    }
  }
  ctx.restore();

  // 4. AUTHENTIC 12 O'CLOCK ROLEX COSMOGRAPH TYPOGRAPHY
  ctx.save();
  ctx.fillStyle = '#f1f3f7';

  ctx.font = '700 72px Georgia, "Times New Roman", serif';
  drawTrackedText(ctx, 'ROLEX', cx, toY(0.915), 11);

  ctx.font = '600 32px Inter, "Helvetica Neue", Arial, sans-serif';
  drawTrackedText(ctx, 'OYSTER PERPETUAL', cx, toY(0.815), 4.2);

  ctx.font = '500 24px Inter, "Helvetica Neue", Arial, sans-serif';
  drawTrackedText(ctx, 'SUPERLATIVE CHRONOMETER', cx, toY(0.735), 2.5);

  ctx.font = '500 24px Inter, "Helvetica Neue", Arial, sans-serif';
  drawTrackedText(ctx, 'OFFICIALLY CERTIFIED', cx, toY(0.672), 2.6);

  ctx.font = '600 31px Inter, "Helvetica Neue", Arial, sans-serif';
  drawTrackedText(ctx, 'COSMOGRAPH', cx, toY(0.592), 5.2);
  ctx.restore();

  // 5. CURVED RED "DAYTONA" ARCHING DIRECTLY ABOVE THE 6 O'CLOCK SUBDIAL
  ctx.save();
  ctx.fillStyle = RACING_RED_BRIGHT;
  ctx.font = '700 42px Inter, "Helvetica Neue", Arial, sans-serif';
  drawCurvedText(
    ctx,
    'DAYTONA',
    toX(SUBDIAL_6H.x),
    toY(SUBDIAL_6H.y),
    toR(SUBDIAL_RADIUS + 0.068),
    0, // Centered at top of 6h subdial
    0.132,
    false
  );
  ctx.restore();

  // 6. "SWISS MADE" FLANKING THE 6 O'CLOCK MARKER AT BOTTOM EDGE
  ctx.save();
  ctx.fillStyle = '#e5e8ee';
  ctx.font = '600 22px Inter, "Helvetica Neue", Arial, sans-serif';
  const rSwiss = toR(1.33);
  drawCurvedText(ctx, 'SWISS', cx, cy, rSwiss, Math.PI + 0.145, 0.025, true);
  drawCurvedText(ctx, 'MADE', cx, cy, rSwiss, Math.PI - 0.132, 0.025, true);
  ctx.restore();

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 16;
  texture.needsUpdate = true;
  return texture;
}

/**
 * Shared concentric snailing (azurage) bump map for the 3 recessed subdials.
 */
function createSubdialSnailBumpTexture(): THREE.CanvasTexture | null {
  if (typeof document === 'undefined') return null;

  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  const cx = size / 2;
  const cy = size / 2;
  ctx.fillStyle = '#808080';
  ctx.fillRect(0, 0, size, size);

  for (let r = 3; r < size * 0.5; r += 2.2) {
    const shade = Math.round(128 + Math.sin(r * 1.4) * 58);
    ctx.strokeStyle = `rgb(${shade},${shade},${shade})`;
    ctx.lineWidth = 1.3;
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.anisotropy = 8;
  tex.needsUpdate = true;
  return tex;
}

type SubdialKind = 'min30' | 'sec60' | 'hr12';

/**
 * High-res 1024x1024 procedural CanvasTexture for each Daytona subdial:
 * - Matte charcoal snailed base
 * - Vibrant red inner circular accent ring
 * - Crisp radial tick graduations & bold white numerals matching Ref. 116509
 */
function createSubdialTexture(kind: SubdialKind): THREE.CanvasTexture | null {
  if (typeof document === 'undefined') return null;

  const size = 1024;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  const cx = size / 2;
  const cy = size / 2;
  const R = size * 0.5;

  // Matte charcoal-black recessed background
  const bg = ctx.createRadialGradient(cx, cy, 10, cx, cy, R);
  bg.addColorStop(0, '#14151a');
  bg.addColorStop(0.68, '#101116');
  bg.addColorStop(1, '#0b0c10');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, size, size);

  // Fine concentric snailed micro-grooves
  for (let r = 12; r < R; r += 4.2) {
    const bright = r % 8.4 < 4.2;
    ctx.strokeStyle = bright ? 'rgba(255,255,255,0.065)' : 'rgba(0,0,0,0.32)';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.stroke();
  }

  // Vibrant racing-red inner circular chapter ring (matches Ref. 116509 photo!)
  const rRedRing = R * 0.675;
  ctx.strokeStyle = RACING_RED_BRIGHT;
  ctx.lineWidth = 22;
  ctx.beginPath();
  ctx.arc(cx, cy, rRedRing, 0, Math.PI * 2);
  ctx.stroke();

  // Subtle dark inner border & hairline highlight around the red ring
  ctx.strokeStyle = 'rgba(0,0,0,0.45)';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.arc(cx, cy, rRedRing - 12, 0, Math.PI * 2);
  ctx.stroke();

  // Outer graduation ticks + authentic numerals per register
  const rTickOuter = R * 0.945;
  const rNum = R * 0.815;

  if (kind === 'min30') {
    // 3 o'clock: 30-Minute Counter (10, 20, 30)
    for (let i = 0; i < 30; i++) {
      // Skip ticks occupied by 30 (0), 10 (10), 20 (20)
      if (i === 0 || i === 10 || i === 20) continue;
      const a = (i / 30) * Math.PI * 2;
      const sinA = Math.sin(a);
      const cosA = -Math.cos(a);
      const isFive = i % 5 === 0;
      const rIn = isFive ? R * 0.745 : R * 0.825;
      ctx.strokeStyle = isFive ? '#f2f4f8' : 'rgba(230, 233, 238, 0.72)';
      ctx.lineWidth = isFive ? 9.5 : 5.0;
      ctx.beginPath();
      ctx.moveTo(cx + sinA * rIn, cy + cosA * rIn);
      ctx.lineTo(cx + sinA * rTickOuter, cy + cosA * rTickOuter);
      ctx.stroke();
    }

    const labels: Array<{ text: string; angle: number; textRot: number }> = [
      { text: '30', angle: 0, textRot: 0 },
      { text: '10', angle: (10 / 30) * Math.PI * 2, textRot: (10 / 30) * Math.PI * 2 - Math.PI },
      { text: '20', angle: (20 / 30) * Math.PI * 2, textRot: (20 / 30) * Math.PI * 2 - Math.PI },
    ];
    ctx.fillStyle = '#f5f7fa';
    ctx.font = '700 84px Inter, "Helvetica Neue", Arial, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    for (const lbl of labels) {
      const px = cx + Math.sin(lbl.angle) * rNum;
      const py = cy - Math.cos(lbl.angle) * rNum;
      ctx.save();
      ctx.translate(px, py);
      ctx.rotate(lbl.textRot);
      ctx.fillText(lbl.text, 0, 0);
      ctx.restore();
    }
  } else if (kind === 'sec60') {
    // 6 o'clock: Small Seconds (20, 40, 60)
    for (let i = 0; i < 60; i++) {
      // Leave clean space around 60 (0), 20 (20), 40 (40)
      const nearLabel =
        i === 0 || i === 1 || i === 59 ||
        i === 19 || i === 20 || i === 21 ||
        i === 39 || i === 40 || i === 41;
      if (nearLabel) continue;
      const a = (i / 60) * Math.PI * 2;
      const sinA = Math.sin(a);
      const cosA = -Math.cos(a);
      const isTen = i % 10 === 0;
      const isFive = i % 5 === 0;
      const rIn = isTen ? R * 0.745 : isFive ? R * 0.79 : R * 0.855;
      ctx.strokeStyle = isTen ? '#f2f4f8' : isFive ? '#dcdfe6' : 'rgba(218, 222, 228, 0.58)';
      ctx.lineWidth = isTen ? 9.5 : isFive ? 6.0 : 3.2;
      ctx.beginPath();
      ctx.moveTo(cx + sinA * rIn, cy + cosA * rIn);
      ctx.lineTo(cx + sinA * rTickOuter, cy + cosA * rTickOuter);
      ctx.stroke();
    }

    const labels: Array<{ text: string; angle: number; textRot: number }> = [
      { text: '60', angle: 0, textRot: 0 },
      { text: '20', angle: (20 / 60) * Math.PI * 2, textRot: (20 / 60) * Math.PI * 2 - Math.PI },
      { text: '40', angle: (40 / 60) * Math.PI * 2, textRot: (40 / 60) * Math.PI * 2 - Math.PI },
    ];
    ctx.fillStyle = '#f5f7fa';
    ctx.font = '700 84px Inter, "Helvetica Neue", Arial, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    for (const lbl of labels) {
      const px = cx + Math.sin(lbl.angle) * rNum;
      const py = cy - Math.cos(lbl.angle) * rNum;
      ctx.save();
      ctx.translate(px, py);
      ctx.rotate(lbl.textRot);
      ctx.fillText(lbl.text, 0, 0);
      ctx.restore();
    }
  } else {
    // 9 o'clock: 12-Hour Counter (3, 6, 9, 12)
    for (let i = 0; i < 24; i++) {
      // Skip cardinal numeral positions (0 = 12h, 6 = 3h, 12 = 6h, 18 = 9h)
      if (i % 6 === 0) continue;
      const a = (i / 24) * Math.PI * 2;
      const sinA = Math.sin(a);
      const cosA = -Math.cos(a);
      const isHour = i % 2 === 0;
      const rIn = isHour ? R * 0.755 : R * 0.835;
      ctx.strokeStyle = isHour ? '#f2f4f8' : 'rgba(225, 228, 234, 0.68)';
      ctx.lineWidth = isHour ? 9.0 : 4.8;
      ctx.beginPath();
      ctx.moveTo(cx + sinA * rIn, cy + cosA * rIn);
      ctx.lineTo(cx + sinA * rTickOuter, cy + cosA * rTickOuter);
      ctx.stroke();
    }

    const labels: Array<{ text: string; angle: number; textRot: number }> = [
      { text: '12', angle: 0, textRot: 0 },
      { text: '3', angle: Math.PI * 0.5, textRot: Math.PI * 0.5 },
      { text: '6', angle: Math.PI, textRot: 0 },
      { text: '9', angle: Math.PI * 1.5, textRot: Math.PI * 1.5 },
    ];
    ctx.fillStyle = '#f5f7fa';
    ctx.font = '700 84px Inter, "Helvetica Neue", Arial, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    for (const lbl of labels) {
      const px = cx + Math.sin(lbl.angle) * rNum;
      const py = cy - Math.cos(lbl.angle) * rNum;
      ctx.save();
      ctx.translate(px, py);
      ctx.rotate(lbl.textRot);
      ctx.fillText(lbl.text, 0, 0);
      ctx.restore();
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 16;
  tex.needsUpdate = true;
  return tex;
}

// ============================================================================
// SCULPTED 3D COMPONENT GEOMETRY HELPERS
// ============================================================================

/**
 * Beveled metallic outer bezel ring for each tri-compax subdial.
 * Revolved around Y then rotated +90 deg around X so circular axis faces +Z.
 */
function createSubdialRingGeometry(): THREE.LatheGeometry {
  // Ordered outer-bottom -> outer-top -> inner-top -> inner-bottom so LatheGeometry
  // outward normals point +r on outer bevel, +Y (+Z after rotateX) on top, and -r on inner lip.
  const profile: THREE.Vector2[] = [
    new THREE.Vector2(0.388, -0.004),
    new THREE.Vector2(0.386, 0.008),
    new THREE.Vector2(0.376, 0.015),
    new THREE.Vector2(0.363, 0.015),
    new THREE.Vector2(0.354, 0.011),
    new THREE.Vector2(0.348, -0.004),
  ];
  const geo = new THREE.LatheGeometry(profile, 96);
  geo.rotateX(Math.PI / 2);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Faceted Daytona baton hand geometry (points along +Y from center origin).
 */
function createBatonHandGeometry(
  tailLength: number,
  frontLength: number,
  baseHalfWidth: number,
  tipHalfWidth: number,
  thickness: number
): THREE.ExtrudeGeometry {
  const tipStart = frontLength - tipHalfWidth * 2.1;
  const shape = new THREE.Shape();
  shape.moveTo(-baseHalfWidth * 0.82, -tailLength);
  shape.lineTo(baseHalfWidth * 0.82, -tailLength);
  shape.lineTo(baseHalfWidth, 0);
  shape.lineTo(tipHalfWidth, tipStart);
  shape.lineTo(0, frontLength);
  shape.lineTo(-tipHalfWidth, tipStart);
  shape.lineTo(-baseHalfWidth, 0);
  shape.closePath();

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: thickness,
    bevelEnabled: true,
    bevelThickness: 0.004,
    bevelSize: 0.0035,
    bevelSegments: 2,
    curveSegments: 8,
  });
  geo.computeVertexNormals();
  return geo;
}

/**
 * Central red chronograph sweep-seconds hand with triangular racing arrowhead
 * tip and circular rear counterweight ring (points along +Y).
 */
function createChronoSecondsHandGeometry(): THREE.ExtrudeGeometry {
  const shape = new THREE.Shape();
  // Start at bottom of rear counterweight tail and trace CCW
  shape.moveTo(-0.009, -0.355);
  shape.lineTo(0.009, -0.355);
  shape.lineTo(0.012, -0.295);
  // Circular counterweight outer right bulge
  shape.absarc(0, -0.245, 0.052, -Math.PI * 0.42, Math.PI * 0.42, false);
  // Tapered needle shaft up to hub
  shape.lineTo(0.022, -0.03);
  shape.lineTo(0.022, 0.03);
  shape.lineTo(0.012, 1.18);
  // Racing arrowhead pointer tip
  shape.lineTo(0.034, 1.165);
  shape.lineTo(0.0, 1.445);
  shape.lineTo(-0.034, 1.165);
  shape.lineTo(-0.012, 1.18);
  // Left needle shaft down to hub
  shape.lineTo(-0.022, 0.03);
  shape.lineTo(-0.022, -0.03);
  // Left counterweight outer bulge
  shape.absarc(0, -0.245, 0.052, Math.PI * 0.58, Math.PI * 1.42, false);
  shape.lineTo(-0.012, -0.295);
  shape.closePath();

  // Open circular hole inside rear counterweight ring
  const hole = new THREE.Path();
  hole.absarc(0, -0.245, 0.024, 0, Math.PI * 2, true);
  shape.holes.push(hole);

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: 0.011,
    bevelEnabled: true,
    bevelThickness: 0.0025,
    bevelSize: 0.002,
    bevelSegments: 2,
    curveSegments: 24,
  });
  geo.computeVertexNormals();
  return geo;
}

/**
 * Sculpted red subdial pointer hand (points along +Y).
 */
function createSubdialHandGeometry(): THREE.ExtrudeGeometry {
  const shape = new THREE.Shape();
  shape.moveTo(-0.012, -0.072);
  shape.lineTo(0.012, -0.072);
  shape.lineTo(0.019, 0.0);
  shape.lineTo(0.013, 0.22);
  shape.lineTo(0.0, 0.292);
  shape.lineTo(-0.013, 0.22);
  shape.lineTo(-0.019, 0.0);
  shape.closePath();

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: 0.01,
    bevelEnabled: true,
    bevelThickness: 0.0022,
    bevelSize: 0.0018,
    bevelSegments: 2,
  });
  geo.computeVertexNormals();
  return geo;
}

/**
 * Sculpted 3D Rolex Coronet tine geometry (tapered faceted spike).
 */
function createCoronetTineGeometry(
  baseHalfW: number,
  tipHalfW: number,
  length: number
): THREE.ExtrudeGeometry {
  const shape = new THREE.Shape();
  shape.moveTo(-baseHalfW, 0);
  shape.lineTo(baseHalfW, 0);
  shape.lineTo(tipHalfW, length);
  shape.lineTo(-tipHalfW, length);
  shape.closePath();

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: 0.022,
    bevelEnabled: true,
    bevelThickness: 0.0055,
    bevelSize: 0.0045,
    bevelSegments: 2,
  });
  geo.computeVertexNormals();
  return geo;
}

/**
 * Sculpted hollow elliptical base ring for the 3D Rolex Coronet.
 */
function createCoronetBaseGeometry(): THREE.ExtrudeGeometry {
  const outer = new THREE.Shape();
  outer.absellipse(0, 0, 0.062, 0.025, 0, Math.PI * 2, false, 0);
  const inner = new THREE.Path();
  inner.absellipse(0, 0, 0.036, 0.011, 0, Math.PI * 2, true, 0);
  outer.holes.push(inner);

  const geo = new THREE.ExtrudeGeometry(outer, {
    depth: 0.024,
    bevelEnabled: true,
    bevelThickness: 0.0055,
    bevelSize: 0.0045,
    bevelSegments: 2,
    curveSegments: 32,
  });
  geo.computeVertexNormals();
  return geo;
}

// ============================================================================
// DIAL & HANDS ASSEMBLY COMPONENT
// ============================================================================

interface NumeralPlacement {
  hour: number;
  digits: string[];
  x: number;
  y: number;
  rotZ: number;
  scaleX: number;
  scaleY: number;
}

const ARABIC_HOURS: Array<{ hour: number; digits: string[] }> = [
  { hour: 1, digits: ['1'] },
  { hour: 2, digits: ['2'] },
  { hour: 4, digits: ['4'] },
  { hour: 5, digits: ['5'] },
  { hour: 7, digits: ['7'] },
  { hour: 8, digits: ['8'] },
  { hour: 10, digits: ['1', '0'] },
  { hour: 11, digits: ['1', '1'] },
];

const CORONET_TINES = [
  { x: -0.044, angle: 0.45, length: 0.148, baseW: 0.015, tipW: 0.006 },
  { x: -0.022, angle: 0.22, length: 0.178, baseW: 0.016, tipW: 0.006 },
  { x: 0.0, angle: 0.0, length: 0.194, baseW: 0.017, tipW: 0.0065 },
  { x: 0.022, angle: -0.22, length: 0.178, baseW: 0.016, tipW: 0.006 },
  { x: 0.044, angle: -0.45, length: 0.148, baseW: 0.015, tipW: 0.006 },
] as const;

/**
 * Calibre 4130 8 Hz (28,800 vph) mechanical beat progression:
 * snaps cleanly 8 times per second with a subtle high-speed micro-ease.
 */
function mechanicalBeatSeconds(seconds: number): number {
  const beats = seconds * 8;
  const whole = Math.floor(beats);
  const frac = beats - whole;
  const eased = Math.min(1, frac / 0.35);
  const smoothStep = eased * eased * (3 - 2 * eased);
  return (whole + smoothStep) / 8;
}

export const DialAssembly: React.FC = () => {
  const materials = useMemo(() => getWatchMaterials(), []);

  // Refs for animated hands
  const hourHandRef = useRef<THREE.Group>(null);
  const minuteHandRef = useRef<THREE.Group>(null);
  const chronoSecHandRef = useRef<THREE.Group>(null);
  const subdialSecRef = useRef<THREE.Group>(null);
  const subdialMinRef = useRef<THREE.Group>(null);
  const subdialHrRef = useRef<THREE.Group>(null);

  // Build all procedural textures, materials, and geometries once + collect for disposal
  const assets = useMemo(() => {
    const geometries: THREE.BufferGeometry[] = [];
    const textures: THREE.Texture[] = [];
    const customMaterials: THREE.Material[] = [];

    const trackGeo = <T extends THREE.BufferGeometry>(g: T): T => {
      geometries.push(g);
      return g;
    };
    const trackTex = <T extends THREE.Texture | null>(t: T): T => {
      if (t) textures.push(t);
      return t;
    };
    const trackMat = <T extends THREE.Material>(m: T): T => {
      customMaterials.push(m);
      return m;
    };

    // --- 1. Main Dial Plate ---
    const mainDialTex = trackTex(createMainDialTexture());
    const mainDialMat = trackMat(
      new THREE.MeshStandardMaterial({
        map: mainDialTex ?? undefined,
        color: new THREE.Color('#ffffff'),
        metalness: 0.15,
        roughness: 0.5,
        envMapIntensity: 0.58,
      })
    );
    const dialBackBrassMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: new THREE.Color('#b89a56'),
        metalness: 0.86,
        roughness: 0.32,
        envMapIntensity: 0.9,
      })
    );

    const dialFaceGeo = trackGeo(new THREE.CircleGeometry(DIAL_RADIUS, 128));
    const dialBodyGeo = trackGeo(
      new THREE.CylinderGeometry(DIAL_RADIUS, DIAL_RADIUS, DIAL_THICKNESS, 128)
    );
    dialBodyGeo.rotateX(Math.PI / 2);
    const dialFootGeo = trackGeo(new THREE.CylinderGeometry(0.036, 0.036, 0.06, 16));
    dialFootGeo.rotateX(Math.PI / 2);

    // --- 2. Tri-Compax Subdial Rings & Faces ---
    const subdialSnailBump = trackTex(createSubdialSnailBumpTexture());
    const subdial3hTex = trackTex(createSubdialTexture('min30'));
    const subdial6hTex = trackTex(createSubdialTexture('sec60'));
    const subdial9hTex = trackTex(createSubdialTexture('hr12'));

    const makeSubdialFaceMat = (map: THREE.CanvasTexture | null) =>
      trackMat(
        new THREE.MeshStandardMaterial({
          map: map ?? undefined,
          bumpMap: subdialSnailBump ?? undefined,
          bumpScale: 0.004,
          color: new THREE.Color('#ffffff'),
          metalness: 0.24,
          roughness: 0.44,
          envMapIntensity: 0.72,
        })
      );

    const subdial3hMat = makeSubdialFaceMat(subdial3hTex);
    const subdial6hMat = makeSubdialFaceMat(subdial6hTex);
    const subdial9hMat = makeSubdialFaceMat(subdial9hTex);

    const subdialOuterRingGeo = trackGeo(createSubdialRingGeometry());
    const subdialFaceGeo = trackGeo(new THREE.CircleGeometry(0.354, 72));
    const subdialRedAccentRingGeo = trackGeo(new THREE.TorusGeometry(0.24, 0.0065, 12, 72));

    // --- 3. 3D Applied Arabic Numerals & 3/6/9 Batons ---
    const uniqueDigits = ['0', '1', '2', '4', '5', '7', '8'];
    const digitGeos: Record<
      string,
      { outer: THREE.ExtrudeGeometry; lume: THREE.ExtrudeGeometry }
    > = {};

    for (const d of uniqueDigits) {
      const shapes = buildRacingDigitShapes(d);
      const outerGeo = trackGeo(
        new THREE.ExtrudeGeometry(shapes.outer, {
          depth: 0.022,
          bevelEnabled: true,
          bevelThickness: 0.0065,
          bevelSize: 0.0055,
          bevelSegments: 3,
          curveSegments: 10,
        })
      );
      outerGeo.computeVertexNormals();

      const lumeGeo = trackGeo(
        new THREE.ExtrudeGeometry(shapes.lume, {
          depth: 0.026,
          bevelEnabled: true,
          bevelThickness: 0.0025,
          bevelSize: 0.0018,
          bevelSegments: 2,
          curveSegments: 10,
        })
      );
      lumeGeo.computeVertexNormals();

      digitGeos[d] = { outer: outerGeo, lume: lumeGeo };
    }

    // 3/6/9 o'clock rectangular framed Chromalight baton markers
    const batonOuterShape = buildRoundedShape(
      [
        [-0.072, -0.032],
        [0.072, -0.032],
        [0.072, 0.032],
        [-0.072, 0.032],
      ],
      [],
      0.008
    );
    const batonLumeShape = buildRoundedShape(
      [
        [-0.056, -0.017],
        [0.056, -0.017],
        [0.056, 0.017],
        [-0.056, 0.017],
      ],
      [],
      0.004
    );
    const batonOuterGeo = trackGeo(
      new THREE.ExtrudeGeometry(batonOuterShape, {
        depth: 0.022,
        bevelEnabled: true,
        bevelThickness: 0.006,
        bevelSize: 0.005,
        bevelSegments: 3,
      })
    );
    const batonLumeGeo = trackGeo(
      new THREE.ExtrudeGeometry(batonLumeShape, {
        depth: 0.026,
        bevelEnabled: true,
        bevelThickness: 0.0022,
        bevelSize: 0.0016,
        bevelSegments: 2,
      })
    );

    // --- 4. Applied 3D Rolex Coronet (12 o'clock) ---
    const coronetBaseGeo = trackGeo(createCoronetBaseGeometry());
    const coronetTineGeos = CORONET_TINES.map((t) =>
      trackGeo(createCoronetTineGeometry(t.baseW, t.tipW, t.length))
    );
    const coronetPearlGeo = trackGeo(new THREE.SphereGeometry(0.0155, 16, 12));

    // --- 5. Hour & Minute Baton Hands ---
    const hourHandGeo = trackGeo(createBatonHandGeometry(0.18, 0.87, 0.044, 0.034, 0.014));
    const hourBlackStripeGeo = trackGeo(new THREE.BoxGeometry(0.028, 0.34, 0.006));
    const hourLumeGeo = trackGeo(new THREE.BoxGeometry(0.036, 0.36, 0.007));
    const hourHubGeo = trackGeo(new THREE.CylinderGeometry(0.082, 0.088, 0.026, 32));
    hourHubGeo.rotateX(Math.PI / 2);

    const minuteHandGeo = trackGeo(createBatonHandGeometry(0.22, 1.34, 0.035, 0.025, 0.013));
    const minuteBlackStripeGeo = trackGeo(new THREE.BoxGeometry(0.022, 0.48, 0.006));
    const minuteLumeGeo = trackGeo(new THREE.BoxGeometry(0.028, 0.68, 0.007));
    const minuteHubGeo = trackGeo(new THREE.CylinderGeometry(0.066, 0.072, 0.028, 32));
    minuteHubGeo.rotateX(Math.PI / 2);

    const centerArborGeo = trackGeo(new THREE.CylinderGeometry(0.024, 0.028, 0.14, 24));
    centerArborGeo.rotateX(Math.PI / 2);

    // --- 6. Central Red Chronograph Sweep Seconds Hand ---
    const chronoSecHandGeo = trackGeo(createChronoSecondsHandGeometry());
    const chronoCenterBossGeo = trackGeo(new THREE.CylinderGeometry(0.052, 0.056, 0.022, 32));
    chronoCenterBossGeo.rotateX(Math.PI / 2);
    const chronoCapDomeGeo = trackGeo(
      new THREE.SphereGeometry(0.044, 24, 12, 0, Math.PI * 2, 0, Math.PI * 0.5)
    );
    chronoCapDomeGeo.rotateX(Math.PI / 2);

    // --- 7. Three Red Subdial Hands ---
    const subdialHandGeo = trackGeo(createSubdialHandGeometry());
    const subdialHubGeo = trackGeo(new THREE.CylinderGeometry(0.034, 0.038, 0.022, 24));
    subdialHubGeo.rotateX(Math.PI / 2);
    const subdialPinGeo = trackGeo(new THREE.SphereGeometry(0.022, 16, 10));

    return {
      geometries,
      textures,
      customMaterials,
      mainDialMat,
      dialBackBrassMat,
      dialFaceGeo,
      dialBodyGeo,
      dialFootGeo,
      subdial3hMat,
      subdial6hMat,
      subdial9hMat,
      subdialOuterRingGeo,
      subdialFaceGeo,
      subdialRedAccentRingGeo,
      digitGeos,
      batonOuterGeo,
      batonLumeGeo,
      coronetBaseGeo,
      coronetTineGeos,
      coronetPearlGeo,
      hourHandGeo,
      hourBlackStripeGeo,
      hourLumeGeo,
      hourHubGeo,
      minuteHandGeo,
      minuteBlackStripeGeo,
      minuteLumeGeo,
      minuteHubGeo,
      centerArborGeo,
      chronoSecHandGeo,
      chronoCenterBossGeo,
      chronoCapDomeGeo,
      subdialHandGeo,
      subdialHubGeo,
      subdialPinGeo,
    };
  }, []);

  // Clean GPU resource disposal on unmount
  useEffect(() => {
    return () => {
      assets.geometries.forEach((g) => g.dispose());
      assets.textures.forEach((t) => t.dispose());
      assets.customMaterials.forEach((m) => m.dispose());
    };
  }, [assets]);

  // Precompute radial placements for the 8 Arabic numerals (1, 2, 4, 5, 7, 8, 10, 11)
  const numeralPlacements = useMemo<NumeralPlacement[]>(() => {
    return ARABIC_HOURS.map(({ hour, digits }) => {
      const clockAngle = (hour / 12) * Math.PI * 2; // 0 = 12h, CW positive
      const x = Math.sin(clockAngle) * NUMERAL_RADIUS;
      const y = Math.cos(clockAngle) * NUMERAL_RADIUS;
      const isDouble = digits.length === 2;
      const isBottomHalf = hour >= 4 && hour <= 8;
      return {
        hour,
        digits,
        x,
        y,
        // Top half (10, 11, 1, 2): top outward toward bezel;
        // Bottom half (4, 5, 7, 8): flipped 180 deg (top toward center) so all 8 numerals read right-side-up
        rotZ: -clockAngle + (isBottomHalf ? Math.PI : 0),
        scaleX: isDouble ? 0.135 : 0.165,
        scaleY: isDouble ? 0.185 : 0.195,
      };
    });
  }, []);

  // Live timekeeping + chronograph hand animation (WatchScene owns tickChrono)
  useFrame(() => {
    const { deterministicTime, chronoElapsed, chronoRunning } = useWatchStore.getState();

    // 1. Timekeeping hands (Hour, Minute, 6 o'clock Small Seconds)
    let hours12: number;
    let minutes: number;
    let seconds: number;

    if (deterministicTime !== null) {
      // Classic Rolex 10:10:31 hero pose + deterministicTime offset
      const totalSec = 10 * 3600 + 10 * 60 + 31 + deterministicTime;
      seconds = totalSec % 60;
      minutes = (totalSec / 60) % 60;
      hours12 = (totalSec / 3600) % 12;
    } else {
      const now = new Date();
      const rawSec = now.getSeconds() + now.getMilliseconds() / 1000;
      seconds = mechanicalBeatSeconds(rawSec);
      minutes = now.getMinutes() + rawSec / 60;
      hours12 = (now.getHours() % 12) + minutes / 60;
    }

    if (hourHandRef.current) {
      hourHandRef.current.rotation.z = -(hours12 / 12) * Math.PI * 2;
    }
    if (minuteHandRef.current) {
      minuteHandRef.current.rotation.z = -(minutes / 60) * Math.PI * 2;
    }
    if (subdialSecRef.current) {
      subdialSecRef.current.rotation.z = -(seconds / 60) * Math.PI * 2;
    }

    // 2. Chronograph hands (Central Seconds, 3h 30-Min Counter, 9h 12-Hr Counter)
    const displayChrono =
      chronoRunning && deterministicTime === null
        ? mechanicalBeatSeconds(chronoElapsed)
        : chronoElapsed;

    if (chronoSecHandRef.current) {
      chronoSecHandRef.current.rotation.z = -((displayChrono % 60) / 60) * Math.PI * 2;
    }
    if (subdialMinRef.current) {
      const elapsedMinutes = (displayChrono / 60) % 30;
      subdialMinRef.current.rotation.z = -(elapsedMinutes / 30) * Math.PI * 2;
    }
    if (subdialHrRef.current) {
      const elapsedHours = (displayChrono / 3600) % 12;
      subdialHrRef.current.rotation.z = -(elapsedHours / 12) * Math.PI * 2;
    }
  });

  return (
    <group name="dial-assembly">
      {/* =================================================================== */}
      {/* 1. MAIN DIAL PLATE & RED 1/5th-SECOND MINUTE TRACK (z = +0.24)      */}
      {/* =================================================================== */}
      <ExplodablePart partId="dial-plate">
        <group name="dial-plate-geometry">
          {/* Precision brass backing disc spanning z = +0.20 .. +0.24 */}
          <mesh
            geometry={assets.dialBodyGeo}
            material={assets.dialBackBrassMat}
            position={[0, 0, DIAL_SURFACE_Z - DIAL_THICKNESS * 0.5]}
            castShadow
            receiveShadow
          />
          {/* High-res 2048x2048 matte charcoal racing dial face at z = +0.2406 */}
          <mesh
            geometry={assets.dialFaceGeo}
            material={assets.mainDialMat}
            position={[0, 0, DIAL_SURFACE_Z + 0.0006]}
            receiveShadow
          />
          {/* Authentic brass dial feet on underside (visible when exploded) */}
          <mesh
            geometry={assets.dialFootGeo}
            material={assets.dialBackBrassMat}
            position={[-0.95, 0.72, DIAL_SURFACE_Z - DIAL_THICKNESS - 0.025]}
          />
          <mesh
            geometry={assets.dialFootGeo}
            material={assets.dialBackBrassMat}
            position={[0.95, -0.72, DIAL_SURFACE_Z - DIAL_THICKNESS - 0.025]}
          />
        </group>
      </ExplodablePart>

      {/* =================================================================== */}
      {/* 2. THREE RECESSED TRI-COMPAX SUBDIAL RINGS (z = +0.255)             */}
      {/* =================================================================== */}
      <ExplodablePart partId="subdial-rings">
        <group name="subdial-rings-group" position={[0, 0, 0.255]}>
          {/* 3 o'clock: 30-Minute Chronograph Counter */}
          <group position={[SUBDIAL_3H.x, SUBDIAL_3H.y, 0]}>
            <mesh
              geometry={assets.subdialFaceGeo}
              material={assets.subdial3hMat}
              position={[0, 0, -0.004]}
              receiveShadow
            />
            <mesh
              geometry={assets.subdialOuterRingGeo}
              material={materials.whiteGoldPolished}
              position={[0, 0, -0.003]}
              castShadow
              receiveShadow
            />
            <mesh
              geometry={assets.subdialRedAccentRingGeo}
              material={materials.racingRed}
              position={[0, 0, -0.001]}
              scale={[1, 1, 0.45]}
            />
          </group>

          {/* 6 o'clock: Continuous Small Seconds */}
          <group position={[SUBDIAL_6H.x, SUBDIAL_6H.y, 0]}>
            <mesh
              geometry={assets.subdialFaceGeo}
              material={assets.subdial6hMat}
              position={[0, 0, -0.004]}
              receiveShadow
            />
            <mesh
              geometry={assets.subdialOuterRingGeo}
              material={materials.whiteGoldPolished}
              position={[0, 0, -0.003]}
              castShadow
              receiveShadow
            />
            <mesh
              geometry={assets.subdialRedAccentRingGeo}
              material={materials.racingRed}
              position={[0, 0, -0.001]}
              scale={[1, 1, 0.45]}
            />
          </group>

          {/* 9 o'clock: 12-Hour Chronograph Counter */}
          <group position={[SUBDIAL_9H.x, SUBDIAL_9H.y, 0]}>
            <mesh
              geometry={assets.subdialFaceGeo}
              material={assets.subdial9hMat}
              position={[0, 0, -0.004]}
              receiveShadow
            />
            <mesh
              geometry={assets.subdialOuterRingGeo}
              material={materials.whiteGoldPolished}
              position={[0, 0, -0.003]}
              castShadow
              receiveShadow
            />
            <mesh
              geometry={assets.subdialRedAccentRingGeo}
              material={materials.racingRed}
              position={[0, 0, -0.001]}
              scale={[1, 1, 0.45]}
            />
          </group>
        </group>
      </ExplodablePart>

      {/* =================================================================== */}
      {/* 3. 3D APPLIED ARABIC NUMERALS & 3/6/9 BATON INDICES (z = +0.26)     */}
      {/* =================================================================== */}
      <ExplodablePart partId="applied-arabic-numerals">
        <group name="applied-arabic-numerals-group" position={[0, 0, 0.252]}>
          {/* 8 Radially Oriented 3D Extruded Racing Arabic Numerals */}
          {numeralPlacements.map((item) => {
            const isDouble = item.digits.length === 2;
            const spacing = isDouble ? 0.132 : 0;

            return (
              <group
                key={item.hour}
                position={[item.x, item.y, 0]}
                rotation={[0, 0, item.rotZ]}
              >
                {item.digits.map((digit, idx) => {
                  const pair = assets.digitGeos[digit];
                  const offsetX = isDouble ? (idx === 0 ? -spacing * 0.5 : spacing * 0.5) : 0;
                  return (
                    <group
                      key={`${item.hour}-${idx}`}
                      position={[offsetX, 0, 0]}
                      scale={[item.scaleX, item.scaleY, 1]}
                    >
                      {/* Mirror-polished 18k White Gold beveled outer frame */}
                      <mesh
                        geometry={pair.outer}
                        material={materials.whiteGoldPolished}
                        castShadow
                        receiveShadow
                      />
                      {/* Recessed/proud Chromalight luminous inner fill */}
                      <mesh
                        geometry={pair.lume}
                        material={materials.chromalightLume}
                        position={[0, 0, 0.005]}
                      />
                    </group>
                  );
                })}
              </group>
            );
          })}

          {/* 3 o'clock White-Gold Framed Chromalight Baton */}
          <group position={[1.215, 0, 0]}>
            <mesh
              geometry={assets.batonOuterGeo}
              material={materials.whiteGoldPolished}
              castShadow
              receiveShadow
            />
            <mesh
              geometry={assets.batonLumeGeo}
              material={materials.chromalightLume}
              position={[0, 0, 0.005]}
            />
          </group>

          {/* 6 o'clock White-Gold Framed Chromalight Baton */}
          <group position={[0, -1.215, 0]} rotation={[0, 0, Math.PI / 2]}>
            <mesh
              geometry={assets.batonOuterGeo}
              material={materials.whiteGoldPolished}
              castShadow
              receiveShadow
            />
            <mesh
              geometry={assets.batonLumeGeo}
              material={materials.chromalightLume}
              position={[0, 0, 0.005]}
            />
          </group>

          {/* 9 o'clock White-Gold Framed Chromalight Baton */}
          <group position={[-1.215, 0, 0]}>
            <mesh
              geometry={assets.batonOuterGeo}
              material={materials.whiteGoldPolished}
              castShadow
              receiveShadow
            />
            <mesh
              geometry={assets.batonLumeGeo}
              material={materials.chromalightLume}
              position={[0, 0, 0.005]}
            />
          </group>
        </group>
      </ExplodablePart>

      {/* =================================================================== */}
      {/* 4. APPLIED 3D 18k WHITE GOLD ROLEX CORONET (12h: 0, +1.18, +0.26)   */}
      {/* =================================================================== */}
      <ExplodablePart partId="rolex-coronet">
        <group name="rolex-coronet-group" position={[0, 1.18, 0.256]}>
          {/* Hollow elliptical crown base opening */}
          <mesh
            geometry={assets.coronetBaseGeo}
            material={materials.whiteGoldPolished}
            position={[0, -0.09, 0]}
            castShadow
            receiveShadow
          />

          {/* 5 fanned sculpted tines + 5 mirror-polished pearl tips */}
          {CORONET_TINES.map((tine, idx) => {
            const tipX = tine.x - Math.sin(tine.angle) * (tine.length + 0.008);
            const tipY = -0.072 + Math.cos(tine.angle) * (tine.length + 0.008);
            return (
              <React.Fragment key={idx}>
                <mesh
                  geometry={assets.coronetTineGeos[idx]}
                  material={materials.whiteGoldPolished}
                  position={[tine.x, -0.072, 0]}
                  rotation={[0, 0, tine.angle]}
                  castShadow
                  receiveShadow
                />
                <mesh
                  geometry={assets.coronetPearlGeo}
                  material={materials.whiteGoldPolished}
                  position={[tipX, tipY, 0.014]}
                  castShadow
                />
              </React.Fragment>
            );
          })}
        </group>
      </ExplodablePart>

      {/* =================================================================== */}
      {/* 5. CENTRAL FACETED HOUR & MINUTE HANDS (z = +0.33 & +0.365)         */}
      {/* =================================================================== */}
      <ExplodablePart partId="hands-hour-minute">
        <group name="hands-hour-minute-group">
          {/* Central concentric pinion arbor sleeve */}
          <mesh
            geometry={assets.centerArborGeo}
            material={materials.steelPolished}
            position={[0, 0, 0.31]}
          />

          {/* Hour Hand (z = +0.33) */}
          <group ref={hourHandRef} name="hour-hand" position={[0, 0, 0.33]}>
            <mesh
              geometry={assets.hourHandGeo}
              material={materials.whiteGoldPolished}
              castShadow
              receiveShadow
            />
            {/* Signature Daytona central matte-black anti-glare stripe */}
            <mesh
              geometry={assets.hourBlackStripeGeo}
              material={materials.blackDialMatte}
              position={[0, 0.23, 0.017]}
            />
            {/* Chromalight luminous tip insert */}
            <mesh
              geometry={assets.hourLumeGeo}
              material={materials.chromalightLume}
              position={[0, 0.6, 0.0175]}
            />
            {/* Hour wheel central collar */}
            <mesh
              geometry={assets.hourHubGeo}
              material={materials.whiteGoldPolished}
              position={[0, 0, 0.006]}
              castShadow
            />
          </group>

          {/* Minute Hand (z = +0.365) */}
          <group ref={minuteHandRef} name="minute-hand" position={[0, 0, 0.365]}>
            <mesh
              geometry={assets.minuteHandGeo}
              material={materials.whiteGoldPolished}
              castShadow
              receiveShadow
            />
            {/* Signature Daytona central matte-black anti-glare stripe */}
            <mesh
              geometry={assets.minuteBlackStripeGeo}
              material={materials.blackDialMatte}
              position={[0, 0.31, 0.016]}
            />
            {/* Long Chromalight luminous tip insert */}
            <mesh
              geometry={assets.minuteLumeGeo}
              material={materials.chromalightLume}
              position={[0, 0.91, 0.0165]}
            />
            {/* Cannon pinion central hub */}
            <mesh
              geometry={assets.minuteHubGeo}
              material={materials.whiteGoldPolished}
              position={[0, 0, 0.006]}
              castShadow
            />
          </group>
        </group>
      </ExplodablePart>

      {/* =================================================================== */}
      {/* 6. CENTRAL RED CHRONOGRAPH SWEEP SECONDS HAND (z = +0.40)           */}
      {/* =================================================================== */}
      <ExplodablePart partId="hand-chrono-seconds">
        <group ref={chronoSecHandRef} name="hand-chrono-seconds-group" position={[0, 0, 0.4]}>
          {/* Racing-red lacquered sweep needle with arrow tip & circular counterweight */}
          <mesh
            geometry={assets.chronoSecHandGeo}
            material={materials.racingRed}
            castShadow
            receiveShadow
          />
          {/* Mirror-polished white-gold central pinion boss */}
          <mesh
            geometry={assets.chronoCenterBossGeo}
            material={materials.whiteGoldPolished}
            position={[0, 0, 0.008]}
            castShadow
          />
          {/* Domed mirror-polished central pinion cap */}
          <mesh
            geometry={assets.chronoCapDomeGeo}
            material={materials.steelPolished}
            position={[0, 0, 0.016]}
          />
        </group>
      </ExplodablePart>

      {/* =================================================================== */}
      {/* 7. THREE RED SUBDIAL HANDS (z = +0.305)                             */}
      {/* =================================================================== */}
      <ExplodablePart partId="hands-subdials">
        <group name="hands-subdials-group" position={[0, 0, 0.305]}>
          {/* 3 o'clock: 30-Minute Counter Hand */}
          <group ref={subdialMinRef} position={[SUBDIAL_3H.x, SUBDIAL_3H.y, 0]}>
            <mesh
              geometry={assets.subdialHandGeo}
              material={materials.racingRed}
              castShadow
            />
            <mesh
              geometry={assets.subdialHubGeo}
              material={materials.whiteGoldPolished}
              position={[0, 0, 0.005]}
              castShadow
            />
            <mesh
              geometry={assets.subdialPinGeo}
              material={materials.steelPolished}
              position={[0, 0, 0.012]}
              scale={[1, 1, 0.55]}
            />
          </group>

          {/* 6 o'clock: Continuous Small Seconds Hand */}
          <group ref={subdialSecRef} position={[SUBDIAL_6H.x, SUBDIAL_6H.y, 0]}>
            <mesh
              geometry={assets.subdialHandGeo}
              material={materials.racingRed}
              castShadow
            />
            <mesh
              geometry={assets.subdialHubGeo}
              material={materials.whiteGoldPolished}
              position={[0, 0, 0.005]}
              castShadow
            />
            <mesh
              geometry={assets.subdialPinGeo}
              material={materials.steelPolished}
              position={[0, 0, 0.012]}
              scale={[1, 1, 0.55]}
            />
          </group>

          {/* 9 o'clock: 12-Hour Counter Hand */}
          <group ref={subdialHrRef} position={[SUBDIAL_9H.x, SUBDIAL_9H.y, 0]}>
            <mesh
              geometry={assets.subdialHandGeo}
              material={materials.racingRed}
              castShadow
            />
            <mesh
              geometry={assets.subdialHubGeo}
              material={materials.whiteGoldPolished}
              position={[0, 0, 0.005]}
              castShadow
            />
            <mesh
              geometry={assets.subdialPinGeo}
              material={materials.steelPolished}
              position={[0, 0, 0.012]}
              scale={[1, 1, 0.55]}
            />
          </group>
        </group>
      </ExplodablePart>
    </group>
  );
};

export default DialAssembly;
