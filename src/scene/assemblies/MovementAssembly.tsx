import React, { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { ExplodablePart } from '../ExplodablePart';
import { getWatchMaterials } from '../materials';
import { useWatchStore } from '../../store/watchStore';

// ============================================================================
// PROCEDURAL HOROLOGICAL GEOMETRY HELPERS (1 unit = 10 mm)
// ============================================================================

interface GearOptions {
  hubRadius?: number;
  boreRadius?: number;
  toothDepth?: number;
  bevel?: boolean;
  spokeWidth?: number;
}

/**
 * Generates a precision 3D mechanical watch gear with involute-style trapezoidal
 * teeth, beveled edges, optional hub bore, and curved radial spoke cutouts.
 */
function createGearGeometry(
  outerRadius: number,
  innerRadius: number,
  teeth: number,
  thickness: number,
  spokes: number,
  options: GearOptions = {}
): THREE.BufferGeometry {
  const shape = new THREE.Shape();
  const pitchStep = (Math.PI * 2) / teeth;
  const toothDepth =
    options.toothDepth ?? Math.min(outerRadius * 0.14, (Math.PI * outerRadius) / (teeth * 1.45));
  const rootRadius = Math.max(0.015, outerRadius - toothDepth);

  for (let i = 0; i < teeth; i++) {
    const a0 = i * pitchStep;
    const a1 = a0 + pitchStep * 0.18;
    const a2 = a0 + pitchStep * 0.34;
    const a3 = a0 + pitchStep * 0.58;
    const a4 = a0 + pitchStep * 0.74;

    const p0x = Math.cos(a0) * rootRadius;
    const p0y = Math.sin(a0) * rootRadius;
    if (i === 0) {
      shape.moveTo(p0x, p0y);
    } else {
      shape.lineTo(p0x, p0y);
    }
    shape.lineTo(Math.cos(a1) * rootRadius, Math.sin(a1) * rootRadius);
    shape.lineTo(Math.cos(a2) * outerRadius, Math.sin(a2) * outerRadius);
    shape.lineTo(Math.cos(a3) * outerRadius, Math.sin(a3) * outerRadius);
    shape.lineTo(Math.cos(a4) * rootRadius, Math.sin(a4) * rootRadius);
  }
  shape.closePath();

  const boreRadius = options.boreRadius ?? Math.min(innerRadius * 0.32, outerRadius * 0.14);
  if (boreRadius > 0.008) {
    const bore = new THREE.Path();
    bore.absarc(0, 0, boreRadius, 0, Math.PI * 2, true);
    shape.holes.push(bore);
  }

  const hubRadius = options.hubRadius ?? Math.max(boreRadius + 0.025, innerRadius * 0.42);
  const rimInnerRadius = Math.min(rootRadius - 0.024, Math.max(innerRadius, hubRadius + 0.035));

  if (spokes >= 3 && rimInnerRadius - hubRadius > 0.032) {
    const sectorStep = (Math.PI * 2) / spokes;
    const spokeHalfAngle =
      options.spokeWidth !== undefined
        ? Math.asin(Math.min(0.45, options.spokeWidth / (2 * hubRadius)))
        : Math.min(0.24, Math.max(0.11, 0.42 / spokes));
    const outerSpokeHalfAngle = spokeHalfAngle * (hubRadius / rimInnerRadius) * 0.92;

    for (let s = 0; s < spokes; s++) {
      const startBase = s * sectorStep;
      const endBase = (s + 1) * sectorStep;
      const inStart = startBase + spokeHalfAngle;
      const inEnd = endBase - spokeHalfAngle;
      const outStart = startBase + outerSpokeHalfAngle;
      const outEnd = endBase - outerSpokeHalfAngle;

      if (inEnd > inStart + 0.08 && outEnd > outStart + 0.08) {
        const hole = new THREE.Path();
        const arcSegs = 10;

        hole.moveTo(Math.cos(inStart) * hubRadius, Math.sin(inStart) * hubRadius);
        for (let k = 1; k <= arcSegs; k++) {
          const a = inStart + ((inEnd - inStart) * k) / arcSegs;
          hole.lineTo(Math.cos(a) * hubRadius, Math.sin(a) * hubRadius);
        }
        hole.lineTo(Math.cos(outEnd) * rimInnerRadius, Math.sin(outEnd) * rimInnerRadius);
        for (let k = 1; k <= arcSegs; k++) {
          const a = outEnd - ((outEnd - outStart) * k) / arcSegs;
          hole.lineTo(Math.cos(a) * rimInnerRadius, Math.sin(a) * rimInnerRadius);
        }
        hole.closePath();
        shape.holes.push(hole);
      }
    }
  }

  const useBevel = options.bevel !== false;
  const bevelThickness = useBevel ? Math.min(thickness * 0.14, 0.005) : 0;
  const bevelSize = useBevel ? Math.min(toothDepth * 0.14, 0.0035) : 0;

  const geom = new THREE.ExtrudeGeometry(shape, {
    depth: Math.max(0.006, thickness - bevelThickness * 2),
    bevelEnabled: useBevel,
    bevelThickness,
    bevelSize,
    bevelSegments: 2,
    curveSegments: 16,
  });

  geom.translate(0, 0, -(thickness - bevelThickness * 2) * 0.5);
  geom.computeVertexNormals();
  return geom;
}

/**
 * Generates an authentic Swiss-lever 15-tooth skeletonized club-tooth escape wheel.
 */
function createClubEscapeWheelGeometry(
  outerRadius: number,
  teeth = 15,
  thickness = 0.022
): THREE.BufferGeometry {
  const shape = new THREE.Shape();
  const rootR = outerRadius * 0.74;
  const neckR = outerRadius * 0.91;
  const step = (Math.PI * 2) / teeth;

  for (let i = 0; i < teeth; i++) {
    const a = i * step;
    // Swept club-tooth profile leaning forward in direction of impulse
    const p0a = a;
    const p1a = a + step * 0.14;
    const p2a = a + step * 0.42; // swept leading tip
    const p3a = a + step * 0.56; // club impulse heel
    const p4a = a + step * 0.44; // undercut trailing flank
    const p5a = a + step * 0.52; // root floor

    const x0 = Math.cos(p0a) * rootR;
    const y0 = Math.sin(p0a) * rootR;
    if (i === 0) shape.moveTo(x0, y0);
    else shape.lineTo(x0, y0);

    shape.lineTo(Math.cos(p1a) * rootR, Math.sin(p1a) * rootR);
    shape.lineTo(Math.cos(p2a) * outerRadius, Math.sin(p2a) * outerRadius);
    shape.lineTo(Math.cos(p3a) * (outerRadius * 0.96), Math.sin(p3a) * (outerRadius * 0.96));
    shape.lineTo(Math.cos(p4a) * neckR, Math.sin(p4a) * neckR);
    shape.lineTo(Math.cos(p5a) * rootR, Math.sin(p5a) * rootR);
  }
  shape.closePath();

  // Skeletonized 3-spoke lightweight interior
  const spokes = 3;
  const hubR = outerRadius * 0.25;
  const rimInR = rootR * 0.87;
  const sector = (Math.PI * 2) / spokes;
  for (let s = 0; s < spokes; s++) {
    const aStart = s * sector + 0.18;
    const aEnd = (s + 1) * sector - 0.18;
    const outStart = s * sector + 0.09;
    const outEnd = (s + 1) * sector - 0.09;
    const hole = new THREE.Path();
    hole.moveTo(Math.cos(aStart) * hubR, Math.sin(aStart) * hubR);
    for (let k = 1; k <= 12; k++) {
      const ang = aStart + ((aEnd - aStart) * k) / 12;
      hole.lineTo(Math.cos(ang) * hubR, Math.sin(ang) * hubR);
    }
    hole.lineTo(Math.cos(outEnd) * rimInR, Math.sin(outEnd) * rimInR);
    for (let k = 1; k <= 12; k++) {
      const ang = outEnd - ((outEnd - outStart) * k) / 12;
      hole.lineTo(Math.cos(ang) * rimInR, Math.sin(ang) * rimInR);
    }
    hole.closePath();
    shape.holes.push(hole);
  }

  const bore = new THREE.Path();
  bore.absarc(0, 0, outerRadius * 0.1, 0, Math.PI * 2, true);
  shape.holes.push(bore);

  const geom = new THREE.ExtrudeGeometry(shape, {
    depth: thickness,
    bevelEnabled: true,
    bevelThickness: 0.0025,
    bevelSize: 0.002,
    bevelSegments: 2,
  });
  geom.translate(0, 0, -thickness * 0.5);
  geom.computeVertexNormals();
  return geom;
}

/**
 * Generates the sculpted Swiss-lever T-anchor pallet fork body.
 */
function createPalletForkGeometry(thickness = 0.02): THREE.BufferGeometry {
  const s = new THREE.Shape();
  // Pivot at (0,0); anchor arms span +/-X; fork lever extends along +Y toward balance wheel
  s.moveTo(-0.016, 0.012);
  s.lineTo(-0.012, 0.145);
  // Fork horns at tip
  s.lineTo(-0.032, 0.185);
  s.lineTo(-0.019, 0.192);
  s.lineTo(-0.007, 0.165);
  s.lineTo(0.007, 0.165);
  s.lineTo(0.019, 0.192);
  s.lineTo(0.032, 0.185);
  s.lineTo(0.012, 0.145);
  s.lineTo(0.016, 0.012);
  // Right anchor arm (exit pallet jaw)
  s.quadraticCurveTo(0.065, 0.008, 0.115, -0.025);
  s.lineTo(0.132, -0.068);
  s.lineTo(0.105, -0.078);
  s.lineTo(0.088, -0.042);
  s.quadraticCurveTo(0.045, -0.016, 0.02, -0.022);
  // Central pivot boss underside
  s.absarc(0, 0, 0.024, -0.65, -Math.PI + 0.65, true);
  // Left anchor arm (entry pallet jaw)
  s.quadraticCurveTo(-0.045, -0.016, -0.088, -0.042);
  s.lineTo(-0.105, -0.078);
  s.lineTo(-0.132, -0.068);
  s.lineTo(-0.115, -0.025);
  s.quadraticCurveTo(-0.065, 0.008, -0.016, 0.012);
  s.closePath();

  const bore = new THREE.Path();
  bore.absarc(0, 0, 0.009, 0, Math.PI * 2, true);
  s.holes.push(bore);

  const geom = new THREE.ExtrudeGeometry(s, {
    depth: thickness,
    bevelEnabled: true,
    bevelThickness: 0.0025,
    bevelSize: 0.002,
    bevelSegments: 2,
  });
  geom.translate(0, 0, -thickness * 0.5);
  geom.computeVertexNormals();
  return geom;
}

/**
 * Generates the iconic Blue Parachrom Hairspring as a 3D multi-turn spiral TubeGeometry
 * rising into a genuine Rolex Breguet overcoil terminal curve.
 */
function createParachromHairspringGeometry(
  innerR = 0.056,
  outerR = 0.258,
  turns = 9.5,
  tubeRadius = 0.0046,
  overcoilLift = -0.028
): THREE.BufferGeometry {
  const points: THREE.Vector3[] = [];
  const spiralSamples = 280;

  for (let i = 0; i <= spiralSamples; i++) {
    const u = i / spiralSamples;
    const angle = u * turns * Math.PI * 2;
    const r = innerR + (outerR - innerR) * u;
    points.push(new THREE.Vector3(Math.cos(angle) * r, Math.sin(angle) * r, 0));
  }

  // Smooth Breguet overcoil knee rising toward -Z (bridge side) and curving inward to stud
  const endAngle = turns * Math.PI * 2;
  const overcoilSamples = 44;
  for (let i = 1; i <= overcoilSamples; i++) {
    const v = i / overcoilSamples;
    const smoothLift = v * v * (3 - 2 * v);
    const angle = endAngle + v * Math.PI * 0.92;
    // Slight inward terminal curve (Phillips/Breguet curve)
    const r = outerR * (1 - 0.17 * Math.sin(v * Math.PI * 0.85)) + 0.015 * v;
    const z = overcoilLift * smoothLift;
    points.push(new THREE.Vector3(Math.cos(angle) * r, Math.sin(angle) * r, z));
  }

  const curve = new THREE.CatmullRomCurve3(points);
  const geom = new THREE.TubeGeometry(curve, 360, tubeRadius, 6, false);
  // Flatten slightly in XY vs Z to emulate a fine horological hairspring ribbon
  geom.scale(1, 1, 1.35);
  geom.computeVertexNormals();
  return geom;
}

/**
 * Generates a single machined pillar for the 8-pillar Calibre 4130 column wheel.
 */
function createColumnPillarGeometry(
  innerR: number,
  outerR: number,
  arcRadians: number,
  height: number
): THREE.BufferGeometry {
  const shape = new THREE.Shape();
  const half = arcRadians * 0.5;
  const segs = 6;
  shape.moveTo(Math.cos(-half) * innerR, Math.sin(-half) * innerR);
  for (let i = 1; i <= segs; i++) {
    const a = -half + (arcRadians * i) / segs;
    shape.lineTo(Math.cos(a) * innerR, Math.sin(a) * innerR);
  }
  for (let i = segs; i >= 0; i--) {
    const a = -half + (arcRadians * i) / segs;
    shape.lineTo(Math.cos(a) * outerR, Math.sin(a) * outerR);
  }
  shape.closePath();

  const geom = new THREE.ExtrudeGeometry(shape, {
    depth: height,
    bevelEnabled: true,
    bevelThickness: 0.004,
    bevelSize: 0.003,
    bevelSegments: 2,
  });
  // Extend along -Z (towards caseback viewer)
  geom.translate(0, 0, -height);
  geom.computeVertexNormals();
  return geom;
}

/**
 * Generates an extruded cardioid heart cam for chronograph zero-reset.
 */
function createHeartCamGeometry(scale = 0.085, thickness = 0.022): THREE.BufferGeometry {
  const shape = new THREE.Shape();
  const steps = 40;
  for (let i = 0; i <= steps; i++) {
    const t = (i / steps) * Math.PI * 2;
    const r = scale * (0.68 + 0.38 * Math.cos(t));
    const x = Math.sin(t) * r * 0.92;
    const y = Math.cos(t) * r - scale * 0.18;
    if (i === 0) shape.moveTo(x, y);
    else shape.lineTo(x, y);
  }
  shape.closePath();

  const bore = new THREE.Path();
  bore.absarc(0, 0, scale * 0.25, 0, Math.PI * 2, true);
  shape.holes.push(bore);

  const geom = new THREE.ExtrudeGeometry(shape, {
    depth: thickness,
    bevelEnabled: true,
    bevelThickness: 0.0025,
    bevelSize: 0.002,
    bevelSegments: 2,
  });
  geom.translate(0, 0, -thickness * 0.5);
  geom.computeVertexNormals();
  return geom;
}

/**
 * Generates an extruded asymmetric Rolex Paraflex brass leaf spring clip matching reference photo.
 */
function createParaflexSpringGeometry(scale = 1.0, thickness = 0.011): THREE.BufferGeometry {
  const s = new THREE.Shape();
  const outerR = 0.095 * scale;
  const innerR = 0.072 * scale;
  const segs = 28;

  // Outer perimeter (ring with twin vertical anchor tabs)
  s.absarc(0, 0, outerR, 0, Math.PI * 2, false);

  // Left crescent cutout
  const leftHole = new THREE.Path();
  for (let i = 0; i <= segs; i++) {
    const a = Math.PI * 0.64 + (Math.PI * 0.72 * i) / segs;
    const x = Math.cos(a) * innerR;
    const y = Math.sin(a) * innerR;
    if (i === 0) leftHole.moveTo(x, y);
    else leftHole.lineTo(x, y);
  }
  leftHole.lineTo(-0.022 * scale, -0.058 * scale);
  leftHole.lineTo(-0.038 * scale, -0.012 * scale);
  leftHole.lineTo(-0.018 * scale, 0.056 * scale);
  leftHole.closePath();
  s.holes.push(leftHole);

  // Right crescent cutout
  const rightHole = new THREE.Path();
  for (let i = 0; i <= segs; i++) {
    const a = -Math.PI * 0.36 + (Math.PI * 0.72 * i) / segs;
    const x = Math.cos(a) * innerR;
    const y = Math.sin(a) * innerR;
    if (i === 0) rightHole.moveTo(x, y);
    else rightHole.lineTo(x, y);
  }
  rightHole.lineTo(0.022 * scale, 0.058 * scale);
  rightHole.lineTo(0.038 * scale, 0.012 * scale);
  rightHole.lineTo(0.018 * scale, -0.056 * scale);
  rightHole.closePath();
  s.holes.push(rightHole);

  // Central tilted rectangular window right over the glowing ruby jewel
  const centerHole = new THREE.Path();
  const tilt = -0.34;
  const hw = 0.022 * scale;
  const hh = 0.036 * scale;
  const corners: [number, number][] = [
    [-hw, -hh],
    [hw, -hh],
    [hw, hh],
    [-hw, hh],
  ];
  corners.forEach(([cx, cy], idx) => {
    const rx = cx * Math.cos(tilt) - cy * Math.sin(tilt);
    const ry = cx * Math.sin(tilt) + cy * Math.cos(tilt);
    if (idx === 0) centerHole.moveTo(rx, ry);
    else centerHole.lineTo(rx, ry);
  });
  centerHole.closePath();
  s.holes.push(centerHole);

  const geom = new THREE.ExtrudeGeometry(s, {
    depth: thickness,
    bevelEnabled: true,
    bevelThickness: 0.002,
    bevelSize: 0.0018,
    bevelSegments: 2,
    curveSegments: 24,
  });
  geom.translate(0, 0, -thickness * 0.5);
  geom.computeVertexNormals();
  return geom;
}

/**
 * Reverses triangle winding of a ShapeGeometry so its front normal faces -Z,
 * and maps planar UVs so text drawn left-to-right on a canvas reads upright from -Z.
 */
function applyBackFacePlanarUVs(geom: THREE.BufferGeometry, halfExtent: number): THREE.BufferGeometry {
  const index = geom.getIndex();
  if (index) {
    const arr = index.array as Uint16Array | Uint32Array;
    for (let i = 0; i < arr.length; i += 3) {
      const tmp = arr[i + 1];
      arr[i + 1] = arr[i + 2];
      arr[i + 2] = tmp;
    }
    index.needsUpdate = true;
  }

  const pos = geom.getAttribute('position');
  const uv = new Float32Array(pos.count * 2);
  const invSpan = 1 / (2 * halfExtent);
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    // Viewing from -Z looking +Z: -X is screen RIGHT (u=1), +X is screen LEFT (u=0), +Y is TOP (v=1)
    uv[i * 2] = 0.5 - x * invSpan;
    uv[i * 2 + 1] = 0.5 + y * invSpan;
  }
  geom.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  geom.computeVertexNormals();
  return geom;
}

/**
 * Normalizes planar UVs on extruded rhodium bridges so Côtes de Genève stripes align cleanly.
 */
function normalizeBridgeUVs(geom: THREE.BufferGeometry, scale = 3.0): THREE.BufferGeometry {
  const pos = geom.getAttribute('position');
  const uv = geom.getAttribute('uv');
  if (pos && uv) {
    for (let i = 0; i < pos.count; i++) {
      uv.setXY(i, pos.getX(i) / scale + 0.5, pos.getY(i) / scale + 0.5);
    }
    uv.needsUpdate = true;
  }
  return geom;
}

/**
 * Builds the Calibre 4130 semicircular openworked Perpetual Rotor 2D Shape.
 * Heavy mass occupies the -X arc (angles 102°..282° in XY), framing the balance wheel &
 * column wheel cleanly when viewed from -Z.
 */
function createRotorShape(outerR = 1.46): THREE.Shape {
  const s = new THREE.Shape();
  const startA = (102 * Math.PI) / 180;
  const endA = (282 * Math.PI) / 180;
  const hubOuterR = 0.48;

  // Outer semicircular rim
  s.absarc(0, 0, outerR, startA, endA, false);
  // Straight/slightly waisted transition back to the central hub flange
  s.lineTo(Math.cos(endA + 0.14) * hubOuterR, Math.sin(endA + 0.14) * hubOuterR);
  // Sculpted hub collar hugging the ball-bearing housing on the +X side (holds red "DAYTONA")
  s.absarc(0, 0, hubOuterR, endA + 0.14, startA + Math.PI * 2 - 0.14, false);
  s.closePath();

  // Central ball-bearing bore
  const hubHole = new THREE.Path();
  hubHole.absarc(0, 0, 0.285, 0, Math.PI * 2, true);
  s.holes.push(hubHole);

  // Two openworked curved skeleton windows revealing bridges & red reverser wheels underneath
  const windows: [number, number][] = [
    [(116 * Math.PI) / 180, (186 * Math.PI) / 180],
    [(198 * Math.PI) / 180, (268 * Math.PI) / 180],
  ];
  const winIn = 0.58;
  const winOut = 1.02;

  windows.forEach(([a0, a1]) => {
    const hole = new THREE.Path();
    const segs = 18;
    hole.moveTo(Math.cos(a0) * winIn, Math.sin(a0) * winIn);
    for (let k = 1; k <= segs; k++) {
      const a = a0 + ((a1 - a0) * k) / segs;
      hole.lineTo(Math.cos(a) * winIn, Math.sin(a) * winIn);
    }
    for (let k = segs; k >= 0; k--) {
      const a = a0 + ((a1 - a0) * k) / segs;
      hole.lineTo(Math.cos(a) * winOut, Math.sin(a) * winOut);
    }
    hole.closePath();
    s.holes.push(hole);
  });

  return s;
}

/**
 * Builds the thickened heavy oscillating outer rim arc of the Perpetual Rotor.
 */
function createRotorRimShape(innerR = 1.18, outerR = 1.46): THREE.Shape {
  const s = new THREE.Shape();
  const startA = (103 * Math.PI) / 180;
  const endA = (281 * Math.PI) / 180;
  s.absarc(0, 0, outerR, startA, endA, false);
  s.absarc(0, 0, innerR, endA, startA, true);
  s.closePath();
  return s;
}

// ============================================================================
// PROCEDURAL CANVAS TEXTURES (ROTOR & BRIDGE ENGRAVINGS)
// ============================================================================

function drawCurvedText(
  ctx: CanvasRenderingContext2D,
  text: string,
  cx: number,
  cy: number,
  radius: number,
  startAngle: number,
  angleStep: number,
  outwardFacing = true
): void {
  const chars = text.split('');
  const totalAngle = (chars.length - 1) * angleStep;
  const firstAngle = startAngle - totalAngle * 0.5;
  for (let i = 0; i < chars.length; i++) {
    const a = firstAngle + i * angleStep;
    ctx.save();
    ctx.translate(cx + Math.cos(a) * radius, cy + Math.sin(a) * radius);
    ctx.rotate(outwardFacing ? a + Math.PI * 0.5 : a - Math.PI * 0.5);
    ctx.fillText(chars[i], 0, 0);
    ctx.restore();
  }
}

/**
 * Creates a crisp 1024x1024 brushed rhodium top color texture + matching metalness map
 * for the Perpetual Rotor with vibrant glossy crimson-red "DAYTONA" around the hub
 * and gleaming gold "PERPETUAL CHRONOMETER" + Rolex Coronet along the outer rim.
 */
function createRotorTopTextures(
  outerR = 1.46
): { colorMap: THREE.CanvasTexture; metalnessMap: THREE.CanvasTexture } | null {
  if (typeof document === 'undefined') return null;
  const size = 1024;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  const metalCanvas = document.createElement('canvas');
  metalCanvas.width = size;
  metalCanvas.height = size;
  const mCtx = metalCanvas.getContext('2d');
  if (!mCtx) return null;

  const cx = size * 0.5;
  const cy = size * 0.5;
  const pxPerUnit = size / (outerR * 2);

  // Base brushed rhodium metallic finish
  ctx.fillStyle = '#dde1e8';
  ctx.fillRect(0, 0, size, size);

  // Default metallic rotor surface (~0.76 metalness so bright silver sheen stays vibrant)
  mCtx.fillStyle = '#c2c2c2';
  mCtx.fillRect(0, 0, size, size);

  // Fine circular brushed rotor grain
  let seed = 413099;
  const rand = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  for (let r = 90; r < size * 0.5; r += 1.4) {
    const v = Math.round(202 + (rand() - 0.5) * 38);
    ctx.strokeStyle = `rgba(${v},${v + 2},${v + 5},0.42)`;
    ctx.lineWidth = 1.1;
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.stroke();
  }

  // Subtle sunburst anisotropic metallic sheen
  const sheen = ctx.createLinearGradient(0, 0, size, size);
  sheen.addColorStop(0, 'rgba(255,255,255,0.18)');
  sheen.addColorStop(0.45, 'rgba(130,136,148,0.08)');
  sheen.addColorStop(0.75, 'rgba(255,255,255,0.22)');
  sheen.addColorStop(1, 'rgba(105,112,124,0.12)');
  ctx.fillStyle = sheen;
  ctx.fillRect(0, 0, size, size);

  // Decorative gleaming gold circumferential inlay line along rotor weight rim (phi -74°..+98°)
  ctx.strokeStyle = '#dfb54b';
  ctx.lineWidth = 7;
  ctx.beginPath();
  ctx.arc(cx, cy, 1.15 * pxPerUnit, (-74 * Math.PI) / 180, (98 * Math.PI) / 180);
  ctx.stroke();

  mCtx.strokeStyle = '#999999';
  mCtx.lineWidth = 7;
  mCtx.beginPath();
  mCtx.arc(cx, cy, 1.15 * pxPerUnit, (-74 * Math.PI) / 180, (98 * Math.PI) / 180);
  mCtx.stroke();

  // Subtle recessed metallic step ring
  ctx.strokeStyle = 'rgba(65,70,80,0.5)';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.arc(cx, cy, 1.07 * pxPerUnit, (-74 * Math.PI) / 180, (98 * Math.PI) / 180);
  ctx.stroke();

  // Gleaming Gold "PERPETUAL" & "CHRONOMETER" engraved along the heavy rim arc
  ctx.fillStyle = '#c89628';
  ctx.font = '700 38px "Inter", "Helvetica Neue", Arial, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  drawCurvedText(ctx, 'PERPETUAL', cx, cy, 1.29 * pxPerUnit, (-38 * Math.PI) / 180, 0.072, true);
  drawCurvedText(ctx, 'CHRONOMETER', cx, cy, 1.29 * pxPerUnit, (50 * Math.PI) / 180, 0.068, true);

  mCtx.fillStyle = '#666666';
  mCtx.font = '700 38px "Inter", "Helvetica Neue", Arial, sans-serif';
  mCtx.textAlign = 'center';
  mCtx.textBaseline = 'middle';
  drawCurvedText(mCtx, 'PERPETUAL', cx, cy, 1.29 * pxPerUnit, (-38 * Math.PI) / 180, 0.072, true);
  drawCurvedText(mCtx, 'CHRONOMETER', cx, cy, 1.29 * pxPerUnit, (50 * Math.PI) / 180, 0.068, true);

  // Gold 5-point Rolex Coronet between PERPETUAL and CHRONOMETER at phi = +6°
  const crownAngle = (6 * Math.PI) / 180;
  const crownR = 1.29 * pxPerUnit;
  const drawCrown = (targetCtx: CanvasRenderingContext2D, color: string) => {
    targetCtx.save();
    targetCtx.translate(cx + Math.cos(crownAngle) * crownR, cy + Math.sin(crownAngle) * crownR);
    targetCtx.rotate(crownAngle + Math.PI * 0.5);
    targetCtx.fillStyle = color;
    targetCtx.strokeStyle = color;
    targetCtx.lineWidth = 3.2;
    targetCtx.beginPath();
    targetCtx.ellipse(0, 14, 16, 5, 0, 0, Math.PI * 2);
    targetCtx.stroke();
    const tines: [number, number][] = [
      [-18, -14],
      [-9, -18],
      [0, -21],
      [9, -18],
      [18, -14],
    ];
    tines.forEach(([tx, ty]) => {
      targetCtx.beginPath();
      targetCtx.moveTo(tx * 0.45, 10);
      targetCtx.lineTo(tx, ty);
      targetCtx.stroke();
      targetCtx.beginPath();
      targetCtx.arc(tx, ty - 2, 3.2, 0, Math.PI * 2);
      targetCtx.fill();
    });
    targetCtx.restore();
  };
  drawCrown(ctx, '#c89628');
  drawCrown(mCtx, '#666666');

  // Signature RED "DAYTONA" curving tightly around the central hub collar on the +X side (phi = Math.PI)
  // Painted non-metallic lacquer in metalnessMap so crimson red pops sharply from every rear angle!
  ctx.fillStyle = '#d91224';
  ctx.font = '900 42px "Inter", "Helvetica Neue", Arial, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  drawCurvedText(ctx, 'DAYTONA', cx, cy, 0.388 * pxPerUnit, Math.PI, 0.185, true);

  mCtx.fillStyle = '#141414';
  mCtx.font = '900 42px "Inter", "Helvetica Neue", Arial, sans-serif';
  mCtx.textAlign = 'center';
  mCtx.textBaseline = 'middle';
  drawCurvedText(mCtx, 'DAYTONA', cx, cy, 0.388 * pxPerUnit, Math.PI, 0.185, true);

  // Subtle bevel ring around the central hub collar
  ctx.strokeStyle = 'rgba(55, 60, 70, 0.55)';
  ctx.lineWidth = 3.5;
  ctx.beginPath();
  ctx.arc(cx, cy, 0.465 * pxPerUnit, 0, Math.PI * 2);
  ctx.stroke();

  const colorMap = new THREE.CanvasTexture(canvas);
  colorMap.anisotropy = 8;
  colorMap.colorSpace = THREE.SRGBColorSpace;
  colorMap.needsUpdate = true;

  const metalnessMap = new THREE.CanvasTexture(metalCanvas);
  metalnessMap.anisotropy = 8;
  metalnessMap.needsUpdate = true;

  return { colorMap, metalnessMap };
}

/**
 * Creates a transparent high-res gold engraving overlay texture for the Calibre 4130 bridges
 * featuring the iconic gold framed "4130" cartouche and "ROLEX GENEVA · 44 JEWELS".
 */
function createBridgeEngravingTexture(): THREE.CanvasTexture | null {
  if (typeof document === 'undefined') return null;
  const size = 1024;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  ctx.clearRect(0, 0, size, size);
  const cx = size * 0.5;
  const cy = size * 0.5;
  const halfExtent = 1.5;
  const pxPerUnit = size / (halfExtent * 2);

  // World (x, y) -> canvas (cx - x*px, cy - y*px)
  const toCanvas = (x: number, y: number): [number, number] => [
    cx - x * pxPerUnit,
    cy - y * pxPerUnit,
  ];

  // 1. Gold-framed "4130" cartouche on the lower chronograph bridge (world x = +0.16, y = -0.78)
  const [c4130x, c4130y] = toCanvas(0.16, -0.78);
  ctx.save();
  ctx.translate(c4130x, c4130y);
  ctx.rotate(-0.42);
  ctx.strokeStyle = '#c9a145';
  ctx.lineWidth = 4;
  ctx.strokeRect(-62, -26, 124, 52);
  ctx.fillStyle = '#c9a145';
  ctx.font = '700 38px "Inter", Arial, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('4130', 0, 2);
  ctx.restore();

  // 2. "ROLEX" & "GENEVA" & "FORTY-FOUR 44 JEWELS · SWISS" on the barrel/train bridge (world x = -0.68, y = +0.12)
  const [rX, rY] = toCanvas(-0.68, 0.14);
  ctx.save();
  ctx.translate(rX, rY);
  ctx.rotate(-0.18);
  ctx.fillStyle = '#bd963c';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = '700 30px "Cormorant Garamond", Georgia, serif';
  ctx.fillText('ROLEX', 0, -34);
  ctx.font = '600 22px "Inter", Arial, sans-serif';
  ctx.fillText('GENEVA', 0, -4);
  ctx.font = '600 15px "Inter", Arial, sans-serif';
  ctx.fillText('FORTY-FOUR 44 JEWELS', 0, 24);
  ctx.font = '600 14px "Inter", Arial, sans-serif';
  ctx.fillText('SWISS · ADJUSTED 5 POS.', 0, 46);
  ctx.restore();

  const tex = new THREE.CanvasTexture(canvas);
  tex.anisotropy = 8;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

// ============================================================================
// MAINPLATE JEWEL & SCREW POSITIONS (in Calibre 4130 XY coordinates)
// ============================================================================

const MAINPLATE_JEWEL_POSITIONS: [number, number, number][] = [
  // [x, y, radius] — authentic jewel cluster across gear train, chronograph, barrel & escapement
  [0.0, 0.0, 0.055], // Center wheel jewel
  [0.0, -0.68, 0.048], // 6h Fourth wheel / small seconds jewel
  [0.68, 0.0, 0.045], // 3h 30-min counter jewel
  [-0.68, 0.0, 0.045], // 9h 12-hr counter jewel
  [-0.48, 0.42, 0.058], // Mainspring barrel arbor jewel
  [0.44, 0.62, 0.042], // Escape wheel pivot jewel
  [0.24, 0.72, 0.036], // Pallet fork pivot jewel
  [0.0, 0.86, 0.052], // Balance staff lower cap jewel
  [0.68, -0.58, 0.044], // Column wheel base bearing
  [-0.36, -0.22, 0.046], // Reverser wheel 1 pivot
  [-0.12, -0.44, 0.046], // Reverser wheel 2 pivot
  [0.32, -0.34, 0.04], // Third wheel intermediate jewel
  [-0.34, 0.02, 0.038], // Winding intermediate jewel
  [0.18, 0.34, 0.038], // Chrono driving intermediate jewel
  [-0.86, 0.48, 0.036], // Crown wheel bearing
  [-0.96, -0.38, 0.036], // Reduction wheel bearing
  [0.92, 0.36, 0.036], // Minute jumper bearing
  [0.42, -0.88, 0.036], // Coupling yoke bearing
  [-0.52, -0.78, 0.038], // Automatic train bearing
  [0.86, -0.22, 0.035], // Operating lever pivot
  [-0.22, 0.68, 0.035], // Click pivot jewel
  [0.58, 0.24, 0.035], // Brake lever pivot
  [-0.78, -0.68, 0.035], // Reduction pinion jewel
  [0.16, -0.98, 0.035], // Reset hammer pivot
];

const MAINPLATE_SCREW_POSITIONS: [number, number, number][] = [
  [-1.24, 0.56, 0.048],
  [1.24, 0.56, 0.048],
  [-1.22, -0.62, 0.048],
  [1.22, -0.62, 0.048],
  [0.0, -1.32, 0.046],
  [-0.72, 1.14, 0.046],
  [0.72, 1.14, 0.046],
  [-1.34, 0.0, 0.044],
  [1.34, 0.0, 0.044],
  [0.52, -1.16, 0.042],
  [-0.52, -1.16, 0.042],
  [1.06, 0.88, 0.042],
];

const BRIDGE_JEWEL_POSITIONS: [number, number, number][] = [
  [-0.48, 0.42, 0.056],
  [-0.36, -0.22, 0.048],
  [-0.12, -0.44, 0.048],
  [0.0, -0.68, 0.048],
  [0.32, -0.34, 0.044],
  [-0.78, -0.38, 0.042],
  [0.64, 0.14, 0.042],
  [-0.82, 0.52, 0.042],
  [0.34, -0.94, 0.042],
];

const BRIDGE_SCREW_POSITIONS: [number, number, number][] = [
  [-1.12, 0.48, 0.052],
  [-1.08, -0.36, 0.052],
  [-0.54, -0.96, 0.05],
  [0.14, -1.18, 0.05],
  [1.06, -0.18, 0.05],
  [1.02, 0.44, 0.05],
  [0.74, 0.88, 0.048],
  [-0.74, 0.88, 0.048],
  [0.48, 0.18, 0.046],
  [-0.28, -0.64, 0.046],
];

// ============================================================================
// SUB-COMPONENT: POLISHED SLOTTED SCREW
// ============================================================================

interface SlottedScrewProps {
  position: [number, number, number];
  radius?: number;
  height?: number;
  material: THREE.Material;
  slotMaterial: THREE.Material;
  angle?: number;
}

const SlottedScrew: React.FC<SlottedScrewProps> = ({
  position,
  radius = 0.048,
  height = 0.022,
  material,
  slotMaterial,
  angle = 0.4,
}) => (
  <group position={position} rotation={[0, 0, angle]}>
    <mesh rotation={[Math.PI * 0.5, 0, 0]} material={material}>
      <cylinderGeometry args={[radius, radius * 0.94, height, 20]} />
    </mesh>
    {/* Crisp dark machined screw slot facing -Z */}
    <mesh position={[0, 0, -height * 0.51]} material={slotMaterial}>
      <boxGeometry args={[radius * 1.72, radius * 0.24, 0.005]} />
    </mesh>
  </group>
);

// ============================================================================
// MAIN CALIBRE 4130 MOVEMENT ASSEMBLY
// ============================================================================

export const MovementAssembly: React.FC = () => {
  const materials = useMemo(() => getWatchMaterials(), []);

  // Reduced motion preference
  const reducedMotionRef = useRef(false);
  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return;
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    reducedMotionRef.current = mq.matches;
    const onChange = (e: MediaQueryListEvent) => {
      reducedMotionRef.current = e.matches;
    };
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);

  // Live animation refs
  const barrelDrumRef = useRef<THREE.Group>(null);
  const crownWheelRef = useRef<THREE.Mesh>(null);
  const centerWheelRef = useRef<THREE.Mesh>(null);
  const thirdWheelRef = useRef<THREE.Mesh>(null);
  const fourthWheelRef = useRef<THREE.Mesh>(null);
  const minuteCounterWheelRef = useRef<THREE.Mesh>(null);
  const hourCounterWheelRef = useRef<THREE.Mesh>(null);

  const balanceWheelRef = useRef<THREE.Group>(null);
  const hairspringRef = useRef<THREE.Group>(null);
  const escapeWheelRef = useRef<THREE.Group>(null);
  const palletForkRef = useRef<THREE.Group>(null);

  const columnWheelRef = useRef<THREE.Group>(null);
  const verticalClutchWheelRef = useRef<THREE.Group>(null);
  const resetHammerRef = useRef<THREE.Group>(null);
  const clutchLeverRef = useRef<THREE.Group>(null);

  const reverserOneRef = useRef<THREE.Mesh>(null);
  const reverserTwoRef = useRef<THREE.Mesh>(null);
  const perpetualRotorRef = useRef<THREE.Group>(null);

  // InstancedMesh refs for mainplate jewels, chatons, and screws
  const jewelInstRef = useRef<THREE.InstancedMesh>(null);
  const chatonInstRef = useRef<THREE.InstancedMesh>(null);
  const mpScrewInstRef = useRef<THREE.InstancedMesh>(null);
  const rotorBallInstRef = useRef<THREE.InstancedMesh>(null);

  // Damped mechanical state refs
  const currentColumnAngleRef = useRef(0);
  const resetHammerPulseRef = useRef(0);
  const simClockRef = useRef(0);

  // Build all procedural geometries, textures, and local materials once & track for disposal
  const resources = useMemo(() => {
    const geometries: THREE.BufferGeometry[] = [];
    const textures: THREE.Texture[] = [];
    const localMaterials: THREE.Material[] = [];

    const trackGeom = <T extends THREE.BufferGeometry>(g: T): T => {
      geometries.push(g);
      return g;
    };
    const trackMat = <T extends THREE.Material>(m: T): T => {
      localMaterials.push(m);
      return m;
    };

    // ---- Local accent materials (cleanly disposed on unmount) ----
    const darkSlotMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: new THREE.Color('#23262e'),
        metalness: 0.6,
        roughness: 0.65,
      })
    );

    const rhodiumWellMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: new THREE.Color('#686d78'),
        metalness: 0.86,
        roughness: 0.38,
        envMapIntensity: 0.95,
      })
    );

    const steelBrushedMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: new THREE.Color('#cfd5de'),
        metalness: 0.95,
        roughness: 0.24,
        envMapIntensity: 1.2,
      })
    );

    const palletRubyMat = trackMat(
      new THREE.MeshPhysicalMaterial({
        color: new THREE.Color('#eb4da4'),
        emissive: new THREE.Color('#6b0f45'),
        emissiveIntensity: 0.28,
        metalness: 0.04,
        roughness: 0.08,
        transmission: 0.45,
        ior: 1.77,
        clearcoat: 1.0,
        envMapIntensity: 1.5,
      })
    );

    // ---- CanvasTextures for Rotor & Bridges ----
    const rotorTexSet = createRotorTopTextures(1.46);
    if (rotorTexSet) {
      textures.push(rotorTexSet.colorMap, rotorTexSet.metalnessMap);
    }
    const rotorFaceMat = trackMat(
      new THREE.MeshStandardMaterial({
        map: rotorTexSet?.colorMap ?? undefined,
        metalnessMap: rotorTexSet?.metalnessMap ?? undefined,
        color: new THREE.Color('#ffffff'),
        metalness: 1.0,
        roughness: 0.26,
        envMapIntensity: 1.2,
        side: THREE.DoubleSide,
      })
    );

    const bridgeEngraveTex = createBridgeEngravingTexture();
    if (bridgeEngraveTex) textures.push(bridgeEngraveTex);
    const bridgeEngraveMat = trackMat(
      new THREE.MeshStandardMaterial({
        map: bridgeEngraveTex ?? undefined,
        transparent: true,
        alphaTest: 0.05,
        metalness: 0.55,
        roughness: 0.24,
        envMapIntensity: 1.25,
        depthWrite: false,
        side: THREE.DoubleSide,
      })
    );

    // ---- 1. Mainplate Base & Tabbed Ring ----
    const mainplateShape = new THREE.Shape();
    mainplateShape.absarc(0, 0, 1.495, 0, Math.PI * 2, false);
    const mainplateGeom = trackGeom(
      normalizeBridgeUVs(
        new THREE.ExtrudeGeometry(mainplateShape, {
          depth: 0.068,
          bevelEnabled: true,
          bevelThickness: 0.006,
          bevelSize: 0.008,
          bevelSegments: 2,
          curveSegments: 64,
        }),
        2.8
      )
    );
    mainplateGeom.translate(0, 0, -0.034);

    // ---- 2. Mainspring Barrel Geometries ----
    const barrelDrumGear = trackGeom(
      createGearGeometry(0.56, 0.14, 72, 0.064, 0, { toothDepth: 0.028 })
    );
    const ratchetWheelGeom = trackGeom(
      createGearGeometry(0.45, 0.12, 48, 0.022, 0, { toothDepth: 0.022 })
    );
    const crownWindingWheelGeom = trackGeom(
      createGearGeometry(0.24, 0.09, 32, 0.022, 0, { toothDepth: 0.018 })
    );

    // ---- 3. Going Gear Train Geometries ----
    const centerWheelGeom = trackGeom(createGearGeometry(0.42, 0.29, 64, 0.024, 5));
    const thirdWheelGeom = trackGeom(createGearGeometry(0.32, 0.22, 48, 0.022, 5));
    const fourthWheelGeom = trackGeom(createGearGeometry(0.34, 0.24, 54, 0.022, 5));
    const minCounterWheelGeom = trackGeom(createGearGeometry(0.31, 0.21, 46, 0.022, 4));
    const hourCounterWheelGeom = trackGeom(createGearGeometry(0.32, 0.22, 48, 0.022, 4));
    const intermediatePinionGeom = trackGeom(
      createGearGeometry(0.11, 0.04, 12, 0.055, 0, { toothDepth: 0.018, bevel: false })
    );

    // ---- 4. Free-Sprung Balance Wheel Geometries ----
    const balanceRimShape = new THREE.Shape();
    balanceRimShape.absarc(0, 0, 0.44, 0, Math.PI * 2, false);
    const balanceRimHole = new THREE.Path();
    balanceRimHole.absarc(0, 0, 0.382, 0, Math.PI * 2, true);
    balanceRimShape.holes.push(balanceRimHole);
    const balanceRimGeom = trackGeom(
      new THREE.ExtrudeGeometry(balanceRimShape, {
        depth: 0.042,
        bevelEnabled: true,
        bevelThickness: 0.005,
        bevelSize: 0.004,
        bevelSegments: 2,
        curveSegments: 56,
      })
    );
    balanceRimGeom.translate(0, 0, -0.021);

    // Microstella fluted gold nut
    const microstellaNutGeom = trackGeom(
      createGearGeometry(0.032, 0.01, 8, 0.024, 0, {
        toothDepth: 0.006,
        boreRadius: 0.009,
        bevel: true,
      })
    );

    // ---- 5. Parachrom Hairspring ----
    const hairspringGeom = trackGeom(
      createParachromHairspringGeometry(0.058, 0.258, 9.5, 0.0046, -0.03)
    );

    // ---- 6. Paraflex Shock Spring ----
    const paraflexSpringGeom = trackGeom(createParaflexSpringGeometry(1.05, 0.012));

    // ---- 7. Escapement Geometries ----
    const escapeWheelGeom = trackGeom(createClubEscapeWheelGeometry(0.22, 15, 0.022));
    const palletForkGeom = trackGeom(createPalletForkGeometry(0.02));

    // ---- 8. Column Wheel Geometries ----
    const columnRatchetGeom = trackGeom(
      createGearGeometry(0.23, 0.08, 16, 0.028, 0, { toothDepth: 0.032, boreRadius: 0.045 })
    );
    const columnPillarGeom = trackGeom(createColumnPillarGeometry(0.092, 0.175, 0.36, 0.068));

    // ---- 9. Vertical Clutch, Heart Cams & Operating Levers ----
    const clutchLowerWheelGeom = trackGeom(createGearGeometry(0.36, 0.22, 60, 0.02, 0));
    const clutchUpperWheelGeom = trackGeom(createGearGeometry(0.33, 0.19, 54, 0.02, 4));
    const heartCamGeom = trackGeom(createHeartCamGeometry(0.082, 0.022));

    // Sweeping chronograph operating lever linking column wheel (+0.68,-0.58) to center clutch (0,0)
    const operatingLeverShape = new THREE.Shape();
    operatingLeverShape.moveTo(0.02, -0.34);
    operatingLeverShape.quadraticCurveTo(0.32, -0.36, 0.56, -0.49);
    operatingLeverShape.lineTo(0.59, -0.43);
    operatingLeverShape.quadraticCurveTo(0.34, -0.28, 0.14, -0.18);
    operatingLeverShape.quadraticCurveTo(0.24, -0.04, 0.21, 0.16);
    operatingLeverShape.lineTo(0.14, 0.15);
    operatingLeverShape.quadraticCurveTo(0.14, -0.05, 0.02, -0.18);
    operatingLeverShape.quadraticCurveTo(-0.18, -0.08, -0.21, 0.12);
    operatingLeverShape.lineTo(-0.27, 0.1);
    operatingLeverShape.quadraticCurveTo(-0.25, -0.18, 0.02, -0.34);
    operatingLeverShape.closePath();
    const operatingLeverGeom = trackGeom(
      new THREE.ExtrudeGeometry(operatingLeverShape, {
        depth: 0.022,
        bevelEnabled: true,
        bevelThickness: 0.003,
        bevelSize: 0.003,
        bevelSegments: 2,
      })
    );
    operatingLeverGeom.translate(0, 0, -0.011);

    // Reset hammer arm spanning across the heart cams
    const resetHammerShape = new THREE.Shape();
    resetHammerShape.moveTo(-0.66, -0.11);
    resetHammerShape.lineTo(-0.56, -0.16);
    resetHammerShape.quadraticCurveTo(-0.22, -0.15, 0.0, -0.11);
    resetHammerShape.quadraticCurveTo(0.28, -0.15, 0.62, -0.12);
    resetHammerShape.lineTo(0.65, -0.05);
    resetHammerShape.quadraticCurveTo(0.28, -0.09, 0.0, -0.04);
    resetHammerShape.quadraticCurveTo(-0.25, -0.09, -0.62, -0.05);
    resetHammerShape.closePath();
    const resetHammerGeom = trackGeom(
      new THREE.ExtrudeGeometry(resetHammerShape, {
        depth: 0.02,
        bevelEnabled: true,
        bevelThickness: 0.003,
        bevelSize: 0.0025,
        bevelSegments: 2,
      })
    );
    resetHammerGeom.translate(0, 0, -0.01);

    // ---- 10. Sculpted Calibre 4130 Bridges ----
    // 10a. Full-Span Traversing Balance Bridge at 12 o'clock (y = +0.86)
    const balBridgeShape = new THREE.Shape();
    balBridgeShape.moveTo(-0.74, 0.72);
    balBridgeShape.quadraticCurveTo(-0.42, 0.76, -0.17, 0.72);
    balBridgeShape.absarc(0, 0.86, 0.18, -Math.PI * 0.75, -Math.PI * 0.25, false);
    balBridgeShape.quadraticCurveTo(0.42, 0.76, 0.74, 0.72);
    balBridgeShape.quadraticCurveTo(0.84, 0.86, 0.68, 1.02);
    balBridgeShape.quadraticCurveTo(0.38, 0.96, 0.16, 1.01);
    balBridgeShape.absarc(0, 0.86, 0.18, Math.PI * 0.25, Math.PI * 0.75, false);
    balBridgeShape.quadraticCurveTo(-0.38, 0.96, -0.68, 1.02);
    balBridgeShape.quadraticCurveTo(-0.84, 0.86, -0.74, 0.72);
    balBridgeShape.closePath();
    const balBridgeHole = new THREE.Path();
    balBridgeHole.absarc(0, 0.86, 0.112, 0, Math.PI * 2, true);
    balBridgeShape.holes.push(balBridgeHole);

    const balanceBridgeGeom = trackGeom(
      normalizeBridgeUVs(
        new THREE.ExtrudeGeometry(balBridgeShape, {
          depth: 0.052,
          bevelEnabled: true,
          bevelThickness: 0.007,
          bevelSize: 0.007,
          bevelSegments: 3,
          curveSegments: 28,
        }),
        2.6
      )
    );
    balanceBridgeGeom.translate(0, 0, -0.026);

    // 10b. Main Barrel & Gear Train Bridge (covering -X half & lower-left)
    const trainBridgeShape = new THREE.Shape();
    trainBridgeShape.absarc(0, 0, 1.44, (112 * Math.PI) / 180, (254 * Math.PI) / 180, false);
    // Curve inward around center & lower zone
    trainBridgeShape.quadraticCurveTo(-0.18, -1.16, -0.06, -0.72);
    trainBridgeShape.quadraticCurveTo(-0.08, -0.34, -0.22, -0.08);
    trainBridgeShape.quadraticCurveTo(-0.14, 0.22, -0.36, 0.48);
    trainBridgeShape.quadraticCurveTo(-0.52, 0.72, -0.54, 1.33);
    trainBridgeShape.closePath();

    const trainBridgeGeom = trackGeom(
      normalizeBridgeUVs(
        new THREE.ExtrudeGeometry(trainBridgeShape, {
          depth: 0.058,
          bevelEnabled: true,
          bevelThickness: 0.008,
          bevelSize: 0.008,
          bevelSegments: 3,
          curveSegments: 40,
        }),
        2.6
      )
    );
    trainBridgeGeom.translate(0, 0, -0.029);

    // 10c. Sculpted Chronograph & Lower Train Bridge (+X side, framing column wheel & balance)
    const chronoBridgeShape = new THREE.Shape();
    chronoBridgeShape.moveTo(0.02, -1.42);
    // Lower perimeter sweeping toward column wheel
    chronoBridgeShape.absarc(0, 0, 1.42, (-89 * Math.PI) / 180, (-48 * Math.PI) / 180, false);
    // Dramatic circular scalloped recess revealing the 8-pillar column wheel at (+0.68, -0.58)!
    chronoBridgeShape.quadraticCurveTo(0.86, -0.92, 0.56, -0.84);
    chronoBridgeShape.absarc(0.68, -0.58, 0.285, (-115 * Math.PI) / 180, (120 * Math.PI) / 180, true);
    // Sweeps upward into upper-right chronograph arm flanking the escapement
    chronoBridgeShape.quadraticCurveTo(0.88, -0.18, 1.34, -0.08);
    chronoBridgeShape.absarc(0, 0, 1.36, (-4 * Math.PI) / 180, (28 * Math.PI) / 180, false);
    chronoBridgeShape.quadraticCurveTo(0.86, 0.44, 0.54, 0.28);
    chronoBridgeShape.quadraticCurveTo(0.28, 0.18, 0.16, -0.12);
    chronoBridgeShape.quadraticCurveTo(0.04, -0.44, -0.14, -0.66);
    chronoBridgeShape.quadraticCurveTo(-0.18, -1.04, 0.02, -1.42);
    chronoBridgeShape.closePath();

    const chronoBridgeGeom = trackGeom(
      normalizeBridgeUVs(
        new THREE.ExtrudeGeometry(chronoBridgeShape, {
          depth: 0.056,
          bevelEnabled: true,
          bevelThickness: 0.008,
          bevelSize: 0.008,
          bevelSegments: 3,
          curveSegments: 36,
        }),
        2.6
      )
    );
    chronoBridgeGeom.translate(0, 0, -0.028);

    // 10d. Upper-Right Chronograph Finger Bridge (matching photo's sleek curved Y-arm over clutch)
    const fingerBridgeShape = new THREE.Shape();
    fingerBridgeShape.moveTo(0.82, 0.34);
    fingerBridgeShape.quadraticCurveTo(0.46, 0.26, 0.18, 0.06);
    fingerBridgeShape.absarc(0, 0, 0.22, 0.25, -0.95, true);
    fingerBridgeShape.quadraticCurveTo(0.26, -0.22, 0.56, -0.22);
    fingerBridgeShape.quadraticCurveTo(0.88, -0.24, 1.12, -0.04);
    fingerBridgeShape.quadraticCurveTo(1.16, 0.2, 0.82, 0.34);
    fingerBridgeShape.closePath();
    const fingerHubHole = new THREE.Path();
    fingerHubHole.absarc(0, 0, 0.125, 0, Math.PI * 2, true);
    fingerBridgeShape.holes.push(fingerHubHole);

    const fingerBridgeGeom = trackGeom(
      normalizeBridgeUVs(
        new THREE.ExtrudeGeometry(fingerBridgeShape, {
          depth: 0.038,
          bevelEnabled: true,
          bevelThickness: 0.006,
          bevelSize: 0.006,
          bevelSegments: 2,
          curveSegments: 24,
        }),
        2.6
      )
    );
    fingerBridgeGeom.translate(0, 0, -0.019);

    // 10e. Planar decal overlay for gold "4130" & "ROLEX GENEVA" engravings facing -Z
    const engravePlaneGeom = trackGeom(
      applyBackFacePlanarUVs(new THREE.PlaneGeometry(3.0, 3.0), 1.5)
    );

    // ---- 11. Twin Red Anodized Reverser Wheels ----
    const reverserWheelGeom = trackGeom(
      createGearGeometry(0.245, 0.14, 38, 0.026, 4, { toothDepth: 0.016, boreRadius: 0.048 })
    );

    // ---- 12. Perpetual Rotor Geometries ----
    const rotorShape = createRotorShape(1.46);
    const rotorBodyGeom = trackGeom(
      new THREE.ExtrudeGeometry(rotorShape, {
        depth: 0.032,
        bevelEnabled: true,
        bevelThickness: 0.005,
        bevelSize: 0.006,
        bevelSegments: 2,
        curveSegments: 56,
      })
    );
    rotorBodyGeom.translate(0, 0, -0.016);

    const rotorRimShape = createRotorRimShape(1.17, 1.46);
    const rotorRimGeom = trackGeom(
      new THREE.ExtrudeGeometry(rotorRimShape, {
        depth: 0.022,
        bevelEnabled: true,
        bevelThickness: 0.006,
        bevelSize: 0.008,
        bevelSegments: 2,
        curveSegments: 56,
      })
    );
    rotorRimGeom.translate(0, 0, -0.011);

    // Exact silhouette top face for crisp red "DAYTONA" & gold "ROLEX PERPETUAL CHRONOMETER"
    const rotorTopOverlayGeom = trackGeom(
      applyBackFacePlanarUVs(new THREE.ShapeGeometry(rotorShape, 56), 1.46)
    );

    // Instanced shared micro-geometries
    const instJewelGeom = trackGeom(new THREE.CylinderGeometry(1, 0.92, 0.028, 18));
    instJewelGeom.rotateX(Math.PI * 0.5);

    const instChatonGeom = trackGeom(new THREE.TorusGeometry(1.16, 0.24, 10, 20));

    const instScrewGeom = trackGeom(new THREE.CylinderGeometry(1, 0.94, 0.024, 18));
    instScrewGeom.rotateX(Math.PI * 0.5);

    const instBallGeom = trackGeom(new THREE.SphereGeometry(0.024, 14, 14));

    return {
      geometries,
      textures,
      localMaterials,
      darkSlotMat,
      rhodiumWellMat,
      steelBrushedMat,
      palletRubyMat,
      rotorFaceMat,
      bridgeEngraveMat,
      mainplateGeom,
      barrelDrumGear,
      ratchetWheelGeom,
      crownWindingWheelGeom,
      centerWheelGeom,
      thirdWheelGeom,
      fourthWheelGeom,
      minCounterWheelGeom,
      hourCounterWheelGeom,
      intermediatePinionGeom,
      balanceRimGeom,
      microstellaNutGeom,
      hairspringGeom,
      paraflexSpringGeom,
      escapeWheelGeom,
      palletForkGeom,
      columnRatchetGeom,
      columnPillarGeom,
      clutchLowerWheelGeom,
      clutchUpperWheelGeom,
      heartCamGeom,
      operatingLeverGeom,
      resetHammerGeom,
      balanceBridgeGeom,
      trainBridgeGeom,
      chronoBridgeGeom,
      fingerBridgeGeom,
      engravePlaneGeom,
      reverserWheelGeom,
      rotorBodyGeom,
      rotorRimGeom,
      rotorTopOverlayGeom,
      instJewelGeom,
      instChatonGeom,
      instScrewGeom,
      instBallGeom,
    };
  }, []);

  // Populate InstancedMeshes once on mount
  useEffect(() => {
    const dummy = new THREE.Object3D();

    if (jewelInstRef.current && chatonInstRef.current) {
      MAINPLATE_JEWEL_POSITIONS.forEach(([x, y, r], i) => {
        dummy.position.set(x, y, 0.094);
        dummy.rotation.set(0, 0, 0);
        dummy.scale.set(r, r, 1);
        dummy.updateMatrix();
        jewelInstRef.current!.setMatrixAt(i, dummy.matrix);

        dummy.position.set(x, y, 0.088);
        dummy.scale.set(r, r, r);
        dummy.updateMatrix();
        chatonInstRef.current!.setMatrixAt(i, dummy.matrix);
      });
      jewelInstRef.current.instanceMatrix.needsUpdate = true;
      chatonInstRef.current.instanceMatrix.needsUpdate = true;
    }

    if (mpScrewInstRef.current) {
      MAINPLATE_SCREW_POSITIONS.forEach(([x, y, r], i) => {
        dummy.position.set(x, y, 0.095);
        dummy.rotation.set(0, 0, i * 0.7);
        dummy.scale.set(r, r, 1);
        dummy.updateMatrix();
        mpScrewInstRef.current!.setMatrixAt(i, dummy.matrix);
      });
      mpScrewInstRef.current.instanceMatrix.needsUpdate = true;
    }

    if (rotorBallInstRef.current) {
      const ballCount = 7;
      const raceR = 0.215;
      for (let i = 0; i < ballCount; i++) {
        const a = (i / ballCount) * Math.PI * 2;
        dummy.position.set(Math.cos(a) * raceR, Math.sin(a) * raceR, -0.008);
        dummy.rotation.set(0, 0, 0);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        rotorBallInstRef.current.setMatrixAt(i, dummy.matrix);
      }
      rotorBallInstRef.current.instanceMatrix.needsUpdate = true;
    }
  }, []);

  // Clean GPU disposal of all procedural geometries, textures, and local materials
  useEffect(() => {
    return () => {
      resources.geometries.forEach((g) => g.dispose());
      resources.textures.forEach((t) => t.dispose());
      resources.localMaterials.forEach((m) => m.dispose());
    };
  }, [resources]);

  // ============================================================================
  // LIVE MECHANICAL ANIMATION LOOP (4 Hz OSCILLATION, ESCAPEMENT, CLUTCH, ROTOR)
  // ============================================================================
  useFrame((_, rawDelta) => {
    const dt = Math.min(rawDelta, 0.05);
    const {
      chronoRunning,
      chronoElapsed,
      columnWheelStep,
      pusherBottomPressed,
      deterministicTime,
    } = useWatchStore.getState();

    const motionScale = reducedMotionRef.current ? 0.25 : 1.0;

    let t: number;
    if (deterministicTime !== null) {
      t = deterministicTime;
    } else {
      simClockRef.current += dt;
      t = simClockRef.current;
    }

    const oscTime = t * motionScale;

    // 1. Free-Sprung Balance Wheel: 4 Hz (28,800 vph) -> sin(t * PI * 8) * 1.85 rad
    const balancePhase = Math.sin(oscTime * Math.PI * 8);
    const balanceAngle = balancePhase * 1.85;
    if (balanceWheelRef.current) {
      balanceWheelRef.current.rotation.z = balanceAngle;
    }

    // 2. Blue Parachrom Hairspring: breathes concentrically in exact phase with 4 Hz balance
    if (hairspringRef.current) {
      const breathScale = 1 + balancePhase * 0.062;
      hairspringRef.current.scale.set(breathScale, breathScale, 1);
      hairspringRef.current.rotation.z = balancePhase * 0.14;
    }

    // 3. Swiss Lever Escapement: 8 impulses/sec (15-tooth club wheel steps 2*PI/30 per beat)
    const beatProgress = oscTime * 8;
    const beatIndex = Math.floor(beatProgress);
    const beatFrac = beatProgress - beatIndex;
    // Sharp impulse in first 28% of beat, then deadbeat lock
    const impRaw = Math.min(1, beatFrac / 0.28);
    const impSmooth = impRaw * impRaw * (3 - 2 * impRaw);

    if (escapeWheelRef.current) {
      const stepRad = (Math.PI * 2) / 30;
      escapeWheelRef.current.rotation.z = -(beatIndex + impSmooth) * stepRad;
    }

    if (palletForkRef.current) {
      // Rocks cleanly between +/-0.185 rad banking stops on alternating beats
      const dir = beatIndex % 2 === 0 ? 1 : -1;
      const from = -dir * 0.185;
      const to = dir * 0.185;
      palletForkRef.current.rotation.z = from + (to - from) * impSmooth;
    }

    // 4. Mainspring Barrel & Going Gear Train (meshed continuous ratios)
    const trainT = oscTime;
    if (barrelDrumRef.current) {
      barrelDrumRef.current.rotation.z = trainT * 0.045;
    }
    if (crownWheelRef.current) {
      crownWheelRef.current.rotation.z = -trainT * 0.095;
    }
    if (centerWheelRef.current) {
      centerWheelRef.current.rotation.z = -trainT * 0.08;
    }
    if (thirdWheelRef.current) {
      thirdWheelRef.current.rotation.z = trainT * 0.24;
    }
    if (fourthWheelRef.current) {
      // True 1 rev / 60 sec running seconds wheel
      fourthWheelRef.current.rotation.z = -(trainT * (Math.PI * 2)) / 60;
    }
    if (minuteCounterWheelRef.current) {
      minuteCounterWheelRef.current.rotation.z = -(chronoElapsed * (Math.PI * 2)) / 1800;
    }
    if (hourCounterWheelRef.current) {
      hourCounterWheelRef.current.rotation.z = -(chronoElapsed * (Math.PI * 2)) / 43200;
    }

    // 5. 8-Pillar Column Wheel: smooth 45° (PI/4) index per Start/Stop/Reset step
    const targetColAngle = columnWheelStep * (Math.PI / 4);
    if (deterministicTime !== null) {
      currentColumnAngleRef.current = targetColAngle;
    } else {
      const colAlpha = 1 - Math.exp(-16 * dt);
      currentColumnAngleRef.current +=
        (targetColAngle - currentColumnAngleRef.current) * colAlpha;
    }
    if (columnWheelRef.current) {
      columnWheelRef.current.rotation.z = currentColumnAngleRef.current;
    }

    // 6. Vertical Clutch, Operating Levers & Heart-Cam Reset Hammer
    if (verticalClutchWheelRef.current) {
      // Directly coupled to elapsed chronograph seconds (60 sec / rev)
      verticalClutchWheelRef.current.rotation.z = -(chronoElapsed * (Math.PI * 2)) / 60;
    }

    if (pusherBottomPressed) {
      resetHammerPulseRef.current = 1;
    } else if (deterministicTime !== null) {
      resetHammerPulseRef.current = 0;
    } else {
      resetHammerPulseRef.current = Math.max(0, resetHammerPulseRef.current - dt * 4.5);
    }

    if (resetHammerRef.current) {
      const hammerPivot = resetHammerPulseRef.current * 0.14;
      resetHammerRef.current.rotation.z = -hammerPivot;
      resetHammerRef.current.position.y = -0.02 + resetHammerPulseRef.current * 0.032;
    }

    if (clutchLeverRef.current) {
      const engagedAngle = chronoRunning ? 0.055 : 0;
      const leverAlpha = deterministicTime !== null ? 1 : 1 - Math.exp(-14 * dt);
      clutchLeverRef.current.rotation.z +=
        (engagedAngle - clutchLeverRef.current.rotation.z) * leverAlpha;
    }

    // 7. Bidirectional Perpetual Rotor & Twin Red Reverser Wheels
    // Resting around 0 rad showcases the rotor on the -X side while exposing balance & column wheel
    const rotorAngle =
      deterministicTime !== null
        ? Math.sin(deterministicTime * 0.45) * 0.38
        : Math.sin(oscTime * 0.52) * 0.85 + Math.sin(oscTime * 0.21) * 0.55 + oscTime * 0.08;

    if (perpetualRotorRef.current) {
      perpetualRotorRef.current.rotation.z = rotorAngle;
    }
    if (reverserOneRef.current && reverserTwoRef.current) {
      // Twin red reversers mesh directly with opposite sense driven by rotor pinion
      reverserOneRef.current.rotation.z = -rotorAngle * 2.4;
      reverserTwoRef.current.rotation.z = rotorAngle * 2.4 + 0.16;
    }
  });

  // Precomputed Microstella nut angles (4 inward-facing gold nuts on inner rim)
  const microstellaAngles = useMemo(
    () => [Math.PI * 0.25, Math.PI * 0.75, Math.PI * 1.25, Math.PI * 1.75],
    []
  );

  // Precomputed 8 column wheel pillar angles
  const pillarAngles = useMemo(
    () => Array.from({ length: 8 }, (_, i) => (i * Math.PI) / 4),
    []
  );

  return (
    <group name="movement-assembly">
      {/* =====================================================================
          1. MAINPLATE & 44 SYNTHETIC RUBY JEWELS (z = +0.10 to +0.18, r = 1.51)
      ===================================================================== */}
      <ExplodablePart partId="cal4130-mainplate">
        <group position={[0, 0, 0.14]}>
          {/* Rhodium perlage circular baseplate */}
          <mesh geometry={resources.mainplateGeom} material={materials.rhodiumPerlage} />

          {/* Stepped outer casing rim */}
          <mesh rotation={[Math.PI * 0.5, 0, 0]} material={materials.steelPolished}>
            <cylinderGeometry args={[1.508, 1.508, 0.042, 64, 1, true]} />
          </mesh>

          {/* 4 perimeter casing-clamp mounting tabs */}
          {[0.38, Math.PI - 0.38, Math.PI + 0.38, -0.38].map((a, idx) => (
            <mesh
              key={`tab-${idx}`}
              position={[Math.cos(a) * 1.495, Math.sin(a) * 1.495, -0.005]}
              rotation={[0, 0, a]}
              material={materials.steelPolished}
            >
              <boxGeometry args={[0.042, 0.13, 0.046]} />
            </mesh>
          ))}

          {/* Recessed circular gear wells staggered in Z cleanly proud of mainplate (-0.040) for zero Z-fighting */}
          {(
            [
              [-0.48, 0.42, 0.58], // Barrel recess
              [0.0, 0.0, 0.43], // Center wheel recess
              [0.0, -0.68, 0.36], // 6h Fourth wheel recess
              [0.0, 0.86, 0.46], // 12h Balance wheel recess
              [0.68, -0.58, 0.27], // Column wheel recess
              [0.44, 0.62, 0.24], // Escapement recess
              [0.68, 0.0, 0.33], // 3h Minute counter recess
              [-0.68, 0.0, 0.33], // 9h Hour counter recess
            ] as [number, number, number][]
          ).map(([wx, wy, wr], i) => (
            <group key={`well-${i}`} position={[wx, wy, -0.0415 - i * 0.0011]}>
              <mesh rotation={[Math.PI * 0.5, 0, 0]} material={resources.rhodiumWellMat}>
                <cylinderGeometry args={[wr, wr, 0.0018, 36]} />
              </mesh>
              <mesh position={[0, 0, -0.0012]} material={materials.steelPolished}>
                <torusGeometry args={[wr, 0.004, 8, 36]} />
              </mesh>
            </group>
          ))}

          {/* Dial-foot bore holes on +Z face */}
          {[-1.12, 1.12].map((dx, i) => (
            <mesh
              key={`dialfoot-${i}`}
              position={[dx, i === 0 ? 0.72 : -0.72, 0.035]}
              rotation={[Math.PI * 0.5, 0, 0]}
              material={resources.darkSlotMat}
            >
              <cylinderGeometry args={[0.042, 0.042, 0.012, 16]} />
            </mesh>
          ))}
        </group>

        {/* Instanced Synthetic Ruby Jewels + Gold Chatons + Mainplate Screws */}
        <instancedMesh
          ref={jewelInstRef}
          args={[resources.instJewelGeom, materials.rubyJewel, MAINPLATE_JEWEL_POSITIONS.length]}
        />
        <instancedMesh
          ref={chatonInstRef}
          args={[resources.instChatonGeom, materials.goldBalance, MAINPLATE_JEWEL_POSITIONS.length]}
        />
        <instancedMesh
          ref={mpScrewInstRef}
          args={[resources.instScrewGeom, materials.steelPolished, MAINPLATE_SCREW_POSITIONS.length]}
        />
      </ExplodablePart>

      {/* =====================================================================
          2. 72-HOUR OVERSIZED MAINSPRING BARREL (z = 0.00 to +0.10, x=-0.48, y=+0.42)
      ===================================================================== */}
      <ExplodablePart partId="cal4130-barrel">
        <group position={[-0.48, 0.42, 0.05]}>
          <group ref={barrelDrumRef}>
            {/* Toothed outer brass mainspring barrel drum */}
            <mesh geometry={resources.barrelDrumGear} material={materials.brassGear} />
            {/* Brushed barrel cover lid */}
            <mesh
              position={[0, 0, -0.022]}
              rotation={[Math.PI * 0.5, 0, 0]}
              material={resources.steelBrushedMat}
            >
              <cylinderGeometry args={[0.49, 0.5, 0.026, 48]} />
            </mesh>
            {/* Brushed steel ratchet wheel seated on top (-Z side) */}
            <mesh
              position={[0, 0, -0.044]}
              geometry={resources.ratchetWheelGeom}
              material={materials.steelPolished}
            />
            {/* Barrel arbor steel core & large slotted ratchet screw */}
            <SlottedScrew
              position={[0, 0, -0.056]}
              radius={0.11}
              height={0.022}
              material={materials.steelPolished}
              slotMaterial={resources.darkSlotMat}
              angle={0.75}
            />
          </group>

          {/* Crown winding wheel meshing on upper-left edge of barrel */}
          <mesh
            ref={crownWheelRef}
            position={[-0.54, 0.36, -0.042]}
            geometry={resources.crownWindingWheelGeom}
            material={resources.steelBrushedMat}
          />
          <SlottedScrew
            position={[-0.54, 0.36, -0.054]}
            radius={0.072}
            height={0.018}
            material={materials.steelPolished}
            slotMaterial={resources.darkSlotMat}
            angle={-0.4}
          />

          {/* Curved steel click & click spring engaging ratchet wheel */}
          <mesh
            position={[-0.14, 0.48, -0.044]}
            rotation={[0, 0, 0.42]}
            material={materials.steelPolished}
          >
            <boxGeometry args={[0.24, 0.036, 0.016]} />
          </mesh>
        </group>
      </ExplodablePart>

      {/* =====================================================================
          3. GOING GEAR TRAIN (z = -0.02 to +0.08)
      ===================================================================== */}
      <ExplodablePart partId="cal4130-gear-train">
        {/* Center Wheel at (0, 0) */}
        <group position={[0, 0, 0.045]}>
          <mesh
            ref={centerWheelRef}
            geometry={resources.centerWheelGeom}
            material={materials.brassGear}
          />
          <mesh geometry={resources.intermediatePinionGeom} material={materials.steelPolished} />
        </group>

        {/* Third Wheel meshing between center & fourth wheel */}
        <group position={[0.32, -0.34, 0.02]}>
          <mesh
            ref={thirdWheelRef}
            geometry={resources.thirdWheelGeom}
            material={materials.brassGear}
          />
          <mesh geometry={resources.intermediatePinionGeom} material={materials.steelPolished} />
        </group>

        {/* Fourth Wheel at 6 o'clock (x=0, y=-0.68) driving continuous small seconds */}
        <group position={[0, -0.68, 0.0]}>
          <mesh
            ref={fourthWheelRef}
            geometry={resources.fourthWheelGeom}
            material={materials.brassGear}
          />
          <mesh
            rotation={[Math.PI * 0.5, 0, 0]}
            material={materials.steelPolished}
          >
            <cylinderGeometry args={[0.045, 0.045, 0.14, 16]} />
          </mesh>
        </group>

        {/* 3 o'clock Minute Counter Driving Wheel (x=+0.68, y=0) */}
        <group position={[0.68, 0, 0.03]}>
          <mesh
            ref={minuteCounterWheelRef}
            geometry={resources.minCounterWheelGeom}
            material={materials.brassGear}
          />
          <mesh geometry={resources.intermediatePinionGeom} material={materials.steelPolished} />
        </group>

        {/* 9 o'clock Hour Counter Driving Wheel (x=-0.68, y=0) */}
        <group position={[-0.68, 0, 0.03]}>
          <mesh
            ref={hourCounterWheelRef}
            geometry={resources.hourCounterWheelGeom}
            material={materials.brassGear}
          />
          <mesh geometry={resources.intermediatePinionGeom} material={materials.steelPolished} />
        </group>
      </ExplodablePart>

      {/* =====================================================================
          4. FREE-SPRUNG GOLD BALANCE WHEEL (z = -0.10, x=0, y=+0.86, r=0.44)
      ===================================================================== */}
      <ExplodablePart partId="cal4130-balance-wheel">
        <group position={[0, 0.86, -0.1]} ref={balanceWheelRef}>
          {/* Polished yellow-gold inertial outer rim */}
          <mesh geometry={resources.balanceRimGeom} material={materials.goldBalance} />

          {/* 4-spoke crossed tapered gold arms */}
          <mesh material={materials.goldBalance}>
            <boxGeometry args={[0.78, 0.03, 0.018]} />
          </mesh>
          <mesh material={materials.goldBalance}>
            <boxGeometry args={[0.024, 0.78, 0.016]} />
          </mesh>

          {/* Central gold hub & stepped polished steel balance staff */}
          <mesh rotation={[Math.PI * 0.5, 0, 0]} material={materials.goldBalance}>
            <cylinderGeometry args={[0.068, 0.068, 0.036, 24]} />
          </mesh>
          <mesh rotation={[Math.PI * 0.5, 0, 0]} material={materials.steelPolished}>
            <cylinderGeometry args={[0.024, 0.024, 0.21, 18]} />
          </mesh>
          {/* Tapered balance pivot cones */}
          <mesh
            position={[0, 0, -0.115]}
            rotation={[-Math.PI * 0.5, 0, 0]}
            material={materials.steelPolished}
          >
            <coneGeometry args={[0.022, 0.032, 14]} />
          </mesh>
          {/* Impulse roller & ruby impulse jewel on underside (+Z) */}
          <mesh
            position={[0, 0, 0.048]}
            rotation={[Math.PI * 0.5, 0, 0]}
            material={materials.steelPolished}
          >
            <cylinderGeometry args={[0.075, 0.075, 0.018, 20]} />
          </mesh>
          <mesh position={[0.048, -0.025, 0.056]} material={materials.rubyJewel}>
            <cylinderGeometry args={[0.012, 0.012, 0.028, 12]} />
          </mesh>

          {/* 4 Inward-Facing Gold Microstella Regulating Nuts */}
          {microstellaAngles.map((a, idx) => (
            <group
              key={`microstella-${idx}`}
              position={[Math.cos(a) * 0.352, Math.sin(a) * 0.352, 0]}
              rotation={[0, 0, a]}
            >
              {/* Threaded radial gold stem into inner rim */}
              <mesh
                position={[0.024, 0, 0]}
                rotation={[0, 0, Math.PI * 0.5]}
                material={materials.goldBalance}
              >
                <cylinderGeometry args={[0.012, 0.012, 0.045, 12]} />
              </mesh>
              {/* Star-fluted gold Microstella nut head facing inward */}
              <mesh
                rotation={[0, Math.PI * 0.5, 0]}
                geometry={resources.microstellaNutGeom}
                material={materials.goldBalance}
              />
            </group>
          ))}
        </group>
      </ExplodablePart>

      {/* =====================================================================
          5. BLUE PARACHROM HAIRSPRING (z = -0.13, concentric at x=0, y=+0.86)
      ===================================================================== */}
      <ExplodablePart partId="cal4130-parachrom-hairspring">
        <group position={[0, 0.86, -0.13]}>
          {/* Breathing spiral + Breguet overcoil */}
          <group ref={hairspringRef}>
            <mesh geometry={resources.hairspringGeom} material={materials.parachromBlue} />
            {/* Gold hairspring collet gripping balance staff */}
            <mesh rotation={[Math.PI * 0.5, 0, 0]} material={materials.goldBalance}>
              <cylinderGeometry args={[0.056, 0.056, 0.024, 22]} />
            </mesh>
          </group>

          {/* Fixed steel stud holder clamp anchoring the Breguet overcoil terminal */}
          <group position={[0.21, 0.145, -0.036]} rotation={[0, 0, -0.58]}>
            <mesh material={materials.steelPolished}>
              <boxGeometry args={[0.072, 0.034, 0.036]} />
            </mesh>
            <mesh position={[0.012, 0, -0.02]} material={materials.goldBalance}>
              <cylinderGeometry args={[0.013, 0.013, 0.012, 14]} />
            </mesh>
          </group>
        </group>
      </ExplodablePart>

      {/* =====================================================================
          6. PARAFLEX SHOCK ABSORBER (z = -0.22, concentric on balance bridge)
      ===================================================================== */}
      <ExplodablePart partId="cal4130-paraflex-shock">
        <group position={[0, 0.86, -0.22]}>
          {/* Outer gold chaton housing ring */}
          <mesh rotation={[Math.PI * 0.5, 0, 0]} material={materials.goldBalance}>
            <cylinderGeometry args={[0.128, 0.134, 0.036, 36]} />
          </mesh>
          {/* Stepped recessed inner gold jewel setting */}
          <mesh position={[0, 0, -0.016]} material={materials.goldBalance}>
            <torusGeometry args={[0.088, 0.016, 12, 32]} />
          </mesh>
          {/* Deep glowing synthetic ruby cap jewel (endstone) */}
          <mesh
            position={[0, 0, -0.015]}
            rotation={[Math.PI * 0.5, 0, 0]}
            material={materials.rubyJewel}
          >
            <cylinderGeometry args={[0.068, 0.072, 0.026, 28]} />
          </mesh>
          {/* Subtle convex dome glint on ruby endstone */}
          <mesh position={[0, 0, -0.024]} scale={[1, 1, 0.35]} material={materials.rubyJewel}>
            <sphereGeometry args={[0.064, 24, 16]} />
          </mesh>
          {/* Iconic sculpted geometric Paraflex brass/gold leaf spring clip */}
          <mesh
            position={[0, 0, -0.033]}
            geometry={resources.paraflexSpringGeom}
            material={materials.goldBalance}
          />
        </group>
      </ExplodablePart>

      {/* =====================================================================
          7. SWISS LEVER ESCAPEMENT (z = -0.08, x=+0.44, y=+0.62)
      ===================================================================== */}
      <ExplodablePart partId="cal4130-escapement">
        {/* Skeletonized 15-tooth Club-Tooth Escape Wheel */}
        <group position={[0.44, 0.62, -0.08]} ref={escapeWheelRef}>
          <mesh geometry={resources.escapeWheelGeom} material={materials.steelPolished} />
          {/* Tall fluted escape pinion & tapered pivot arbor */}
          <mesh rotation={[Math.PI * 0.5, 0, 0]} material={materials.steelPolished}>
            <cylinderGeometry args={[0.036, 0.04, 0.12, 14]} />
          </mesh>
          <mesh
            position={[0, 0, -0.068]}
            rotation={[-Math.PI * 0.5, 0, 0]}
            material={materials.steelPolished}
          >
            <coneGeometry args={[0.018, 0.024, 12]} />
          </mesh>
        </group>

        {/* Sculpted Pallet Fork with Twin Pink/Ruby Pallet Stones */}
        <group position={[0.24, 0.72, -0.082]} rotation={[0, 0, 1.05]}>
          <group ref={palletForkRef}>
            <mesh geometry={resources.palletForkGeom} material={materials.steelPolished} />
            {/* Central pallet arbor */}
            <mesh rotation={[Math.PI * 0.5, 0, 0]} material={materials.steelPolished}>
              <cylinderGeometry args={[0.018, 0.018, 0.08, 14]} />
            </mesh>
            {/* Entry & Exit Pink/Ruby Pallet Stones angled into escape wheel teeth */}
            <mesh
              position={[-0.108, -0.056, 0]}
              rotation={[0, 0, 0.34]}
              material={resources.palletRubyMat}
            >
              <boxGeometry args={[0.058, 0.02, 0.026]} />
            </mesh>
            <mesh
              position={[0.108, -0.056, 0]}
              rotation={[0, 0, -0.34]}
              material={resources.palletRubyMat}
            >
              <boxGeometry args={[0.058, 0.02, 0.026]} />
            </mesh>
            {/* Gold guard pin (dart) at fork horn tip */}
            <mesh position={[0, 0.184, 0.008]} material={materials.goldBalance}>
              <boxGeometry args={[0.011, 0.036, 0.01]} />
            </mesh>
          </group>
        </group>
      </ExplodablePart>

      {/* =====================================================================
          8. 8-PILLAR CHRONOGRAPH COLUMN WHEEL (z = -0.16, x=+0.68, y=-0.58)
      ===================================================================== */}
      <ExplodablePart partId="cal4130-column-wheel">
        <group position={[0.68, -0.58, -0.13]} ref={columnWheelRef}>
          {/* 16-tooth hardened steel ratchet base */}
          <mesh geometry={resources.columnRatchetGeom} material={materials.steelPolished} />
          {/* Machined cylindrical shoulder collar */}
          <mesh
            position={[0, 0, -0.022]}
            rotation={[Math.PI * 0.5, 0, 0]}
            material={resources.steelBrushedMat}
          >
            <cylinderGeometry args={[0.168, 0.175, 0.018, 32]} />
          </mesh>
          {/* 8 Precision Vertical Machined Pillars rising toward -Z */}
          {pillarAngles.map((a, idx) => (
            <mesh
              key={`pillar-${idx}`}
              position={[0, 0, -0.018]}
              rotation={[0, 0, a]}
              geometry={resources.columnPillarGeom}
              material={materials.steelPolished}
            />
          ))}
          {/* Center slotted retaining screw */}
          <SlottedScrew
            position={[0, 0, -0.055]}
            radius={0.078}
            height={0.024}
            material={materials.steelPolished}
            slotMaterial={resources.darkSlotMat}
            angle={0.5}
          />
        </group>
      </ExplodablePart>

      {/* =====================================================================
          9. VERTICAL FRICTION CLUTCH, HEART CAMS & LEVERS (z = -0.15, x=0, y=0)
      ===================================================================== */}
      <ExplodablePart partId="cal4130-vertical-clutch">
        <group position={[0, 0, -0.145]}>
          {/* Rotating coaxial vertical clutch stack */}
          <group ref={verticalClutchWheelRef}>
            {/* Lower chronograph driving wheel */}
            <mesh
              position={[0, 0, 0.028]}
              geometry={resources.clutchLowerWheelGeom}
              material={materials.brassGear}
            />
            {/* Twin stacked steel friction clutch discs */}
            <mesh
              position={[0, 0, 0.004]}
              rotation={[Math.PI * 0.5, 0, 0]}
              material={resources.steelBrushedMat}
            >
              <cylinderGeometry args={[0.25, 0.25, 0.022, 36]} />
            </mesh>
            <mesh
              position={[0, 0, -0.016]}
              rotation={[Math.PI * 0.5, 0, 0]}
              material={materials.steelPolished}
            >
              <cylinderGeometry args={[0.235, 0.24, 0.018, 36]} />
            </mesh>
            {/* Upper chronograph seconds wheel */}
            <mesh
              position={[0, 0, -0.036]}
              geometry={resources.clutchUpperWheelGeom}
              material={materials.steelPolished}
            />
            {/* Central Heart Cam for zero-reset */}
            <mesh
              position={[0, 0, -0.054]}
              geometry={resources.heartCamGeom}
              material={materials.steelPolished}
            />
            {/* Coaxial chrono seconds arbor */}
            <mesh rotation={[Math.PI * 0.5, 0, 0]} material={materials.steelPolished}>
              <cylinderGeometry args={[0.042, 0.042, 0.125, 20]} />
            </mesh>
          </group>

          {/* 3h & 9h Subdial Reset Heart Cams */}
          <mesh
            position={[0.68, 0, -0.042]}
            rotation={[0, 0, 0.4]}
            geometry={resources.heartCamGeom}
            material={materials.steelPolished}
          />
          <mesh
            position={[-0.68, 0, -0.042]}
            rotation={[0, 0, -0.4]}
            geometry={resources.heartCamGeom}
            material={materials.steelPolished}
          />

          {/* Curved Chronograph Operating Lever & Vertical Clutch Clamp Fingers */}
          <group ref={clutchLeverRef} position={[0, 0, -0.012]}>
            <mesh geometry={resources.operatingLeverGeom} material={materials.steelPolished} />
            {/* Gold eccentric regulating cam screw on operating lever */}
            <SlottedScrew
              position={[0.26, -0.29, -0.016]}
              radius={0.056}
              height={0.018}
              material={materials.goldBalance}
              slotMaterial={resources.darkSlotMat}
              angle={1.1}
            />
          </group>

          {/* Simultaneous Zero-Reset Hammer Arm */}
          <group ref={resetHammerRef} position={[0, -0.02, -0.052]}>
            <mesh geometry={resources.resetHammerGeom} material={resources.steelBrushedMat} />
            <SlottedScrew
              position={[-0.58, -0.1, -0.014]}
              radius={0.042}
              height={0.016}
              material={materials.steelPolished}
              slotMaterial={resources.darkSlotMat}
              angle={0.25}
            />
          </group>
        </group>
      </ExplodablePart>

      {/* =====================================================================
          10. CALIBRE 4130 BRIDGES (z = -0.25 to -0.17)
      ===================================================================== */}
      <ExplodablePart partId="cal4130-bridges">
        <group position={[0, 0, -0.21]}>
          {/* Full-Span Traversing Balance Bridge at 12 o'clock */}
          <mesh geometry={resources.balanceBridgeGeom} material={materials.rhodiumGeneva} />
          {/* Twin Gold Micro-Height Adjusting Screws anchoring the Balance Bridge */}
          <SlottedScrew
            position={[-0.64, 0.87, -0.032]}
            radius={0.058}
            height={0.02}
            material={materials.goldBalance}
            slotMaterial={resources.darkSlotMat}
            angle={0.35}
          />
          <SlottedScrew
            position={[0.64, 0.87, -0.032]}
            radius={0.058}
            height={0.02}
            material={materials.goldBalance}
            slotMaterial={resources.darkSlotMat}
            angle={-0.35}
          />

          {/* Main Barrel & Gear Train Bridge (-X half, Côtes de Genève rhodium) */}
          <mesh
            position={[0, 0, 0.004]}
            geometry={resources.trainBridgeGeom}
            material={materials.rhodiumGeneva}
          />

          {/* Sculpted Chronograph Bridge (+X half, scalloped around Column Wheel) */}
          <mesh
            position={[0, 0, 0.006]}
            geometry={resources.chronoBridgeGeom}
            material={materials.rhodiumGeneva}
          />

          {/* Stepped Upper Chronograph Finger Bridge over center clutch */}
          <mesh
            position={[0, 0, -0.022]}
            geometry={resources.fingerBridgeGeom}
            material={materials.rhodiumGeneva}
          />

          {/* Crisp Gold-Engraved "4130" & "ROLEX GENEVA · 44 JEWELS" Plate Overlay */}
          <mesh
            position={[0, 0, -0.036]}
            geometry={resources.engravePlaneGeom}
            material={resources.bridgeEngraveMat}
          />

          {/* Exposed Bridge Ruby Jewel Settings with Beveled Gold/Polished Countersinks */}
          {BRIDGE_JEWEL_POSITIONS.map(([jx, jy, jr], idx) => (
            <group key={`b-jewel-${idx}`} position={[jx, jy, -0.032]}>
              <mesh material={materials.steelPolished}>
                <torusGeometry args={[jr * 1.25, jr * 0.24, 10, 22]} />
              </mesh>
              <mesh rotation={[Math.PI * 0.5, 0, 0]} material={materials.rubyJewel}>
                <cylinderGeometry args={[jr, jr * 0.92, 0.02, 20]} />
              </mesh>
            </group>
          ))}

          {/* Polished Slotted Bridge Mounting Screws */}
          {BRIDGE_SCREW_POSITIONS.map(([sx, sy, sr], idx) => (
            <SlottedScrew
              key={`b-screw-${idx}`}
              position={[sx, sy, -0.034]}
              radius={sr}
              height={0.018}
              material={materials.steelPolished}
              slotMaterial={resources.darkSlotMat}
              angle={idx * 0.65}
            />
          ))}
        </group>
      </ExplodablePart>

      {/* =====================================================================
          11. TWIN RED ANODIZED REVERSER WHEELS (z = -0.30, x=-0.36/-0.12)
      ===================================================================== */}
      <ExplodablePart partId="cal4130-reverser-wheels">
        {/* Reverser Wheel 1 */}
        <group position={[-0.36, -0.22, -0.3]}>
          <mesh
            ref={reverserOneRef}
            geometry={resources.reverserWheelGeom}
            material={materials.reverserRed}
          />
          <mesh rotation={[Math.PI * 0.5, 0, 0]} material={materials.steelPolished}>
            <cylinderGeometry args={[0.056, 0.056, 0.036, 18]} />
          </mesh>
          <mesh position={[0, 0, -0.019]} rotation={[Math.PI * 0.5, 0, 0]} material={materials.rubyJewel}>
            <cylinderGeometry args={[0.03, 0.03, 0.01, 16]} />
          </mesh>
        </group>

        {/* Reverser Wheel 2 (meshed directly with Reverser Wheel 1) */}
        <group position={[-0.12, -0.44, -0.3]}>
          <mesh
            ref={reverserTwoRef}
            geometry={resources.reverserWheelGeom}
            material={materials.reverserRed}
          />
          <mesh rotation={[Math.PI * 0.5, 0, 0]} material={materials.steelPolished}>
            <cylinderGeometry args={[0.056, 0.056, 0.036, 18]} />
          </mesh>
          <mesh position={[0, 0, -0.019]} rotation={[Math.PI * 0.5, 0, 0]} material={materials.rubyJewel}>
            <cylinderGeometry args={[0.03, 0.03, 0.01, 16]} />
          </mesh>
        </group>
      </ExplodablePart>

      {/* =====================================================================
          12. BIDIRECTIONAL PERPETUAL ROTOR (z = -0.38 to -0.32, r = 1.46)
      ===================================================================== */}
      <ExplodablePart partId="cal4130-perpetual-rotor">
        <group position={[0, 0, -0.355]} ref={perpetualRotorRef}>
          {/* Sculpted openworked semi-circular rotor body */}
          <mesh geometry={resources.rotorBodyGeom} material={resources.steelBrushedMat} />

          {/* Heavy chamfered outer oscillating mass rim (thickened toward +Z so -Z engraving stays unobstructed) */}
          <mesh
            position={[0, 0, 0.012]}
            geometry={resources.rotorRimGeom}
            material={materials.whiteGoldBrushed}
          />

          {/* Brushed top surface with signature RED "DAYTONA" & GOLD "PERPETUAL CHRONOMETER" */}
          <mesh
            position={[0, 0, -0.0225]}
            geometry={resources.rotorTopOverlayGeom}
            material={resources.rotorFaceMat}
          />

          {/* Central 7-Ball Bearing Hub Assembly */}
          {/* Outer bearing race ring */}
          <mesh position={[0, 0, -0.008]} material={materials.steelPolished}>
            <torusGeometry args={[0.275, 0.028, 14, 40]} />
          </mesh>
          {/* Inner bearing race ring */}
          <mesh position={[0, 0, -0.008]} material={materials.steelPolished}>
            <torusGeometry args={[0.16, 0.022, 12, 32]} />
          </mesh>
          {/* Dark recessed bearing race trough */}
          <mesh
            position={[0, 0, 0.006]}
            rotation={[Math.PI * 0.5, 0, 0]}
            material={resources.darkSlotMat}
          >
            <cylinderGeometry args={[0.268, 0.268, 0.012, 32]} />
          </mesh>
          {/* 7 Micro Steel Ball Bearings in the race */}
          <instancedMesh
            ref={rotorBallInstRef}
            args={[resources.instBallGeom, materials.steelPolished, 7]}
          />
          {/* Brushed central retaining hub cap with 4 signature dimple slots */}
          <mesh
            position={[0, 0, -0.016]}
            rotation={[Math.PI * 0.5, 0, 0]}
            material={materials.steelPolished}
          >
            <cylinderGeometry args={[0.148, 0.152, 0.028, 32]} />
          </mesh>
          {[0.4, Math.PI * 0.5 + 0.4, Math.PI + 0.4, Math.PI * 1.5 + 0.4].map((a, idx) => (
            <mesh
              key={`hub-dimple-${idx}`}
              position={[Math.cos(a) * 0.072, Math.sin(a) * 0.072, -0.031]}
              rotation={[Math.PI * 0.5, 0, 0]}
              material={resources.darkSlotMat}
            >
              <cylinderGeometry args={[0.022, 0.022, 0.006, 14]} />
            </mesh>
          ))}
        </group>
      </ExplodablePart>
    </group>
  );
};

export default MovementAssembly;
