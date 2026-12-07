import React, { useEffect, useMemo, useRef } from 'react';
import { ThreeEvent, useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { ExplodablePart } from '../ExplodablePart';
import { getWatchMaterials } from '../materials';
import { useWatchStore } from '../../store/watchStore';

// ============================================================================
// PROCEDURAL TEXTURE GENERATORS (Ref. 116509 Authentic Details)
// ============================================================================

interface BezelTextureSet {
  colorMap: THREE.CanvasTexture;
  bumpMap: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
  metalnessMap: THREE.CanvasTexture;
}

/**
 * Generates high-resolution 2048x2048 PBR texture maps for the Ref. 116509
 * solid 18k White Gold polished tachymeter bezel with recessed black lacquered
 * numerals, triangular index markers, and "UNITS PER HOUR" typography.
 *
 * Planar UV convention: canvas center = (0,0), top = 12 o'clock (+Y), right = 3 o'clock (+X).
 * Radius mapping: R_MAP = 2.00 units -> 1024 px (512 px / unit).
 */
function createTachymeterBezelTextures(): BezelTextureSet | null {
  if (typeof document === 'undefined') return null;

  const size = 2048;
  const cx = size / 2;
  const cy = size / 2;
  const pxPerUnit = size / 4.0; // R_MAP = 2.00 units

  const makeCanvas = () => {
    const c = document.createElement('canvas');
    c.width = size;
    c.height = size;
    return c;
  };

  const colorCanvas = makeCanvas();
  const bumpCanvas = makeCanvas();
  const roughCanvas = makeCanvas();
  const metalCanvas = makeCanvas();

  const cCtx = colorCanvas.getContext('2d');
  const bCtx = bumpCanvas.getContext('2d');
  const rCtx = roughCanvas.getContext('2d');
  const mCtx = metalCanvas.getContext('2d');

  if (!cCtx || !bCtx || !rCtx || !mCtx) return null;

  // Base polished 18k white gold surface
  cCtx.fillStyle = '#f2efe8';
  cCtx.fillRect(0, 0, size, size);

  bCtx.fillStyle = '#d4d4d4'; // Raised polished metal surface
  bCtx.fillRect(0, 0, size, size);

  rCtx.fillStyle = '#282828'; // ~0.16 roughness for broad luminous white-gold sheen
  rCtx.fillRect(0, 0, size, size);

  mCtx.fillStyle = '#f2f2f2'; // High metallic (~0.95) on 18k white gold face
  mCtx.fillRect(0, 0, size, size);

  // Subtle concentric lathe-polishing sheen on the white gold bezel
  const sheenGrad = cCtx.createRadialGradient(
    cx,
    cy,
    1.54 * pxPerUnit,
    cx,
    cy,
    1.98 * pxPerUnit
  );
  sheenGrad.addColorStop(0, 'rgba(255, 255, 255, 0.08)');
  sheenGrad.addColorStop(0.5, 'rgba(240, 236, 228, 0.0)');
  sheenGrad.addColorStop(1, 'rgba(215, 210, 200, 0.09)');
  cCtx.fillStyle = sheenGrad;
  cCtx.fillRect(0, 0, size, size);

  // Helper to paint recessed black lacquered engraving across all 4 PBR maps simultaneously
  const drawEngraved = (drawFn: (ctx: CanvasRenderingContext2D) => void) => {
    // 1. Deep jet-black lacquered fill on color map
    cCtx.save();
    cCtx.fillStyle = '#060709';
    cCtx.strokeStyle = '#060709';
    drawFn(cCtx);
    cCtx.restore();

    // 2. Subtle recessed depth on bump map (moderate contrast prevents specular edge halos)
    bCtx.save();
    bCtx.fillStyle = '#686868';
    bCtx.strokeStyle = '#686868';
    drawFn(bCtx);
    bCtx.restore();

    // 3. Matte lacquer roughness (~0.80) so engraved ink stays crisp black without glare
    rCtx.save();
    rCtx.fillStyle = '#cccccc';
    rCtx.strokeStyle = '#cccccc';
    drawFn(rCtx);
    rCtx.restore();

    // 4. Pure dielectric non-metallic lacquer ink so numerals stay deep black at all angles
    mCtx.save();
    mCtx.fillStyle = '#000000';
    mCtx.strokeStyle = '#000000';
    drawFn(mCtx);
    mCtx.restore();
  };

  // Authentic Daytona tachymeter law: angle_deg = 21600 / value (clockwise from 12 o'clock)
  const degToRad = (deg: number) => (deg * Math.PI) / 180;

  // Draw a crisp solid equilateral/isosceles triangle marker at angleDeg (clockwise from 12h)
  const drawTriangleMarker = (
    ctx: CanvasRenderingContext2D,
    angleDeg: number,
    rBase: number,
    rTip: number,
    halfWidth: number
  ) => {
    const a = degToRad(angleDeg);
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(a);
    // In rotated coords, -Y is radially outward along angleDeg
    ctx.beginPath();
    ctx.moveTo(0, -rTip);
    ctx.lineTo(-halfWidth, -rBase);
    ctx.lineTo(halfWidth, -rBase);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  };

  // Draw a crisp radial tick line at angleDeg
  const drawRadialTick = (
    ctx: CanvasRenderingContext2D,
    angleDeg: number,
    rInner: number,
    rOuter: number,
    lineWidth: number
  ) => {
    const a = degToRad(angleDeg);
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(a);
    ctx.lineWidth = lineWidth;
    ctx.lineCap = 'butt';
    ctx.beginPath();
    ctx.moveTo(0, -rInner);
    ctx.lineTo(0, -rOuter);
    ctx.stroke();
    ctx.restore();
  };

  // Draw a crisp engraved circular dot at angleDeg
  const drawMarkerDot = (
    ctx: CanvasRenderingContext2D,
    angleDeg: number,
    rCenter: number,
    radius: number
  ) => {
    const a = degToRad(angleDeg);
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(a);
    ctx.beginPath();
    ctx.arc(0, -rCenter, radius, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  };

  // Draw curved tangential text along an arc (baseline facing inward toward dial center)
  const drawArcText = (
    ctx: CanvasRenderingContext2D,
    text: string,
    centerAngleDeg: number,
    radius: number,
    fontSpec: string,
    letterSpacingRad: number,
    scaleX = 0.92
  ) => {
    ctx.save();
    ctx.font = fontSpec;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';

    const chars = Array.from(text);
    const widths = chars.map((ch) => ctx.measureText(ch).width * scaleX);
    const totalArcWidth =
      widths.reduce((acc, w) => acc + w, 0) +
      Math.max(0, chars.length - 1) * (letterSpacingRad * radius);
    const totalAngle = totalArcWidth / radius;
    let currentAngle = degToRad(centerAngleDeg) - totalAngle / 2;

    for (let i = 0; i < chars.length; i++) {
      const charAngle = widths[i] / radius;
      const midAngle = currentAngle + charAngle / 2;
      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(midAngle);
      ctx.translate(0, -radius);
      ctx.scale(scaleX, 1);
      ctx.fillText(chars[i], 0, 0);
      ctx.restore();
      currentAngle += charAngle + letterSpacingRad;
    }
    ctx.restore();
  };

  // Band radial coordinates in px (inner bezel edge = 1.54 * 512 = 788.5, outer = 1.97 * 512 = 1008.6)
  const rTickInner = 1.585 * pxPerUnit; // ~812 px
  const rTickOuterLong = 1.675 * pxPerUnit; // ~858 px
  const rTickOuterShort = 1.652 * pxPerUnit; // ~846 px
  const rTriBase = 1.592 * pxPerUnit; // ~815 px
  const rTriTip = 1.682 * pxPerUnit; // ~861 px
  const rNumeral = 1.815 * pxPerUnit; // ~929 px

  // Authentic Ref. 116509 tachymeter scale values
  const primaryNumerals: Array<{ value: number; marker: 'triangle' | 'tick' }> = [
    { value: 60, marker: 'triangle' },
    { value: 400, marker: 'triangle' },
    { value: 300, marker: 'triangle' },
    { value: 240, marker: 'triangle' },
    { value: 200, marker: 'tick' },
    { value: 180, marker: 'triangle' },
    { value: 160, marker: 'tick' },
    { value: 140, marker: 'tick' },
    { value: 130, marker: 'tick' },
    { value: 120, marker: 'triangle' },
    { value: 110, marker: 'tick' },
    { value: 100, marker: 'tick' },
    { value: 90, marker: 'tick' },
    { value: 85, marker: 'tick' },
    { value: 80, marker: 'tick' },
    { value: 75, marker: 'tick' },
    { value: 70, marker: 'tick' },
    { value: 65, marker: 'tick' },
  ];

  // Intermediate graduation ticks between numerals (authentic Daytona fine scale)
  const intermediateValues = [
    350, 270, 220, 190, 170, 150, 135, 125, 115, 105, 95, 88, 82, 78, 72, 68, 62,
  ];

  // Decorative bold dots flanking the major triangles (authentic Ref. 116509 detail)
  const dotValues = [150, 170, 190, 220];

  drawEngraved((ctx) => {
    // 1. "UNITS PER / HOUR" at ~1 o'clock (centered around 26 deg clockwise from 12h)
    drawArcText(
      ctx,
      'UNITS PER',
      25.5,
      1.855 * pxPerUnit,
      '800 42px "Inter", "Helvetica Neue", Arial, sans-serif',
      0.0045,
      0.88
    );
    drawArcText(
      ctx,
      'HOUR',
      25.5,
      1.735 * pxPerUnit,
      '800 42px "Inter", "Helvetica Neue", Arial, sans-serif',
      0.0055,
      0.9
    );

    // 2. Primary tachymeter numerals and index markers
    for (const item of primaryNumerals) {
      const angleDeg = item.value === 60 ? 0 : 21600 / item.value;

      if (item.marker === 'triangle') {
        drawTriangleMarker(ctx, angleDeg, rTriBase, rTriTip, 18);
      } else {
        drawRadialTick(ctx, angleDeg, rTickInner, rTickOuterLong, 10);
      }

      // Draw numeral tangentially along the circle
      const label = String(item.value);
      const fontSize = label.length === 3 ? 64 : 66;
      const spacing = label.length === 3 ? 0.0032 : 0.0045;
      drawArcText(
        ctx,
        label,
        angleDeg,
        rNumeral,
        `800 ${fontSize}px "Inter", "Helvetica Neue", Arial, sans-serif`,
        spacing,
        0.86
      );
    }

    // 3. Intermediate scale ticks & dots
    for (const val of intermediateValues) {
      const angleDeg = 21600 / val;
      if (dotValues.includes(val)) {
        drawMarkerDot(ctx, angleDeg, 1.638 * pxPerUnit, 8.5);
      } else {
        drawRadialTick(ctx, angleDeg, rTickInner + 6, rTickOuterShort, 6.5);
      }
    }
  });

  const configureTex = (canvas: HTMLCanvasElement, isColor: boolean) => {
    const tex = new THREE.CanvasTexture(canvas);
    tex.anisotropy = 16;
    tex.wrapS = THREE.ClampToEdgeWrapping;
    tex.wrapT = THREE.ClampToEdgeWrapping;
    if (isColor) {
      tex.colorSpace = THREE.SRGBColorSpace;
    }
    tex.needsUpdate = true;
    return tex;
  };

  return {
    colorMap: configureTex(colorCanvas, true),
    bumpMap: configureTex(bumpCanvas, false),
    roughnessMap: configureTex(roughCanvas, false),
    metalnessMap: configureTex(metalCanvas, false),
  };
}

/**
 * Generates the inner rehaut laser-engraving CanvasTexture ("ROLEX ROLEX ..."),
 * with a Rolex Coronet centered at 12 o'clock and serial number at 6 o'clock.
 */
function createRehautEngravingTextures(): {
  colorMap: THREE.CanvasTexture;
  bumpMap: THREE.CanvasTexture;
} | null {
  if (typeof document === 'undefined') return null;

  const width = 2048;
  const height = 128;

  const colorCanvas = document.createElement('canvas');
  colorCanvas.width = width;
  colorCanvas.height = height;

  const bumpCanvas = document.createElement('canvas');
  bumpCanvas.width = width;
  bumpCanvas.height = height;

  const cCtx = colorCanvas.getContext('2d');
  const bCtx = bumpCanvas.getContext('2d');
  if (!cCtx || !bCtx) return null;

  // Mirror white gold background
  cCtx.fillStyle = '#eae6de';
  cCtx.fillRect(0, 0, width, height);

  bCtx.fillStyle = '#cccccc';
  bCtx.fillRect(0, 0, width, height);

  const drawRehautText = (ctx: CanvasRenderingContext2D, color: string) => {
    ctx.fillStyle = color;
    ctx.strokeStyle = color;
    ctx.font = '600 40px "Cormorant Garamond", Georgia, serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';

    // 12 positions around the inner ring
    // Slot 0 = 12h (Coronet), Slot 6 = 6h (Serial), others = ROLEX
    const slots = 12;
    for (let i = 0; i < slots; i++) {
      const x = ((i + 0.5) / slots) * width;
      const y = height * 0.52;

      if (i === 0) {
        // Stylized micro-coronet at 12h
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.ellipse(x, y + 14, 16, 6, 0, 0, Math.PI * 2);
        ctx.stroke();
        const tips = [-20, -10, 0, 10, 20];
        const heights = [-10, -18, -22, -18, -10];
        tips.forEach((dx, idx) => {
          ctx.beginPath();
          ctx.moveTo(x + dx * 0.55, y + 10);
          ctx.lineTo(x + dx, y + heights[idx]);
          ctx.stroke();
          ctx.beginPath();
          ctx.arc(x + dx, y + heights[idx] - 3, 2.5, 0, Math.PI * 2);
          ctx.fill();
        });
      } else if (i === 6) {
        ctx.font = '600 28px "JetBrains Mono", monospace';
        ctx.fillText('98X4130R', x, y);
        ctx.font = '600 40px "Cormorant Garamond", Georgia, serif';
      } else {
        ctx.fillText('R O L E X', x, y);
      }
    }
  };

  drawRehautText(cCtx, '#9a968e');
  drawRehautText(bCtx, '#3a3a3a');

  const colorMap = new THREE.CanvasTexture(colorCanvas);
  colorMap.wrapS = THREE.RepeatWrapping;
  colorMap.wrapT = THREE.ClampToEdgeWrapping;
  colorMap.colorSpace = THREE.SRGBColorSpace;
  colorMap.anisotropy = 8;
  colorMap.needsUpdate = true;

  const bumpMap = new THREE.CanvasTexture(bumpCanvas);
  bumpMap.wrapS = THREE.RepeatWrapping;
  bumpMap.wrapT = THREE.ClampToEdgeWrapping;
  bumpMap.anisotropy = 8;
  bumpMap.needsUpdate = true;

  return { colorMap, bumpMap };
}

/**
 * Generates crisp underside lug hallmark stamp texture ("Au750" or Swiss St. Bernard / Rolex hallmark).
 */
function createLugHallmarkTexture(label: 'Au750' | '750'): THREE.CanvasTexture | null {
  if (typeof document === 'undefined') return null;
  const w = 256;
  const h = 128;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  ctx.clearRect(0, 0, w, h);
  ctx.fillStyle = 'rgba(42, 40, 38, 0.85)';
  ctx.strokeStyle = 'rgba(42, 40, 38, 0.85)';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  if (label === 'Au750') {
    ctx.font = '700 54px "Inter", Arial, sans-serif';
    ctx.fillText('Au750', w / 2, h / 2);
  } else {
    // Stylized Swiss balance-scales hallmark cartouche
    ctx.lineWidth = 4;
    ctx.strokeRect(48, 28, 160, 72);
    ctx.font = '700 42px "Inter", Arial, sans-serif';
    ctx.fillText('750', w / 2, h / 2 + 2);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Generates inner caseback circular turning & Rolex Geneva hallmark engraving
 * (visible when exploded along -Z and viewed from the front/side).
 */
function createInnerCasebackTexture(): THREE.CanvasTexture | null {
  if (typeof document === 'undefined') return null;
  const size = 1024;
  const cx = size / 2;
  const cy = size / 2;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  ctx.fillStyle = '#ddd9d0';
  ctx.fillRect(0, 0, size, size);

  // Fine concentric CNC turning lines
  for (let r = 20; r < size * 0.49; r += 3.5) {
    ctx.strokeStyle = r % 7 < 3.5 ? 'rgba(255,255,255,0.2)' : 'rgba(90,88,82,0.14)';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.stroke();
  }

  // Engraved inner text
  ctx.fillStyle = '#5c5952';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = '700 32px "Cormorant Garamond", Georgia, serif';
  ctx.fillText('MONTRES ROLEX S.A.', cx, cy - 115);
  ctx.font = '600 24px "Inter", Arial, sans-serif';
  ctx.fillText('GENEVA SWITZERLAND', cx, cy - 72);
  ctx.font = '700 36px "Inter", Arial, sans-serif';
  ctx.fillText('18K   Au750', cx, cy + 52);
  ctx.font = '600 26px "JetBrains Mono", monospace';
  ctx.fillText('2109', cx, cy + 112);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  tex.needsUpdate = true;
  return tex;
}

// ============================================================================
// PROCEDURAL GEOMETRY BUILDERS
// ============================================================================

/**
 * Builds the Monobloc Oyster Middle Case LatheGeometry (revolved around Y;
 * rotate +PI/2 around X so Lathe Y aligns with world +Z).
 * Outer dia = 40.0 mm (r = 2.00), inner movement chamber r = 1.56, z in [-0.46, +0.45].
 */
function createMiddleCaseLatheGeometry(): THREE.LatheGeometry {
  const pts: THREE.Vector2[] = [
    // Bottom inner lip & caseback gasket seat (z = -0.44..-0.46)
    new THREE.Vector2(1.56, -0.42),
    new THREE.Vector2(1.63, -0.42),
    new THREE.Vector2(1.63, -0.455),
    new THREE.Vector2(1.76, -0.455),
    // Smooth Oyster cushion lower flank curving out to radius 2.00
    new THREE.Vector2(1.84, -0.435),
    new THREE.Vector2(1.91, -0.39),
    new THREE.Vector2(1.965, -0.31),
    new THREE.Vector2(1.995, -0.20),
    new THREE.Vector2(2.00, -0.05),
    new THREE.Vector2(2.00, 0.08),
    new THREE.Vector2(1.988, 0.21),
    new THREE.Vector2(1.965, 0.30),
    new THREE.Vector2(1.935, 0.355),
    // Top stepped bezel seat & crystal gasket retaining flange
    new THREE.Vector2(1.90, 0.365),
    new THREE.Vector2(1.605, 0.365),
    new THREE.Vector2(1.595, 0.455),
    new THREE.Vector2(1.545, 0.455),
    // Inner rehaut & movement chamber wall (r = 1.545 -> 1.56)
    new THREE.Vector2(1.545, 0.24),
    new THREE.Vector2(1.56, 0.22),
    new THREE.Vector2(1.56, -0.42),
  ];

  const geom = new THREE.LatheGeometry(pts, 128);
  geom.computeVertexNormals();
  return geom;
}

/**
 * Builds a single sculpted curved Ref. 116509 Oyster Lug as a clean multi-group
 * BufferGeometry:
 *   Group 0 -> Satin-brushed top face (linear UVs running along Y)
 *   Group 1 -> Mirror-polished outer flank, chamfers, flat inner wall (x = ±1.00), underside & tip
 *
 * Strictly honors the 20.0 mm lug inner spacing (x in [-1.00, +1.00]),
 * lug-to-lug 47.6 mm (y in [-2.38, +2.38]), and downward wrist curvature (tip center z ≈ -0.14).
 */
function createSculptedLugGeometry(mirrorX: boolean, mirrorY: boolean): THREE.BufferGeometry {
  const sx = mirrorX ? -1 : 1;
  const sy = mirrorY ? -1 : 1;
  const flipWinding = mirrorX !== mirrorY;

  const steps = 16;
  const yStart = 1.32;
  const yEnd = 2.38;

  // Cross-section stations along Y: 8 perimeter vertices per station
  // Ordered CCW looking from +Y (tip) toward -Y (case):
  // 0: top-inner, 1: top-outer, 2: upper-outer-chamfer, 3: lower-outer-flank,
  // 4: bottom-outer, 5: bottom-inner, 6: lower-inner-wall, 7: upper-inner-chamfer
  type Station = Array<[number, number, number]>;
  const stations: Station[] = [];

  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const y = yStart + (yEnd - yStart) * t;

    // Inner lug wall is strictly flat at x = 1.00 for y >= 1.70 (exact 20mm SEL fit);
    // inside the caseband (y < 1.70) it blends slightly inward to prevent any micro-seam
    const xInner = y < 1.66 ? 0.96 + ((y - yStart) / (1.66 - yStart)) * 0.04 : 1.00;

    // Outer flank sweeps tangentially from the round caseband (r ≈ 1.98) to a sleek Daytona tip
    const tSmooth = t * t * (3 - 2 * t);
    const xOuter = 1.50 - 0.255 * Math.pow(t, 0.88) - 0.015 * tSmooth;

    // Graceful downward ergonomic lug curve along Z (never clipping bezel at y < 1.98)
    const zTop = 0.325 - 0.105 * t - 0.24 * t * t;
    const zBot = -0.425 + 0.065 * t + 0.105 * t * t;

    // Crisp Rolex bevel chamfer dimensions (slightly narrower toward lug tip)
    const cTopOut = 0.042 * (1 - 0.25 * t);
    const cTopIn = 0.022 * (1 - 0.2 * t);
    const cBot = 0.032 * (1 - 0.2 * t);
    const crownBump = 0.012 * (1 - 0.4 * t); // Subtle convexity on outer polished flank

    const pts: Station = [
      [sx * (xInner + cTopIn), sy * y, zTop], // 0: top-inner
      [sx * (xOuter - cTopOut), sy * y, zTop - 0.008], // 1: top-outer
      [sx * (xOuter + crownBump * 0.35), sy * y, zTop - cTopOut * 1.15], // 2: outer bevel bottom
      [sx * (xOuter + crownBump), sy * y, (zTop + zBot) * 0.5], // 3: mid outer flank
      [sx * (xOuter - cBot * 0.7), sy * y, zBot + cBot * 0.9], // 4: lower outer bevel
      [sx * (xOuter - cBot * 1.8), sy * y, zBot], // 5: bottom outer
      [sx * (xInner + cBot * 0.8), sy * y, zBot], // 6: bottom inner
      [sx * xInner, sy * y, zBot + cBot], // 7: lower inner
      [sx * xInner, sy * y, zTop - cTopIn], // 8: upper inner
    ];
    stations.push(pts);
  }

  const positions: number[] = [];
  const uvs: number[] = [];
  const topIndices: number[] = [];
  const polishedIndices: number[] = [];

  // Helper to push a quad with hard crease separation between top brushed face & polished sides
  const pushQuad = (
    p0: [number, number, number],
    p1: [number, number, number],
    p2: [number, number, number],
    p3: [number, number, number],
    targetIndices: number[],
    uvMode: 'top' | 'side'
  ) => {
    const base = positions.length / 3;
    const verts = [p0, p1, p2, p3];
    for (const v of verts) {
      positions.push(v[0], v[1], v[2]);
      if (uvMode === 'top') {
        // Linear brush aligned along Y (length of lug)
        uvs.push(v[0] * 0.55, v[1] * 0.65);
      } else {
        uvs.push(v[1] * 0.5, v[2] * 0.5);
      }
    }
    if (!flipWinding) {
      targetIndices.push(base, base + 1, base + 2, base, base + 2, base + 3);
    } else {
      targetIndices.push(base, base + 2, base + 1, base, base + 3, base + 2);
    }
  };

  // Perimeter segments:
  // Segment 0->1 is the brushed top face (Group 0)
  // Segments 1->2..8->0 are mirror-polished chamfers, flanks, underside, and inner wall (Group 1)
  const ringCount = stations[0].length;
  for (let i = 0; i < steps; i++) {
    const sA = stations[i];
    const sB = stations[i + 1];

    // Brushed top face (0 -> 1)
    pushQuad(sA[0], sA[1], sB[1], sB[0], topIndices, 'top');

    // Polished flanks, chamfers, underside & inner wall
    for (let k = 1; k < ringCount; k++) {
      const kNext = (k + 1) % ringCount;
      pushQuad(sA[k], sA[kNext], sB[kNext], sB[k], polishedIndices, 'side');
    }
  }

  // Polished lug tip end-cap (station[steps]) with slight beveled taper
  const tipRing = stations[steps];
  const tipCenter: [number, number, number] = [0, 0, 0];
  for (const v of tipRing) {
    tipCenter[0] += v[0];
    tipCenter[1] += v[1];
    tipCenter[2] += v[2];
  }
  tipCenter[0] /= ringCount;
  tipCenter[1] = sy * (yEnd + 0.014); // Subtle polished dome/chamfer on tip face
  tipCenter[2] /= ringCount;

  for (let k = 0; k < ringCount; k++) {
    const kNext = (k + 1) % ringCount;
    const base = positions.length / 3;
    const vA = tipRing[k];
    const vB = tipRing[kNext];
    positions.push(
      tipCenter[0],
      tipCenter[1],
      tipCenter[2],
      vA[0],
      vA[1],
      vA[2],
      vB[0],
      vB[1],
      vB[2]
    );
    uvs.push(0.5, 0.5, 0, 0, 1, 0);
    if (!flipWinding) {
      polishedIndices.push(base, base + 1, base + 2);
    } else {
      polishedIndices.push(base, base + 2, base + 1);
    }
  }

  // Close inner root cap inside caseband (station[0])
  const rootRing = stations[0];
  const rootCenter: [number, number, number] = [0, 0, 0];
  for (const v of rootRing) {
    rootCenter[0] += v[0];
    rootCenter[1] += v[1];
    rootCenter[2] += v[2];
  }
  rootCenter[0] /= ringCount;
  rootCenter[1] /= ringCount;
  rootCenter[2] /= ringCount;
  for (let k = 0; k < ringCount; k++) {
    const kNext = (k + 1) % ringCount;
    const base = positions.length / 3;
    const vA = rootRing[k];
    const vB = rootRing[kNext];
    positions.push(
      rootCenter[0],
      rootCenter[1],
      rootCenter[2],
      vB[0],
      vB[1],
      vB[2],
      vA[0],
      vA[1],
      vA[2]
    );
    uvs.push(0.5, 0.5, 1, 0, 0, 0);
    if (!flipWinding) {
      polishedIndices.push(base, base + 1, base + 2);
    } else {
      polishedIndices.push(base, base + 2, base + 1);
    }
  }

  const allIndices = [...topIndices, ...polishedIndices];
  const geom = new THREE.BufferGeometry();
  geom.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geom.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geom.setIndex(allIndices);
  geom.addGroup(0, topIndices.length, 0); // Group 0: brushed top
  geom.addGroup(topIndices.length, polishedIndices.length, 1); // Group 1: polished sides/chamfers
  geom.computeVertexNormals();
  return geom;
}

/**
 * Builds one sculpted integrated Daytona Crown Guard shoulder (top: signY = +1, bottom: signY = -1).
 */
function createCrownGuardGeometry(signY: 1 | -1): THREE.ExtrudeGeometry {
  const shape = new THREE.Shape();

  if (signY === 1) {
    // Upper crown guard cradling 3 o'clock (+X) from y = +0.365 to y = +0.86
    shape.moveTo(1.76, 0.85);
    shape.bezierCurveTo(1.94, 0.78, 2.08, 0.66, 2.18, 0.52);
    shape.quadraticCurveTo(2.24, 0.43, 2.19, 0.375);
    shape.quadraticCurveTo(2.11, 0.355, 1.97, 0.37);
    shape.lineTo(1.72, 0.42);
    shape.closePath();
  } else {
    // Exact mirror for lower crown guard (CCW winding)
    shape.moveTo(1.72, -0.42);
    shape.lineTo(1.97, -0.37);
    shape.quadraticCurveTo(2.11, -0.355, 2.19, -0.375);
    shape.quadraticCurveTo(2.24, -0.43, 2.18, -0.52);
    shape.bezierCurveTo(2.08, -0.66, 1.94, -0.78, 1.76, -0.85);
    shape.closePath();
  }

  const geom = new THREE.ExtrudeGeometry(shape, {
    depth: 0.32,
    bevelEnabled: true,
    bevelThickness: 0.085,
    bevelSize: 0.055,
    bevelSegments: 8,
    curveSegments: 24,
  });
  // Center guard along Z around z = -0.02 (spanning approx -0.265 to +0.225)
  geom.translate(0, 0, -0.18);
  geom.computeVertexNormals();
  return geom;
}

/**
 * Builds the inner engraved Rehaut ring (inward-facing cylinder, r = 1.538, z = +0.24..+0.445).
 * UVs map cleanly so u = 0.0..1.0 wraps clockwise starting at 12 o'clock (+Y).
 */
function createRehautGeometry(): THREE.BufferGeometry {
  const segs = 96;
  const r = 1.538;
  const zBot = 0.24;
  const zTop = 0.445;

  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  for (let i = 0; i <= segs; i++) {
    const u = i / segs;
    // Start at 12 o'clock (+Y) and go clockwise around the watch face
    const angle = u * Math.PI * 2;
    const x = Math.sin(angle) * r;
    const y = Math.cos(angle) * r;

    positions.push(x, y, zBot);
    uvs.push(u, 0);

    positions.push(x, y, zTop);
    uvs.push(u, 1);
  }

  for (let i = 0; i < segs; i++) {
    const a = i * 2;
    const b = a + 1;
    const c = a + 2;
    const d = a + 3;
    // Winding oriented so normals point INWARD toward dial center (visible through crystal)
    indices.push(a, c, b, b, c, d);
  }

  const geom = new THREE.BufferGeometry();
  geom.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geom.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geom.setIndex(indices);
  geom.computeVertexNormals();
  return geom;
}

/**
 * Builds the Tachymeter Bezel structural gold body (outer vertical skirt, inner collar,
 * underside seat) using LatheGeometry (revolved around Y; rotate +PI/2 around X).
 */
function createBezelBodyLatheGeometry(): THREE.LatheGeometry {
  const pts: THREE.Vector2[] = [
    new THREE.Vector2(1.54, 0.35),
    new THREE.Vector2(1.94, 0.35),
    new THREE.Vector2(1.98, 0.365),
    new THREE.Vector2(1.98, 0.402),
    new THREE.Vector2(1.97, 0.412),
    new THREE.Vector2(1.92, 0.412),
    new THREE.Vector2(1.56, 0.535),
    new THREE.Vector2(1.54, 0.535),
    new THREE.Vector2(1.54, 0.35),
  ];
  const geom = new THREE.LatheGeometry(pts, 128);
  geom.computeVertexNormals();
  return geom;
}

/**
 * Builds the sloped upper conical face of the Tachymeter Bezel with EXACT planar UVs
 * matching the 2048x2048 CanvasTexture (12h = +Y = top, 3h = +X = right).
 */
function createBezelEngravedFaceGeometry(): THREE.BufferGeometry {
  const radialSegs = 128;
  // Conical profile stations [radius, z]
  const rings: Array<[number, number]> = [
    [1.542, 0.542], // crisp inner edge against sapphire crystal
    [1.565, 0.540],
    [1.76, 0.482],
    [1.955, 0.418],
    [1.974, 0.408], // outer polished micro-bevel lip
  ];

  const rMap = 2.0; // Matches pxPerUnit = size / 4.0
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  for (let ri = 0; ri < rings.length; ri++) {
    const [r, z] = rings[ri];
    for (let si = 0; si <= radialSegs; si++) {
      const theta = (si / radialSegs) * Math.PI * 2;
      const x = Math.cos(theta) * r;
      const y = Math.sin(theta) * r;
      positions.push(x, y, z);
      uvs.push(0.5 + x / (2 * rMap), 0.5 + y / (2 * rMap));
    }
  }

  const stride = radialSegs + 1;
  for (let ri = 0; ri < rings.length - 1; ri++) {
    for (let si = 0; si < radialSegs; si++) {
      const a = ri * stride + si;
      const b = a + 1;
      const c = (ri + 1) * stride + si;
      const d = c + 1;
      // Normal points toward +Z / slightly radially outward
      indices.push(a, c, b, b, c, d);
    }
  }

  const geom = new THREE.BufferGeometry();
  geom.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geom.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geom.setIndex(indices);
  geom.computeVertexNormals();
  return geom;
}

/**
 * Builds the chamfered perimeter ring of the flat Sapphire Crystal (z = +0.52..+0.62, r = 1.54).
 * LatheGeometry revolved around Y; rotate +PI/2 around X.
 */
function createSapphireEdgeRimGeometry(): THREE.LatheGeometry {
  const pts: THREE.Vector2[] = [
    new THREE.Vector2(1.495, 0.52),
    new THREE.Vector2(1.54, 0.52),
    new THREE.Vector2(1.54, 0.595),
    new THREE.Vector2(1.515, 0.62), // crisp 45-deg sapphire micro-chamfer
    new THREE.Vector2(1.495, 0.62),
    new THREE.Vector2(1.495, 0.52),
  ];
  const geom = new THREE.LatheGeometry(pts, 128);
  geom.computeVertexNormals();
  return geom;
}

/**
 * Builds the Hytrel Crystal Compression Gasket ring (z = +0.47..+0.56, r = 1.535..1.59).
 */
function createCrystalGasketGeometry(): THREE.LatheGeometry {
  const pts: THREE.Vector2[] = [
    new THREE.Vector2(1.535, 0.47),
    new THREE.Vector2(1.59, 0.47),
    new THREE.Vector2(1.59, 0.556),
    new THREE.Vector2(1.582, 0.562),
    new THREE.Vector2(1.544, 0.562),
    new THREE.Vector2(1.544, 0.495),
    new THREE.Vector2(1.535, 0.495),
    new THREE.Vector2(1.535, 0.47),
  ];
  const geom = new THREE.LatheGeometry(pts, 96);
  geom.computeVertexNormals();
  return geom;
}

/**
 * Builds a crisp knurled gear-like cylinder (used for the 24-flute Triplock crown
 * and 24-flute screw-down chronograph pusher lock collars).
 * Extruded along Z (centered at z = 0); rotate +PI/2 around Y to align axis with +X.
 */
function createKnurledRingGeometry(
  outerRadius: number,
  valleyRadius: number,
  fluteCount: number,
  width: number,
  innerHoleRadius = 0,
  bevelSize = 0.012
): THREE.ExtrudeGeometry {
  const shape = new THREE.Shape();
  const samples = fluteCount * 6;

  for (let i = 0; i <= samples; i++) {
    const theta = (i / samples) * Math.PI * 2;
    // Crisp flat-topped / gear-fluted profile via shaped cosine
    const wave = Math.cos(theta * fluteCount);
    const shaped = Math.sign(wave) * Math.pow(Math.abs(wave), 0.55);
    const r = (outerRadius + valleyRadius) * 0.5 + ((outerRadius - valleyRadius) * 0.5) * shaped;
    const x = Math.cos(theta) * r;
    const y = Math.sin(theta) * r;
    if (i === 0) shape.moveTo(x, y);
    else shape.lineTo(x, y);
  }
  shape.closePath();

  if (innerHoleRadius > 0) {
    const hole = new THREE.Path();
    hole.absarc(0, 0, innerHoleRadius, 0, Math.PI * 2, true);
    shape.holes.push(hole);
  }

  const geom = new THREE.ExtrudeGeometry(shape, {
    depth: Math.max(0.01, width - bevelSize * 2),
    bevelEnabled: true,
    bevelThickness: bevelSize,
    bevelSize: bevelSize * 0.85,
    bevelSegments: 3,
    curveSegments: 1,
  });
  geom.center();
  geom.computeVertexNormals();
  return geom;
}

/**
 * Builds the domed outer end-cap for the Triplock Crown (revolved around Y;
 * rotate -PI/2 around Z to face +X).
 */
function createCrownDomeCapGeometry(): THREE.LatheGeometry {
  // Ordered bottom-to-top along outer profile so LatheGeometry normals face strictly outward (+Y -> +X)
  const pts: THREE.Vector2[] = [
    new THREE.Vector2(0.0, -0.015),
    new THREE.Vector2(0.322, -0.015),
    new THREE.Vector2(0.315, 0.008),
    new THREE.Vector2(0.275, 0.024),
    new THREE.Vector2(0.20, 0.036),
    new THREE.Vector2(0.10, 0.043),
    new THREE.Vector2(0.0, 0.045),
  ];
  const geom = new THREE.LatheGeometry(pts, 64);
  geom.computeVertexNormals();
  return geom;
}

/**
 * Builds the Lathe-profiled Solid 18k White Gold Screw-Down Caseback body
 * (mirror-polished sloped bevel + inner threaded cavity lip; z = -0.62 to -0.39).
 */
function createCasebackBodyLatheGeometry(): THREE.LatheGeometry {
  const pts: THREE.Vector2[] = [
    // Flat rear center plateau (r = 0..1.38 at z = -0.62)
    new THREE.Vector2(0.0, -0.618),
    new THREE.Vector2(1.38, -0.618),
    // Crisp step to mirror-polished sloped bevel
    new THREE.Vector2(1.40, -0.612),
    new THREE.Vector2(1.50, -0.578),
    new THREE.Vector2(1.60, -0.532),
    new THREE.Vector2(1.66, -0.502),
    // Outer flute ledge & sealing shoulder
    new THREE.Vector2(1.755, -0.475),
    new THREE.Vector2(1.765, -0.455),
    new THREE.Vector2(1.765, -0.422),
    // Inner threaded lip engaging middle case
    new THREE.Vector2(1.645, -0.422),
    new THREE.Vector2(1.645, -0.392),
    new THREE.Vector2(1.585, -0.392),
    // Hollow inner back pocket facing Calibre 4130
    new THREE.Vector2(1.585, -0.538),
    new THREE.Vector2(0.0, -0.538),
  ];
  const geom = new THREE.LatheGeometry(pts, 128);
  geom.computeVertexNormals();
  return geom;
}

/**
 * Builds the signature 120-flute radial Rolex wrench ring for the Screw-Down Caseback
 * (r = 1.655..1.755, hollow center r = 1.615, single crisp extruded mesh).
 */
function createCasebackFlutedRingGeometry(): THREE.ExtrudeGeometry {
  const teeth = 120;
  const rInner = 1.662;
  const rOuter = 1.756;
  const shape = new THREE.Shape();

  for (let i = 0; i < teeth * 2; i++) {
    const theta = (i / (teeth * 2)) * Math.PI * 2;
    const r = i % 2 === 0 ? rOuter : rInner;
    const x = Math.cos(theta) * r;
    const y = Math.sin(theta) * r;
    if (i === 0) shape.moveTo(x, y);
    else shape.lineTo(x, y);
  }
  shape.closePath();

  const hole = new THREE.Path();
  hole.absarc(0, 0, 1.615, 0, Math.PI * 2, true);
  shape.holes.push(hole);

  const geom = new THREE.ExtrudeGeometry(shape, {
    depth: 0.044,
    bevelEnabled: true,
    bevelThickness: 0.006,
    bevelSize: 0.005,
    bevelSegments: 2,
    curveSegments: 1,
  });
  geom.center();
  geom.computeVertexNormals();
  return geom;
}

/**
 * Builds the stepped cylindrical plunger cap for the 2h and 4h chronograph pushers
 * (LatheGeometry revolved around Y; rotate -PI/2 around Z to point along +X).
 */
function createPusherPlungerLatheGeometry(): THREE.LatheGeometry {
  const pts: THREE.Vector2[] = [
    new THREE.Vector2(0.0, 0.0),
    new THREE.Vector2(0.115, 0.0),
    new THREE.Vector2(0.115, 0.09),
    new THREE.Vector2(0.205, 0.095),
    new THREE.Vector2(0.218, 0.115),
    new THREE.Vector2(0.218, 0.165),
    new THREE.Vector2(0.204, 0.172), // crisp decorative perimeter groove
    new THREE.Vector2(0.216, 0.180),
    new THREE.Vector2(0.216, 0.218),
    new THREE.Vector2(0.192, 0.242), // mirror bevel edge
    new THREE.Vector2(0.11, 0.252),
    new THREE.Vector2(0.0, 0.256), // subtly domed plunger face
  ];
  const geom = new THREE.LatheGeometry(pts, 48);
  geom.computeVertexNormals();
  return geom;
}

// ============================================================================
// SUB-COMPONENTS (Interactive Pushers & Embossed Crown Coronet)
// ============================================================================

interface ChronoPusherProps {
  partId: 'pusher-start-stop' | 'pusher-reset';
  angleRad: number;
  basePosition: [number, number, number];
  isTop: boolean;
  collarGeom: THREE.BufferGeometry;
  plungerGeom: THREE.BufferGeometry;
  tubeGeom: THREE.BufferGeometry;
  stemGeom: THREE.BufferGeometry;
  gasketGeom: THREE.BufferGeometry;
  onActuate: () => void;
}

const ChronoPusher: React.FC<ChronoPusherProps> = ({
  partId,
  angleRad,
  basePosition,
  isTop,
  collarGeom,
  plungerGeom,
  tubeGeom,
  stemGeom,
  gasketGeom,
  onActuate,
}) => {
  const materials = useMemo(() => getWatchMaterials(), []);
  const plungerGroupRef = useRef<THREE.Group>(null);
  const pressDepthRef = useRef(0);

  useFrame((_, delta) => {
    const state = useWatchStore.getState();
    const pressed = isTop ? state.pusherTopPressed : state.pusherBottomPressed;
    const targetDepth = pressed ? -0.075 : 0;

    if (state.deterministicTime !== null) {
      pressDepthRef.current = targetDepth;
    } else {
      const alpha = 1 - Math.exp(-26 * Math.min(delta, 0.05));
      pressDepthRef.current += (targetDepth - pressDepthRef.current) * alpha;
    }

    if (plungerGroupRef.current) {
      plungerGroupRef.current.position.x = pressDepthRef.current;
    }
  });

  const handleClick = (_event: ThreeEvent<MouseEvent>) => {
    onActuate();
  };

  return (
    <ExplodablePart partId={partId} onClickOverride={handleClick}>
      <group position={basePosition} rotation={[0, 0, angleRad]}>
        {/* Internal steel actuator stem (visible when exploded) */}
        <mesh
          geometry={stemGeom}
          material={materials.steelPolished}
          position={[-0.32, 0, 0]}
          rotation={[0, 0, -Math.PI / 2]}
          castShadow
          receiveShadow
        />

        {/* Threaded pusher mounting sleeve / tube */}
        <mesh
          geometry={tubeGeom}
          material={materials.whiteGoldPolished}
          position={[0.04, 0, 0]}
          rotation={[0, 0, -Math.PI / 2]}
          castShadow
          receiveShadow
        />

        {/* Twin internal elastomer O-ring seals along pusher tube */}
        <mesh
          geometry={gasketGeom}
          material={materials.gasketRubber}
          position={[-0.08, 0, 0]}
          rotation={[0, Math.PI / 2, 0]}
        />
        <mesh
          geometry={gasketGeom}
          material={materials.gasketRubber}
          position={[0.06, 0, 0]}
          rotation={[0, Math.PI / 2, 0]}
        />

        {/* Knurled 24-flute screw-down locking collar */}
        <mesh
          geometry={collarGeom}
          material={materials.whiteGoldPolished}
          position={[0.25, 0, 0]}
          rotation={[0, Math.PI / 2, 0]}
          castShadow
          receiveShadow
        />

        {/* Animated tactile plunger cap */}
        <group ref={plungerGroupRef}>
          <mesh
            geometry={plungerGeom}
            material={materials.whiteGoldPolished}
            position={[0.27, 0, 0]}
            rotation={[0, 0, -Math.PI / 2]}
            castShadow
            receiveShadow
          />
        </group>
      </group>
    </ExplodablePart>
  );
};

// ============================================================================
// MAIN EXTERIOR ASSEMBLY (All 9 Ref. 116509 Exterior Parts)
// ============================================================================

export const ExteriorAssembly: React.FC = () => {
  const materials = useMemo(() => getWatchMaterials(), []);
  const crystalCenterRef = useRef<THREE.Mesh>(null);

  // Build all procedural geometries, textures, and local PBR materials once
  const resources = useMemo(() => {
    // 1. Middle Case
    const caseBandGeom = createMiddleCaseLatheGeometry();
    const lugTR = createSculptedLugGeometry(false, false); // +X, +Y (1-2h)
    const lugTL = createSculptedLugGeometry(true, false); // -X, +Y (10-11h)
    const lugBR = createSculptedLugGeometry(false, true); // +X, -Y (4-5h)
    const lugBL = createSculptedLugGeometry(true, true); // -X, -Y (7-8h)
    const crownGuardTop = createCrownGuardGeometry(1);
    const crownGuardBot = createCrownGuardGeometry(-1);
    const rehautGeom = createRehautGeometry();
    const lugPinHoleGeom = new THREE.CylinderGeometry(0.058, 0.058, 0.03, 20);
    const hallmarkPlaneGeom = new THREE.PlaneGeometry(0.24, 0.12);

    const rehautTex = createRehautEngravingTextures();
    const rehautMat = new THREE.MeshStandardMaterial({
      color: new THREE.Color('#ece8e0'),
      map: rehautTex?.colorMap ?? undefined,
      bumpMap: rehautTex?.bumpMap ?? undefined,
      bumpScale: 0.008,
      metalness: 0.96,
      roughness: 0.12,
      envMapIntensity: 1.3,
    });

    const hallmarkAuTex = createLugHallmarkTexture('Au750');
    const hallmarkAuMat = new THREE.MeshStandardMaterial({
      map: hallmarkAuTex ?? undefined,
      transparent: true,
      opacity: 0.85,
      metalness: 0.4,
      roughness: 0.5,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
    });

    const hallmark750Tex = createLugHallmarkTexture('750');
    const hallmark750Mat = new THREE.MeshStandardMaterial({
      map: hallmark750Tex ?? undefined,
      transparent: true,
      opacity: 0.82,
      metalness: 0.4,
      roughness: 0.5,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
    });

    const pinHoleMat = new THREE.MeshStandardMaterial({
      color: new THREE.Color('#141518'),
      metalness: 0.5,
      roughness: 0.7,
    });

    // 2. Tachymeter Bezel (Solid 18k White Gold + Black Engraved Typography)
    const bezelBodyGeom = createBezelBodyLatheGeometry();
    const bezelFaceGeom = createBezelEngravedFaceGeometry();
    const bezelTex = createTachymeterBezelTextures();
    const bezelEngravedMat = new THREE.MeshStandardMaterial({
      color: new THREE.Color('#ffffff'),
      map: bezelTex?.colorMap ?? undefined,
      bumpMap: bezelTex?.bumpMap ?? undefined,
      bumpScale: 0.0025,
      roughness: 1.0,
      roughnessMap: bezelTex?.roughnessMap ?? undefined,
      metalness: 1.0,
      metalnessMap: bezelTex?.metalnessMap ?? undefined,
      envMapIntensity: 1.45,
    });

    // 3. Flat Sapphire Crystal (optically pure viewport + crisp chamfered sapphire halo)
    const crystalRimGeom = createSapphireEdgeRimGeometry();
    const crystalTopDiscGeom = new THREE.CircleGeometry(1.498, 96);
    const crystalBottomDiscGeom = new THREE.CircleGeometry(1.498, 96);

    // Clone/tune sapphire material so the flat viewport stays razor-sharp over the dial
    const crystalOpticalMat = materials.sapphireGlass.clone();
    crystalOpticalMat.transmission = 0;
    crystalOpticalMat.transparent = true;
    crystalOpticalMat.opacity = 0.09;
    crystalOpticalMat.roughness = 0.02;
    crystalOpticalMat.metalness = 0.08;
    crystalOpticalMat.clearcoat = 1.0;
    crystalOpticalMat.clearcoatRoughness = 0.02;
    crystalOpticalMat.envMapIntensity = 1.85;
    crystalOpticalMat.depthWrite = false;

    const crystalRimMat = materials.sapphireGlass.clone();
    crystalRimMat.transmission = 0;
    crystalRimMat.transparent = true;
    crystalRimMat.opacity = 0.34;
    crystalRimMat.color = new THREE.Color('#f0f6ff');
    crystalRimMat.roughness = 0.03;
    crystalRimMat.metalness = 0.12;
    crystalRimMat.clearcoat = 1.0;
    crystalRimMat.clearcoatRoughness = 0.02;
    crystalRimMat.envMapIntensity = 2.1;
    crystalRimMat.depthWrite = false;

    // 4. Crystal Gasket (Hytrel)
    const crystalGasketGeom = createCrystalGasketGeometry();

    // 5. Triplock Crown
    const crownHeadGeom = createKnurledRingGeometry(0.352, 0.316, 24, 0.25, 0, 0.014);
    const crownDomeGeom = createCrownDomeCapGeometry();
    const crownTubeGeom = new THREE.CylinderGeometry(0.145, 0.145, 0.34, 32);
    const crownThreadRingGeom = new THREE.TorusGeometry(0.148, 0.008, 8, 32);
    const crownStemGeom = new THREE.CylinderGeometry(0.052, 0.052, 0.56, 20);
    const crownOringOuterGeom = new THREE.TorusGeometry(0.172, 0.022, 14, 36);
    const crownOringMidGeom = new THREE.TorusGeometry(0.156, 0.019, 14, 36);
    const crownOringInnerGeom = new THREE.TorusGeometry(0.112, 0.018, 14, 32);
    const coronetBaseGeom = new THREE.TorusGeometry(0.055, 0.011, 10, 24);
    const coronetTineGeom = new THREE.ConeGeometry(0.013, 0.115, 10);
    const coronetPearlGeom = new THREE.SphereGeometry(0.015, 12, 12);
    const triplockDotGeom = new THREE.SphereGeometry(0.016, 12, 12);

    // 6 & 7. Chronograph Pushers (shared procedural geometries)
    const pusherCollarGeom = createKnurledRingGeometry(0.258, 0.232, 24, 0.165, 0.138, 0.01);
    const pusherPlungerGeom = createPusherPlungerLatheGeometry();
    const pusherTubeGeom = new THREE.CylinderGeometry(0.132, 0.132, 0.36, 28);
    const pusherStemGeom = new THREE.CylinderGeometry(0.044, 0.044, 0.42, 16);
    const pusherGasketGeom = new THREE.TorusGeometry(0.136, 0.016, 12, 28);

    // 8. Fluted Screw-Down Caseback
    const casebackBodyGeom = createCasebackBodyLatheGeometry();
    const casebackCenterDiscGeom = new THREE.CircleGeometry(1.385, 96);
    const casebackFlutedRingGeom = createCasebackFlutedRingGeometry();
    const casebackInnerDiscGeom = new THREE.CircleGeometry(1.56, 72);
    const casebackThreadGeom = new THREE.TorusGeometry(1.648, 0.008, 8, 72);

    const innerCasebackTex = createInnerCasebackTexture();
    const innerCasebackMat = new THREE.MeshStandardMaterial({
      color: new THREE.Color('#ece8e0'),
      map: innerCasebackTex ?? undefined,
      metalness: 0.9,
      roughness: 0.28,
      envMapIntensity: 1.0,
    });

    // 9. Caseback Gasket
    const casebackGasketGeom = new THREE.TorusGeometry(1.67, 0.036, 20, 96);

    const geometries: THREE.BufferGeometry[] = [
      caseBandGeom,
      lugTR,
      lugTL,
      lugBR,
      lugBL,
      crownGuardTop,
      crownGuardBot,
      rehautGeom,
      lugPinHoleGeom,
      hallmarkPlaneGeom,
      bezelBodyGeom,
      bezelFaceGeom,
      crystalRimGeom,
      crystalTopDiscGeom,
      crystalBottomDiscGeom,
      crystalGasketGeom,
      crownHeadGeom,
      crownDomeGeom,
      crownTubeGeom,
      crownThreadRingGeom,
      crownStemGeom,
      crownOringOuterGeom,
      crownOringMidGeom,
      crownOringInnerGeom,
      coronetBaseGeom,
      coronetTineGeom,
      coronetPearlGeom,
      triplockDotGeom,
      pusherCollarGeom,
      pusherPlungerGeom,
      pusherTubeGeom,
      pusherStemGeom,
      pusherGasketGeom,
      casebackBodyGeom,
      casebackCenterDiscGeom,
      casebackFlutedRingGeom,
      casebackInnerDiscGeom,
      casebackThreadGeom,
      casebackGasketGeom,
    ];

    const textures: THREE.Texture[] = [];
    if (rehautTex) {
      textures.push(rehautTex.colorMap, rehautTex.bumpMap);
    }
    if (hallmarkAuTex) textures.push(hallmarkAuTex);
    if (hallmark750Tex) textures.push(hallmark750Tex);
    if (bezelTex) {
      textures.push(
        bezelTex.colorMap,
        bezelTex.bumpMap,
        bezelTex.roughnessMap,
        bezelTex.metalnessMap
      );
    }
    if (innerCasebackTex) textures.push(innerCasebackTex);

    const localMaterials: THREE.Material[] = [
      rehautMat,
      hallmarkAuMat,
      hallmark750Mat,
      pinHoleMat,
      bezelEngravedMat,
      crystalOpticalMat,
      crystalRimMat,
      innerCasebackMat,
    ];

    return {
      caseBandGeom,
      lugTR,
      lugTL,
      lugBR,
      lugBL,
      lugMaterials: [materials.whiteGoldBrushed, materials.whiteGoldPolished],
      crownGuardTop,
      crownGuardBot,
      rehautGeom,
      rehautMat,
      lugPinHoleGeom,
      pinHoleMat,
      hallmarkPlaneGeom,
      hallmarkAuMat,
      hallmark750Mat,
      bezelBodyGeom,
      bezelFaceGeom,
      bezelEngravedMat,
      crystalRimGeom,
      crystalTopDiscGeom,
      crystalBottomDiscGeom,
      crystalOpticalMat,
      crystalRimMat,
      crystalGasketGeom,
      crownHeadGeom,
      crownDomeGeom,
      crownTubeGeom,
      crownThreadRingGeom,
      crownStemGeom,
      crownOringOuterGeom,
      crownOringMidGeom,
      crownOringInnerGeom,
      coronetBaseGeom,
      coronetTineGeom,
      coronetPearlGeom,
      triplockDotGeom,
      pusherCollarGeom,
      pusherPlungerGeom,
      pusherTubeGeom,
      pusherStemGeom,
      pusherGasketGeom,
      casebackBodyGeom,
      casebackCenterDiscGeom,
      casebackFlutedRingGeom,
      casebackInnerDiscGeom,
      casebackThreadGeom,
      innerCasebackMat,
      casebackGasketGeom,
      geometries,
      textures,
      localMaterials,
    };
  }, [materials]);

  // Dispose all procedurally created geometries, textures, and local materials on unmount
  useEffect(() => {
    return () => {
      resources.geometries.forEach((g) => g.dispose());
      resources.textures.forEach((t) => t.dispose());
      resources.localMaterials.forEach((m) => m.dispose());
    };
  }, [resources]);

  // Allow clicks to pass through the center crystal viewport onto the dial/hands when assembled,
  // while the sapphire chamfered rim is always clickable and the full crystal is clickable when exploded.
  useEffect(() => {
    const mesh = crystalCenterRef.current;
    if (!mesh) return;
    const origRaycast = THREE.Mesh.prototype.raycast;
    mesh.raycast = function (raycaster, intersects) {
      if (useWatchStore.getState().explode > 0.06) {
        origRaycast.call(this, raycaster, intersects);
      }
    };
    return () => {
      mesh.raycast = origRaycast;
    };
  }, []);

  const handleToggleChrono = () => {
    useWatchStore.getState().toggleChrono();
  };

  const handleResetChrono = () => {
    useWatchStore.getState().resetChrono();
  };

  // Coronet 5-tine fan angles for Triplock Crown embossed emblem
  const coronetTines = useMemo(
    () => [
      { angle: -0.46, yOffset: -0.008, lengthScale: 0.82, xTip: -0.078, yTip: 0.072 },
      { angle: -0.22, yOffset: 0.0, lengthScale: 0.94, xTip: -0.04, yTip: 0.094 },
      { angle: 0.0, yOffset: 0.004, lengthScale: 1.04, xTip: 0.0, yTip: 0.104 },
      { angle: 0.22, yOffset: 0.0, lengthScale: 0.94, xTip: 0.04, yTip: 0.094 },
      { angle: 0.46, yOffset: -0.008, lengthScale: 0.82, xTip: 0.078, yTip: 0.072 },
    ],
    []
  );

  return (
    <group name="exterior-assembly">
      {/* =================================================================== */}
      {/* 1. MONOBLOC OYSTER MIDDLE CASE (40 mm, 18k White Gold)              */}
      {/* =================================================================== */}
      <ExplodablePart partId="middle-case">
        {/* Main sculpted Lathe caseband with hollow movement chamber */}
        <mesh
          geometry={resources.caseBandGeom}
          material={materials.whiteGoldPolished}
          rotation={[Math.PI / 2, 0, 0]}
          castShadow
          receiveShadow
        />

        {/* 4 Sculpted curved Oyster lugs (brushed tops + polished flanks/chamfers) */}
        <mesh
          geometry={resources.lugTR}
          material={resources.lugMaterials}
          castShadow
          receiveShadow
        />
        <mesh
          geometry={resources.lugTL}
          material={resources.lugMaterials}
          castShadow
          receiveShadow
        />
        <mesh
          geometry={resources.lugBR}
          material={resources.lugMaterials}
          castShadow
          receiveShadow
        />
        <mesh
          geometry={resources.lugBL}
          material={resources.lugMaterials}
          castShadow
          receiveShadow
        />

        {/* 4 Blind spring-bar pin holes on inner lug walls (x = ±1.00, y = ±2.18, z = -0.14) */}
        {[
          [1.0, 2.18, -0.14],
          [-1.0, 2.18, -0.14],
          [1.0, -2.18, -0.14],
          [-1.0, -2.18, -0.14],
        ].map(([px, py, pz], idx) => (
          <mesh
            key={`lug-pin-${idx}`}
            geometry={resources.lugPinHoleGeom}
            material={resources.pinHoleMat}
            position={[px, py, pz]}
            rotation={[0, 0, Math.PI / 2]}
          />
        ))}

        {/* Underside Au750 & Swiss 750 hallmarks stamped flush beneath the lugs */}
        <mesh
          geometry={resources.hallmarkPlaneGeom}
          material={resources.hallmarkAuMat}
          position={[1.14, 2.02, -0.339]}
          rotation={[Math.PI - 0.19, 0, -Math.PI * 0.42]}
        />
        <mesh
          geometry={resources.hallmarkPlaneGeom}
          material={resources.hallmark750Mat}
          position={[-1.14, 2.02, -0.339]}
          rotation={[Math.PI - 0.19, 0, Math.PI * 0.42]}
        />
        <mesh
          geometry={resources.hallmarkPlaneGeom}
          material={resources.hallmarkAuMat}
          position={[1.14, -2.02, -0.339]}
          rotation={[Math.PI + 0.19, 0, Math.PI * 0.42]}
        />
        <mesh
          geometry={resources.hallmarkPlaneGeom}
          material={resources.hallmark750Mat}
          position={[-1.14, -2.02, -0.339]}
          rotation={[Math.PI + 0.19, 0, -Math.PI * 0.42]}
        />

        {/* Integrated sculpted crown guards flanking 3 o'clock (+X) */}
        <mesh
          geometry={resources.crownGuardTop}
          material={materials.whiteGoldPolished}
          castShadow
          receiveShadow
        />
        <mesh
          geometry={resources.crownGuardBot}
          material={materials.whiteGoldPolished}
          castShadow
          receiveShadow
        />

        {/* Inner polished engraved ROLEX rehaut ring (r = 1.538, z = +0.24..+0.445) */}
        <mesh geometry={resources.rehautGeom} material={resources.rehautMat} />
      </ExplodablePart>

      {/* =================================================================== */}
      {/* 2. POLISHED 18K WHITE GOLD TACHYMETER BEZEL                         */}
      {/* =================================================================== */}
      <ExplodablePart partId="tachymeter-bezel">
        {/* Polished outer skirt, underside lip, and inner collar */}
        <mesh
          geometry={resources.bezelBodyGeom}
          material={materials.whiteGoldPolished}
          rotation={[Math.PI / 2, 0, 0]}
          castShadow
          receiveShadow
        />
        {/* Sloped conical face with 2048x2048 black lacquered tachymeter scale */}
        <mesh
          geometry={resources.bezelFaceGeom}
          material={resources.bezelEngravedMat}
          castShadow
          receiveShadow
        />
      </ExplodablePart>

      {/* =================================================================== */}
      {/* 3. FLAT SCRATCH-RESISTANT SAPPHIRE CRYSTAL                          */}
      {/* =================================================================== */}
      <ExplodablePart partId="sapphire-crystal">
        {/* Crisp protruding micro-chamfered sapphire edge ring */}
        <mesh
          geometry={resources.crystalRimGeom}
          material={resources.crystalRimMat}
          rotation={[Math.PI / 2, 0, 0]}
          renderOrder={10}
        />
        {/* Optically pure flat top sapphire viewport (never obscures dial) */}
        <mesh
          ref={crystalCenterRef}
          geometry={resources.crystalTopDiscGeom}
          material={resources.crystalOpticalMat}
          position={[0, 0, 0.62]}
          renderOrder={11}
        />
        {/* Inner bottom sapphire surface (visible in exploded view) */}
        <mesh
          geometry={resources.crystalBottomDiscGeom}
          material={resources.crystalOpticalMat}
          position={[0, 0, 0.52]}
          rotation={[Math.PI, 0, 0]}
          renderOrder={9}
        />
      </ExplodablePart>

      {/* =================================================================== */}
      {/* 4. HYTREL CRYSTAL COMPRESSION GASKET                                */}
      {/* =================================================================== */}
      <ExplodablePart partId="crystal-gasket">
        <mesh
          geometry={resources.crystalGasketGeom}
          material={materials.gasketWhite}
          rotation={[Math.PI / 2, 0, 0]}
        />
      </ExplodablePart>

      {/* =================================================================== */}
      {/* 5. TRIPLOCK TRIPLE-WATERPROOFNESS WINDING CROWN (3 o'clock, +X)     */}
      {/* =================================================================== */}
      <ExplodablePart partId="triplock-crown">
        <group position={[2.0, 0, -0.02]}>
          {/* 24-flute solid 18k white gold crown head (x = +2.04..+2.30) */}
          <mesh
            geometry={resources.crownHeadGeom}
            material={materials.whiteGoldPolished}
            position={[0.175, 0, 0]}
            rotation={[0, Math.PI / 2, 0]}
            castShadow
            receiveShadow
          />

          {/* Domed mirror-polished outer crown end-cap (x = +2.30..+2.35) */}
          <mesh
            geometry={resources.crownDomeGeom}
            material={materials.whiteGoldPolished}
            position={[0.305, 0, 0]}
            rotation={[0, 0, -Math.PI / 2]}
            castShadow
            receiveShadow
          />

          {/* Embossed 3D Rolex Coronet + 3 Triplock Dots on crown end-cap */}
          <group position={[0.348, 0, 0]} rotation={[0, Math.PI / 2, 0]}>
            {/* Elliptical coronet base ring */}
            <mesh
              geometry={resources.coronetBaseGeom}
              material={materials.whiteGoldPolished}
              position={[0, -0.024, 0]}
              scale={[1.05, 0.42, 0.55]}
            />
            {/* 5 fanned coronet tines + spherical pearl tips */}
            {coronetTines.map((tine, idx) => (
              <group key={`crown-tine-${idx}`}>
                <mesh
                  geometry={resources.coronetTineGeom}
                  material={materials.whiteGoldPolished}
                  position={[tine.xTip * 0.55, 0.032 + tine.yOffset, 0]}
                  rotation={[0, 0, -tine.angle]}
                  scale={[0.85, tine.lengthScale, 0.5]}
                />
                <mesh
                  geometry={resources.coronetPearlGeom}
                  material={materials.whiteGoldPolished}
                  position={[tine.xTip, tine.yTip, 0.004]}
                  scale={[1, 1, 0.6]}
                />
              </group>
            ))}
            {/* Signature 3 Triplock Dots directly beneath the Rolex Coronet */}
            <mesh
              geometry={resources.triplockDotGeom}
              material={materials.whiteGoldPolished}
              position={[-0.056, -0.088, 0.004]}
              scale={[0.92, 0.92, 0.55]}
            />
            <mesh
              geometry={resources.triplockDotGeom}
              material={materials.whiteGoldPolished}
              position={[0, -0.095, 0.006]}
              scale={[1.08, 1.08, 0.6]}
            />
            <mesh
              geometry={resources.triplockDotGeom}
              material={materials.whiteGoldPolished}
              position={[0.056, -0.088, 0.004]}
              scale={[0.92, 0.92, 0.55]}
            />
          </group>

          {/* Threaded stainless/gold winding case tube (revealed on explode) */}
          <mesh
            geometry={resources.crownTubeGeom}
            material={materials.steelPolished}
            position={[-0.07, 0, 0]}
            rotation={[0, 0, -Math.PI / 2]}
            castShadow
            receiveShadow
          />

          {/* Fine machined thread rings on case tube */}
          {[-0.20, -0.165, -0.13, -0.095, -0.06, -0.025, 0.01, 0.045].map((tx, idx) => (
            <mesh
              key={`crown-thread-${idx}`}
              geometry={resources.crownThreadRingGeom}
              material={materials.steelPolished}
              position={[tx, 0, 0]}
              rotation={[0, Math.PI / 2, 0]}
            />
          ))}

          {/* Internal hardened steel winding stem extending into Calibre 4130 */}
          <mesh
            geometry={resources.crownStemGeom}
            material={materials.steelPolished}
            position={[-0.39, 0, 0]}
            rotation={[0, 0, -Math.PI / 2]}
          />

          {/* 3 Independent Black Rubber Triplock O-Ring Waterproof Seals */}
          <mesh
            geometry={resources.crownOringOuterGeom}
            material={materials.gasketRubber}
            position={[0.04, 0, 0]}
            rotation={[0, Math.PI / 2, 0]}
          />
          <mesh
            geometry={resources.crownOringMidGeom}
            material={materials.gasketRubber}
            position={[-0.12, 0, 0]}
            rotation={[0, Math.PI / 2, 0]}
          />
          <mesh
            geometry={resources.crownOringInnerGeom}
            material={materials.gasketRubber}
            position={[-0.28, 0, 0]}
            rotation={[0, Math.PI / 2, 0]}
          />
        </group>
      </ExplodablePart>

      {/* =================================================================== */}
      {/* 6. 2 O'CLOCK START / STOP SCREW-DOWN PUSHER (+30 deg, Interactive)  */}
      {/* =================================================================== */}
      <ChronoPusher
        partId="pusher-start-stop"
        angleRad={Math.PI / 6}
        basePosition={[1.732, 1.0, -0.02]}
        isTop={true}
        collarGeom={resources.pusherCollarGeom}
        plungerGeom={resources.pusherPlungerGeom}
        tubeGeom={resources.pusherTubeGeom}
        stemGeom={resources.pusherStemGeom}
        gasketGeom={resources.pusherGasketGeom}
        onActuate={handleToggleChrono}
      />

      {/* =================================================================== */}
      {/* 7. 4 O'CLOCK RESET SCREW-DOWN PUSHER (-30 deg, Interactive)         */}
      {/* =================================================================== */}
      <ChronoPusher
        partId="pusher-reset"
        angleRad={-Math.PI / 6}
        basePosition={[1.732, -1.0, -0.02]}
        isTop={false}
        collarGeom={resources.pusherCollarGeom}
        plungerGeom={resources.pusherPlungerGeom}
        tubeGeom={resources.pusherTubeGeom}
        stemGeom={resources.pusherStemGeom}
        gasketGeom={resources.pusherGasketGeom}
        onActuate={handleResetChrono}
      />

      {/* =================================================================== */}
      {/* 8. SOLID 18K WHITE GOLD FLUTED SCREW-DOWN CASEBACK                  */}
      {/* =================================================================== */}
      <ExplodablePart partId="fluted-caseback">
        {/* Mirror-polished sloped bevel & inner threaded cavity */}
        <mesh
          geometry={resources.casebackBodyGeom}
          material={materials.whiteGoldPolished}
          rotation={[Math.PI / 2, 0, 0]}
          castShadow
          receiveShadow
        />

        {/* Circular satin-brushed central plateau (r = 1.385, facing -Z) */}
        <mesh
          geometry={resources.casebackCenterDiscGeom}
          material={materials.whiteGoldSatin}
          position={[0, 0, -0.62]}
          rotation={[Math.PI, 0, 0]}
          receiveShadow
        />

        {/* 120 crisp radial fluted teeth for Rolex wrench engagement */}
        <mesh
          geometry={resources.casebackFlutedRingGeom}
          material={materials.whiteGoldPolished}
          position={[0, 0, -0.478]}
          castShadow
          receiveShadow
        />

        {/* Fine machined caseback engagement threads on inner lip */}
        {[-0.435, -0.422, -0.409, -0.396].map((tz, idx) => (
          <mesh
            key={`cb-thread-${idx}`}
            geometry={resources.casebackThreadGeom}
            material={materials.whiteGoldPolished}
            position={[0, 0, tz]}
          />
        ))}

        {/* Inner turned & engraved Rolex Geneva hallmark plate (visible on explode) */}
        <mesh
          geometry={resources.casebackInnerDiscGeom}
          material={resources.innerCasebackMat}
          position={[0, 0, -0.536]}
        />
      </ExplodablePart>

      {/* =================================================================== */}
      {/* 9. VITON RUBBER CASEBACK O-RING GASKET                              */}
      {/* =================================================================== */}
      <ExplodablePart partId="caseback-gasket">
        <mesh
          geometry={resources.casebackGasketGeom}
          material={materials.gasketRubber}
          position={[0, 0, -0.44]}
        />
      </ExplodablePart>
    </group>
  );
};

export default ExteriorAssembly;
