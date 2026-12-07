import React, { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { ExplodablePart } from '../ExplodablePart';
import { getWatchMaterials } from '../materials';
import { useWatchStore } from '../../store/watchStore';
import type { Vec3 } from '../../types/watch';

/**
 * STRICT COORDINATE CONTRACT (1 unit = 10 mm):
 * - Dial faces +Z | 12h = +Y | 3h = +X | Caseback = -Z
 * - Case radius = 2.00 | Lug inner width = 2.00 (x in [-1.00, +1.00])
 * - Lugs extend to y = ±2.38 | Spring bar holes at y = ±2.18, z = -0.14
 * - Wrist oval loops behind the watch head to clasp centered around (0, -0.22, -4.65)
 * - Width tapers from 2.00 at lugs -> 1.56 at clasp
 *
 * EXPLODE CLEARANCE CONTRACT:
 * - Movement & caseback explode along -Z from z = -1.05 to z = -5.20 (radius <= 1.80)
 * - 12h bracelet half fans cleanly outward along +Y (y >= +2.60)
 * - 6h bracelet half fans cleanly outward along -Y (y <= -2.60)
 * - Oysterlock clasp & Easylink drop cleanly below caseback (y <= -2.05, z ~ -5.35)
 */

const CASE_RADIUS = 2.0;
const CLASP_ARC_RADIUS = 3.6;
const CLASP_CENTER_Y = -0.22;
const CLASP_CENTER_Z = -4.65;
const CLASP_ARC_CENTER_Z = CLASP_CENTER_Z + CLASP_ARC_RADIUS; // -1.05
const CLASP_HALF_ANGLE = 0.425; // ~24.35 deg => arc length ~3.06 units

// ============================================================================
// PROCEDURAL GEOMETRY HELPERS
// ============================================================================

/**
 * Builds a beveled trapezoidal solid piece in local space:
 * - X: width (tapers from wNegY at y = -length/2 to wPosY at y = +length/2)
 * - Y: length along bracelet
 * - Z: thickness (+Z is outer visible face with subtle convex cushion arch)
 */
function createTaperedBlockGeo(
  wNegY: number,
  wPosY: number,
  length: number,
  thickness: number,
  bevelSize = 0.018,
  bevelThickness = 0.018,
  crownArch = 0.016
): THREE.ExtrudeGeometry {
  const halfLen = Math.max(0.02, length * 0.5 - bevelSize);
  const hw0 = Math.max(0.01, wNegY * 0.5 - bevelSize);
  const hw1 = Math.max(0.01, wPosY * 0.5 - bevelSize);
  const r = Math.min(0.025, halfLen * 0.35, hw0 * 0.3, hw1 * 0.3);

  const shape = new THREE.Shape();
  shape.moveTo(-hw0 + r, -halfLen);
  shape.lineTo(hw0 - r, -halfLen);
  shape.quadraticCurveTo(hw0, -halfLen, hw0, -halfLen + r);
  shape.lineTo(hw1, halfLen - r);
  shape.quadraticCurveTo(hw1, halfLen, hw1 - r, halfLen);
  shape.lineTo(-hw1 + r, halfLen);
  shape.quadraticCurveTo(-hw1, halfLen, -hw1, halfLen - r);
  shape.lineTo(-hw0, -halfLen + r);
  shape.quadraticCurveTo(-hw0, -halfLen, -hw0 + r, -halfLen);

  const depth = Math.max(0.02, thickness - bevelThickness * 2);
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth,
    bevelEnabled: true,
    bevelThickness,
    bevelSize,
    bevelSegments: 3,
    curveSegments: 6,
  });

  // Center around Z = 0
  geo.translate(0, 0, -depth * 0.5);

  // Subtle convex crown along Y on the outer (+Z) face for genuine Oyster cushion reflection
  if (crownArch > 0) {
    const pos = geo.attributes.position;
    const invHalfLen = 1 / Math.max(0.001, length * 0.5);
    for (let i = 0; i < pos.count; i++) {
      const y = pos.getY(i);
      const z = pos.getZ(i);
      const yNorm = Math.min(1, Math.abs(y) * invHalfLen);
      const arch = crownArch * (1 - yNorm * yNorm);
      // Apply stronger arch to outer (+Z) face, gentler ergonomic curve to underside
      const factor = z > 0 ? 1.0 : 0.35;
      pos.setZ(i, z + arch * factor);
    }
    pos.needsUpdate = true;
    geo.computeVertexNormals();
  }

  return geo;
}

/**
 * Creates one half of the Solid End-Link (SEL) outer brushed shoulder for 12h (+Y).
 * Inner edge precisely hugs the Ø 40 mm (radius 2.00) caseband curvature.
 * Includes authentic slight downward wrist slope along Y -> -Z.
 */
function createSELShoulderGeo(side: -1 | 1): THREE.ExtrudeGeometry {
  const xInner = 0.435;
  const xOuter = 0.992;
  const yTip = 2.385;
  const bevel = 0.015;

  const x0 = side > 0 ? xInner + bevel : -(xOuter - bevel);
  const x1 = side > 0 ? xOuter - bevel : -(xInner + bevel);

  const shape = new THREE.Shape();
  const steps = 14;

  // Inner curved arc hugging the round 40 mm case (r = 2.00)
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const x = x0 + (x1 - x0) * t;
    const yCase = Math.sqrt(Math.max(0.01, CASE_RADIUS * CASE_RADIUS - x * x)) - 0.01;
    if (i === 0) shape.moveTo(x, yCase);
    else shape.lineTo(x, yCase);
  }

  // Outer tip edge aligned flush with lug tips
  shape.lineTo(x1, yTip - bevel);
  shape.lineTo(x0, yTip - bevel);
  shape.closePath();

  const thickness = 0.34;
  const depth = thickness - bevel * 2;
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth,
    bevelEnabled: true,
    bevelThickness: bevel,
    bevelSize: bevel,
    bevelSegments: 3,
    curveSegments: 8,
  });

  geo.translate(0, 0, -depth * 0.5);

  // Slope SEL smoothly downward from case midline toward lug tip / first link
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const t = THREE.MathUtils.clamp((y - 1.74) / (2.39 - 1.74), 0, 1);
    const zSlope = -0.02 - 0.16 * t * t;
    // Slight ergonomic taper on underside near tip
    const zTaper = z > 0 ? 0.015 * (1 - t) : 0.025 * t;
    pos.setZ(i, z + zSlope + zTaper);
  }
  pos.needsUpdate = true;
  geo.computeVertexNormals();
  return geo;
}

/**
 * Creates the raised mirror-polished center link hood of the 12h Solid End-Link (SEL).
 * Hugs the r = 2.00 case curvature and protrudes slightly past the outer shoulders.
 */
function createSELCenterGeo(): THREE.ExtrudeGeometry {
  const halfW = 0.422;
  const yTip = 2.485;
  const bevel = 0.016;

  const shape = new THREE.Shape();
  const steps = 16;
  const xMin = -(halfW - bevel);
  const xMax = halfW - bevel;

  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const x = xMin + (xMax - xMin) * t;
    const yCase = Math.sqrt(Math.max(0.01, CASE_RADIUS * CASE_RADIUS - x * x)) - 0.01;
    if (i === 0) shape.moveTo(x, yCase);
    else shape.lineTo(x, yCase);
  }

  shape.lineTo(xMax, yTip - bevel);
  shape.lineTo(xMin, yTip - bevel);
  shape.closePath();

  const thickness = 0.375; // Slightly proud of brushed shoulders
  const depth = thickness - bevel * 2;
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth,
    bevelEnabled: true,
    bevelThickness: bevel,
    bevelSize: bevel,
    bevelSegments: 3,
    curveSegments: 8,
  });

  geo.translate(0, 0, -depth * 0.5);

  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const t = THREE.MathUtils.clamp((y - 1.96) / (2.49 - 1.96), 0, 1);
    const zSlope = 0.01 - 0.19 * t * t;
    const crown = z > 0 ? 0.018 * Math.sin(t * Math.PI) : 0;
    pos.setZ(i, z + zSlope + crown);
  }
  pos.needsUpdate = true;
  geo.computeVertexNormals();
  return geo;
}

/**
 * Creates a curved rectangular strip / hood panel bent along a circular arc in the YZ plane.
 * Local coordinates:
 * - Centered at (0, 0, 0), where local +Z points radially INWARD toward the arc center,
 *   and local -Z points OUTWARD (back of clasp).
 */
function createCurvedClaspStripGeo(
  width: number,
  radialInwardOffset: number,
  halfAngle: number,
  thickness: number,
  ySegments = 20
): THREE.BufferGeometry {
  const geo = new THREE.BoxGeometry(width, 1, thickness, 2, ySegments, 2);
  const pos = geo.attributes.position;

  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const ny = pos.getY(i); // in [-0.5, +0.5]
    const nz = pos.getZ(i); // in [-thickness/2, +thickness/2]

    const angle = ny * 2 * halfAngle;
    // Concentric arc around CLASP_ARC_RADIUS; positive radialInwardOffset moves toward +Z (wrist inside)
    const r = CLASP_ARC_RADIUS - radialInwardOffset - nz;
    const yOut = r * Math.sin(angle);
    const zOut = CLASP_ARC_RADIUS - r * Math.cos(angle);

    // Subtle edge bevel softening on outer (-Z) face
    const edgeFactor = Math.abs(x) / (width * 0.5);
    const zBevel = nz < 0 && edgeFactor > 0.9 ? 0.012 : 0;

    pos.setXYZ(i, x, yOut, zOut + zBevel);
  }

  pos.needsUpdate = true;
  geo.computeVertexNormals();
  return geo;
}

/**
 * Creates a single sculpted curved side wall for the Oysterlock clasp C-channel,
 * concentric with CLASP_ARC_RADIUS so it stays flush with the outer clasp cover.
 */
function createCurvedClaspWallGeo(
  wallThickness: number,
  radialInwardOffset: number,
  halfAngle: number,
  wallHeight: number,
  ySegments = 20
): THREE.BufferGeometry {
  const geo = new THREE.BoxGeometry(wallThickness, 1, wallHeight, 1, ySegments, 2);
  const pos = geo.attributes.position;

  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const ny = pos.getY(i); // [-0.5, +0.5]
    const nz = pos.getZ(i); // [-wallHeight/2, +wallHeight/2]

    const angle = ny * 2 * halfAngle;
    // Slightly tapered wall height toward ends for authentic Oysterlock profile
    const endTaper = 1 - 0.14 * Math.pow(Math.abs(ny * 2), 2);
    const r = CLASP_ARC_RADIUS - radialInwardOffset - nz * endTaper;
    const yOut = r * Math.sin(angle);
    const zOut = CLASP_ARC_RADIUS - r * Math.cos(angle);

    pos.setXYZ(i, x, yOut, zOut);
  }

  pos.needsUpdate = true;
  geo.computeVertexNormals();
  return geo;
}

/**
 * Creates the sculpted raised 3D Rolex Coronet tines & base geometries.
 * Centered in local XY, protruding along -Z (outward from clasp back).
 */
function createCoronetBaseGeo(): THREE.BufferGeometry {
  const shape = new THREE.Shape();
  shape.absellipse(0, 0, 0.115, 0.036, 0, Math.PI * 2, false, 0);
  const hole = new THREE.Path();
  hole.absellipse(0, 0, 0.072, 0.016, 0, Math.PI * 2, true, 0);
  shape.holes.push(hole);

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: 0.022,
    bevelEnabled: true,
    bevelThickness: 0.005,
    bevelSize: 0.004,
    bevelSegments: 2,
    curveSegments: 16,
  });
  geo.translate(0, 0, -0.011);
  return geo;
}

/**
 * Generates an Oyster link placement frame along a YZ wrist curve.
 */
interface LinkFrame {
  index: number;
  side: 1 | -1; // +1 = 12h, -1 = 6h
  position: Vec3;
  rotation: Vec3;
  widthNegY: number;
  widthPosY: number;
  length: number;
  thickness: number;
  hasScrewPin: boolean;
  explodeOffset: Vec3;
  explodeRotation: Vec3;
}

function buildOysterLinkFrames(): LinkFrame[] {
  const frames: LinkFrame[] = [];

  // 12 o'clock wrist curve (6 solid Oyster links)
  // C1 tangent-continuous from 12h SEL tip (y = 2.48, z = -0.18) to clasp +Y end (y = 1.28, z = -4.32)
  const topCurve = new THREE.CubicBezierCurve3(
    new THREE.Vector3(0, 2.48, -0.18),
    new THREE.Vector3(0, 3.46, -0.58),
    new THREE.Vector3(0, 3.24, -3.52),
    new THREE.Vector3(0, 1.28, -4.32)
  );

  // 6 o'clock wrist curve (5 solid Oyster links)
  // C1 tangent-continuous from 6h SEL tip (y = -2.48, z = -0.18) to clasp -Y end (y = -1.72, z = -4.32)
  const bottomCurve = new THREE.CubicBezierCurve3(
    new THREE.Vector3(0, -2.48, -0.18),
    new THREE.Vector3(0, -3.32, -0.58),
    new THREE.Vector3(0, -3.14, -3.56),
    new THREE.Vector3(0, -1.72, -4.32)
  );

  const widthAtSEL = 1.96;
  const widthAtClasp = 1.58;

  const sampleSide = (curve: THREE.CubicBezierCurve3, count: number, side: 1 | -1) => {
    const totalLen = curve.getLength();
    const pitch = totalLen / count;
    const linkLen = pitch * 0.955; // Subtle realistic articulation seam between links

    for (let i = 0; i < count; i++) {
      const uCenter = (i + 0.5) / count;
      const uStart = i / count;
      const uEnd = (i + 1) / count;

      const pt = curve.getPointAt(uCenter);
      const tan = curve.getTangentAt(uCenter).normalize();

      // Outward normal in YZ plane:
      // 12h (+1): tan goes (+Y, -Z) -> (-Y, -Z), outward normal is (0, -tan.z, tan.y)
      // 6h (-1): tan goes (-Y, -Z) -> (+Y, -Z), outward normal is (0, tan.z, -tan.y)
      const ny = side > 0 ? -tan.z : tan.z;
      const nz = side > 0 ? tan.y : -tan.y;
      const rx = Math.atan2(-ny, nz);

      // Taper smoothly from 1.96 at lugs down to 1.58 at clasp
      const wStart = THREE.MathUtils.lerp(widthAtSEL, widthAtClasp, uStart);
      const wEnd = THREE.MathUtils.lerp(widthAtSEL, widthAtClasp, uEnd);
      // Local +Y goes clockwise (12h: toward clasp; 6h: toward SEL)
      const widthNegY = side > 0 ? wStart : wEnd;
      const widthPosY = side > 0 ? wEnd : wStart;

      const thickness = THREE.MathUtils.lerp(0.325, 0.285, uCenter);

      // Explode outward along ±Y with progressive sculptural fan spacing.
      // Catalog explodeOffset for 'oyster-links' is [0, 0, -0.45].
      // Extra offset cancels excessive -Z drift while pushing every link well clear of |y| <= 2.05!
      const yFan = side * (0.95 + i * 0.17);
      const zAdjust = 0.34 - i * 0.055; // Total Z offset: -0.11 down to -0.39
      const rotFan = side * (0.04 + i * 0.028);

      // Authentic Rolex Daytona removable sizing screw pins on lower links
      const hasScrewPin = side > 0 ? i >= 2 : i >= 1;

      frames.push({
        index: i,
        side,
        position: [pt.x, pt.y, pt.z],
        rotation: [rx, 0, 0],
        widthNegY,
        widthPosY,
        length: linkLen,
        thickness,
        hasScrewPin,
        explodeOffset: [0, yFan, zAdjust],
        explodeRotation: [rotFan, 0, 0],
      });
    }
  };

  sampleSide(topCurve, 6, 1);
  sampleSide(bottomCurve, 5, -1);

  return frames;
}

// ============================================================================
// 1. SOLID END-LINKS (SEL) — 12h & 6h
// ============================================================================

const SolidEndLinksPart: React.FC = () => {
  const materials = useMemo(() => getWatchMaterials(), []);

  const geos = useMemo(() => {
    const leftShoulder = createSELShoulderGeo(-1);
    const rightShoulder = createSELShoulderGeo(1);
    const centerHood = createSELCenterGeo();
    const undersideBridge = new THREE.BoxGeometry(1.94, 0.34, 0.075);
    const slotRecess = new THREE.CapsuleGeometry(0.042, 0.14, 6, 10);
    const slotRim = new THREE.BoxGeometry(0.11, 0.23, 0.025);
    const hingeKnuckle = new THREE.CylinderGeometry(0.075, 0.075, 0.82, 16);
    hingeKnuckle.rotateZ(Math.PI * 0.5);

    return {
      leftShoulder,
      rightShoulder,
      centerHood,
      undersideBridge,
      slotRecess,
      slotRim,
      hingeKnuckle,
    };
  }, []);

  useEffect(() => {
    return () => {
      Object.values(geos).forEach((g) => g.dispose());
    };
  }, [geos]);

  const renderSELHalf = (side: 1 | -1) => (
    <ExplodablePart
      key={`sel-${side}`}
      partId="sel-end-links"
      extraOffset={[0, side * 0.88, 0]}
      extraRotation={[side * -0.06, 0, 0]}
    >
      {/* Pure Z-rotation preserves right-handed winding order (determinant +1) for 6h SEL */}
      <group rotation={[0, 0, side > 0 ? 0 : Math.PI]}>
        {/* Brushed Left & Right Outer Shoulders hugging the Ø 40 mm case */}
        <mesh
          geometry={geos.leftShoulder}
          material={materials.whiteGoldBrushed}
          castShadow
          receiveShadow
        />
        <mesh
          geometry={geos.rightShoulder}
          material={materials.whiteGoldBrushed}
          castShadow
          receiveShadow
        />

        {/* Raised Mirror-Polished Center Link Hood */}
        <mesh
          geometry={geos.centerHood}
          material={materials.whiteGoldPolished}
          castShadow
          receiveShadow
        />

        {/* Solid Underside Bridge & Recessed Spring-Bar Tool Access Slots (photo match) */}
        <mesh
          geometry={geos.undersideBridge}
          material={materials.whiteGoldSatin}
          position={[0, 2.16, -0.25]}
          castShadow
          receiveShadow
        />

        {[-0.78, 0.78].map((xSlot) => (
          <group key={xSlot} position={[xSlot, 2.18, -0.295]}>
            {/* Dark recessed spring-bar tool cutout slot */}
            <mesh
              geometry={geos.slotRecess}
              material={materials.blackDialMatte}
              rotation={[0, 0, Math.PI * 0.5]}
              position={[0, 0, -0.004]}
            />
            {/* Chamfered rim framing the cutout */}
            <mesh
              geometry={geos.slotRim}
              material={materials.whiteGoldBrushed}
              position={[0, 0, 0.012]}
            />
          </group>
        ))}

        {/* Articulation Knuckle connecting to First Oyster Link */}
        <mesh
          geometry={geos.hingeKnuckle}
          material={materials.whiteGoldPolished}
          position={[0, 2.46, -0.17]}
        />
      </group>
    </ExplodablePart>
  );

  return (
    <group name="sel-end-links-group">
      {renderSELHalf(1)}
      {renderSELHalf(-1)}
    </group>
  );
};

// ============================================================================
// 2. DOUBLE-FLANGED LUG SPRING BARS — 12h & 6h
// ============================================================================

const SpringBarsPart: React.FC = () => {
  const materials = useMemo(() => getWatchMaterials(), []);

  const geos = useMemo(() => {
    // High-precision cylindrical double-flanged Rolex spring bar oriented along X
    const mainBarrel = new THREE.CylinderGeometry(0.088, 0.088, 1.46, 20);
    mainBarrel.rotateZ(Math.PI * 0.5);

    const flange = new THREE.CylinderGeometry(0.118, 0.118, 0.036, 20);
    flange.rotateZ(Math.PI * 0.5);

    const neckGroove = new THREE.CylinderGeometry(0.072, 0.072, 0.24, 16);
    neckGroove.rotateZ(Math.PI * 0.5);

    const endShoulder = new THREE.CylinderGeometry(0.062, 0.062, 0.12, 16);
    endShoulder.rotateZ(Math.PI * 0.5);

    const endPin = new THREE.CylinderGeometry(0.038, 0.038, 0.13, 14);
    endPin.rotateZ(Math.PI * 0.5);

    const pinTip = new THREE.SphereGeometry(0.038, 12, 10);

    return { mainBarrel, flange, neckGroove, endShoulder, endPin, pinTip };
  }, []);

  useEffect(() => {
    return () => {
      Object.values(geos).forEach((g) => g.dispose());
    };
  }, [geos]);

  const renderSpringBar = (side: 1 | -1) => (
    <ExplodablePart
      key={`spring-bar-${side}`}
      partId="spring-bars"
      basePosition={[0, side * 2.18, -0.14]}
      extraOffset={[0, side * 0.42, 0]}
    >
      <group>
        {/* Main telescopic 2.0 mm tube */}
        <mesh geometry={geos.mainBarrel} material={materials.steelPolished} castShadow />

        {/* Twin double-flange fork engagement collars & stepped lug pins on both ends */}
        {[-1, 1].map((xDir) => (
          <group key={xDir}>
            {/* Inner flange */}
            <mesh
              geometry={geos.flange}
              material={materials.steelPolished}
              position={[xDir * 0.74, 0, 0]}
            />
            {/* Tool fork groove neck */}
            <mesh
              geometry={geos.neckGroove}
              material={materials.whiteGoldBrushed}
              position={[xDir * 0.81, 0, 0]}
            />
            {/* Outer flange */}
            <mesh
              geometry={geos.flange}
              material={materials.steelPolished}
              position={[xDir * 0.85, 0, 0]}
            />
            {/* Stepped shoulder */}
            <mesh
              geometry={geos.endShoulder}
              material={materials.steelPolished}
              position={[xDir * 0.93, 0, 0]}
            />
            {/* Lug bore engagement pin */}
            <mesh
              geometry={geos.endPin}
              material={materials.steelPolished}
              position={[xDir * 1.02, 0, 0]}
            />
            <mesh
              geometry={geos.pinTip}
              material={materials.steelPolished}
              position={[xDir * 1.085, 0, 0]}
            />
          </group>
        ))}
      </group>
    </ExplodablePart>
  );

  return (
    <group name="spring-bars-group">
      {renderSpringBar(1)}
      {renderSpringBar(-1)}
    </group>
  );
};

// ============================================================================
// 3. 3-PIECE ARTICULATED OYSTER BRACELET LINKS (6 Top / 5 Bottom)
// ============================================================================

interface BuiltLinkGeos {
  frame: LinkFrame;
  centerGeo: THREE.BufferGeometry;
  leftOuterGeo: THREE.BufferGeometry;
  rightOuterGeo: THREE.BufferGeometry;
  sideFlankGeo: THREE.BufferGeometry;
  innerPinGeo: THREE.BufferGeometry;
  outerOffsetX: number;
  flankOffsetX: number;
}

const OysterLinksPart: React.FC = () => {
  const materials = useMemo(() => getWatchMaterials(), []);

  const { builtLinks, sharedGeos } = useMemo(() => {
    const frames = buildOysterLinkFrames();

    const screwHeadGeo = new THREE.CylinderGeometry(0.056, 0.056, 0.022, 16);
    screwHeadGeo.rotateZ(Math.PI * 0.5);

    const screwSlotGeo = new THREE.BoxGeometry(0.026, 0.082, 0.016);

    const flushPinGeo = new THREE.CylinderGeometry(0.044, 0.044, 0.014, 14);
    flushPinGeo.rotateZ(Math.PI * 0.5);

    const links: BuiltLinkGeos[] = frames.map((frame) => {
      const seam = 0.014;
      const centerRatio = 0.43;

      const cWNeg = frame.widthNegY * centerRatio;
      const cWPos = frame.widthPosY * centerRatio;

      const oWNeg = (frame.widthNegY - cWNeg) * 0.5 - seam;
      const oWPos = (frame.widthPosY - cWPos) * 0.5 - seam;

      const avgCenterW = (cWNeg + cWPos) * 0.5;
      const avgOuterW = (oWNeg + oWPos) * 0.5;
      const outerOffsetX = avgCenterW * 0.5 + seam + avgOuterW * 0.5;
      const flankOffsetX = (frame.widthNegY + frame.widthPosY) * 0.25 + 0.002;

      // Mirror-polished center link (slightly proud & longer for interlocking look)
      const centerGeo = createTaperedBlockGeo(
        cWNeg,
        cWPos,
        frame.length * 1.03,
        frame.thickness + 0.016,
        0.018,
        0.018,
        0.018
      );

      // Brushed outer links (left & right trapezoidal shoulders)
      const leftOuterGeo = createTaperedBlockGeo(
        oWNeg,
        oWPos,
        frame.length,
        frame.thickness,
        0.016,
        0.016,
        0.012
      );
      const rightOuterGeo = createTaperedBlockGeo(
        oWNeg,
        oWPos,
        frame.length,
        frame.thickness,
        0.016,
        0.016,
        0.012
      );

      // Mirror-polished outer side flank plate (authentic Daytona Ref. 116509 brushed top / polished sides)
      const sideFlankGeo = new THREE.BoxGeometry(
        0.012,
        frame.length * 0.88,
        frame.thickness * 0.72
      );

      // Internal hinge connecting barrel visible between links & during explode
      const innerPinGeo = new THREE.CylinderGeometry(
        0.048,
        0.048,
        Math.min(frame.widthNegY, frame.widthPosY) * 0.94,
        12
      );
      innerPinGeo.rotateZ(Math.PI * 0.5);

      return {
        frame,
        centerGeo,
        leftOuterGeo,
        rightOuterGeo,
        sideFlankGeo,
        innerPinGeo,
        outerOffsetX,
        flankOffsetX,
      };
    });

    return {
      builtLinks: links,
      sharedGeos: { screwHeadGeo, screwSlotGeo, flushPinGeo },
    };
  }, []);

  useEffect(() => {
    return () => {
      builtLinks.forEach((item) => {
        item.centerGeo.dispose();
        item.leftOuterGeo.dispose();
        item.rightOuterGeo.dispose();
        item.sideFlankGeo.dispose();
        item.innerPinGeo.dispose();
      });
      Object.values(sharedGeos).forEach((g) => g.dispose());
    };
  }, [builtLinks, sharedGeos]);

  return (
    <group name="oyster-links-group">
      {builtLinks.map((item) => {
        const { frame } = item;
        const pinY = frame.side > 0 ? frame.length * 0.48 : -frame.length * 0.48;

        return (
          <ExplodablePart
            key={`oyster-link-${frame.side}-${frame.index}`}
            partId="oyster-links"
            basePosition={frame.position}
            baseRotation={frame.rotation}
            extraOffset={frame.explodeOffset}
            extraRotation={frame.explodeRotation}
          >
            <group>
              {/* Mirror-Polished Center Link (PCL) */}
              <mesh
                geometry={item.centerGeo}
                material={materials.whiteGoldPolished}
                castShadow
                receiveShadow
              />

              {/* Satin-Brushed Left Outer Link */}
              <mesh
                geometry={item.leftOuterGeo}
                material={materials.whiteGoldBrushed}
                position={[-item.outerOffsetX, 0, 0]}
                castShadow
                receiveShadow
              />

              {/* Satin-Brushed Right Outer Link */}
              <mesh
                geometry={item.rightOuterGeo}
                material={materials.whiteGoldBrushed}
                position={[item.outerOffsetX, 0, 0]}
                castShadow
                receiveShadow
              />

              {/* Mirror-Polished Outer Flanks + Side Screw Pins */}
              {[-1, 1].map((xSign) => (
                <group key={xSign} position={[xSign * item.flankOffsetX, 0, 0]}>
                  <mesh
                    geometry={item.sideFlankGeo}
                    material={materials.whiteGoldPolished}
                  />
                  {frame.hasScrewPin ? (
                    <group position={[xSign * 0.004, 0, 0]}>
                      {/* Recessed polished stainless/gold link screw head */}
                      <mesh
                        geometry={sharedGeos.screwHeadGeo}
                        material={materials.steelPolished}
                      />
                      {/* Crisp screwdriver slot */}
                      <mesh
                        geometry={sharedGeos.screwSlotGeo}
                        material={materials.blackDialMatte}
                        position={[xSign * 0.006, 0, 0]}
                      />
                    </group>
                  ) : (
                    <mesh
                      geometry={sharedGeos.flushPinGeo}
                      material={materials.steelPolished}
                      position={[xSign * 0.003, 0, 0]}
                    />
                  )}
                </group>
              ))}

              {/* Articulating Interlink Hinge Barrel */}
              <mesh
                geometry={item.innerPinGeo}
                material={materials.steelPolished}
                position={[0, pinY, -0.015]}
              />
            </group>
          </ExplodablePart>
        );
      })}
    </group>
  );
};

// ============================================================================
// 4. FOLDING OYSTERLOCK SAFETY CLASP (With 3D Coronet & Articulating Flip-Lock)
// ============================================================================

const OysterlockClaspPart: React.FC = () => {
  const materials = useMemo(() => getWatchMaterials(), []);
  const flipLockRef = useRef<THREE.Group>(null);
  const upperBladeRef = useRef<THREE.Group>(null);
  const lowerBladeRef = useRef<THREE.Group>(null);

  const geos = useMemo(() => {
    const outerWidth = 1.72;
    const centerStripeW = 0.68;
    const shoulderW = (outerWidth - centerStripeW) * 0.5 - 0.015;

    // Curved clasp cover brushed shoulders + mirror-polished center racing stripe (concentric)
    const shoulderStrip = createCurvedClaspStripGeo(
      shoulderW,
      0.0,
      CLASP_HALF_ANGLE,
      0.085,
      22
    );
    const centerStripe = createCurvedClaspStripGeo(
      centerStripeW,
      -0.012,
      CLASP_HALF_ANGLE * 1.01,
      0.092,
      22
    );

    // Sculpted C-channel mirror-polished side walls extending inward (+Z) from outer cover
    const sideWall = createCurvedClaspWallGeo(
      0.075,
      0.14,
      CLASP_HALF_ANGLE,
      0.32,
      22
    );

    // Inner backing floor plate seated directly behind outer cover
    const innerCeiling = createCurvedClaspStripGeo(
      outerWidth - 0.14,
      0.055,
      CLASP_HALF_ANGLE * 0.94,
      0.04,
      16
    );

    // End hinge pins joining bracelet links
    const endPin = new THREE.CylinderGeometry(0.052, 0.052, 1.62, 14);
    endPin.rotateZ(Math.PI * 0.5);

    // Hinged Oysterlock safety flip-lock catch (at +Y end of clasp)
    const flipLockBody = createTaperedBlockGeo(1.66, 1.72, 0.68, 0.11, 0.018, 0.016, 0.014);
    const flipLockCenter = createTaperedBlockGeo(0.68, 0.70, 0.70, 0.125, 0.016, 0.016, 0.018);
    const flipLockSideTab = new THREE.BoxGeometry(0.07, 0.58, 0.24);
    const flipLockHingePin = new THREE.CylinderGeometry(0.036, 0.036, 1.78, 12);
    flipLockHingePin.rotateZ(Math.PI * 0.5);

    // Raised 3D Rolex Coronet emblem on safety catch
    const coronetBase = createCoronetBaseGeo();
    const coronetTine = new THREE.CylinderGeometry(0.009, 0.018, 0.17, 10);
    const coronetPearl = new THREE.SphereGeometry(0.022, 12, 10);

    // Internal folding twin deployant blades (polished solid gold)
    const upperBlade = createTaperedBlockGeo(1.32, 1.38, 2.38, 0.072, 0.012, 0.012, 0.025);
    const lowerBlade = createTaperedBlockGeo(1.22, 1.28, 2.24, 0.065, 0.012, 0.012, 0.02);
    const bladeMedallion = new THREE.BoxGeometry(0.76, 0.92, 0.024);
    const bladeLatchHook = new THREE.BoxGeometry(0.46, 0.16, 0.14);
    const bladePivotBar = new THREE.CylinderGeometry(0.046, 0.046, 1.44, 14);
    bladePivotBar.rotateZ(Math.PI * 0.5);

    return {
      shoulderStrip,
      centerStripe,
      sideWall,
      innerCeiling,
      endPin,
      flipLockBody,
      flipLockCenter,
      flipLockSideTab,
      flipLockHingePin,
      coronetBase,
      coronetTine,
      coronetPearl,
      upperBlade,
      lowerBlade,
      bladeMedallion,
      bladeLatchHook,
      bladePivotBar,
    };
  }, []);

  useEffect(() => {
    return () => {
      Object.values(geos).forEach((g) => g.dispose());
    };
  }, [geos]);

  // Synchronize flip-lock catch & deployant blade opening on initial mount (for ?explode=1)
  useEffect(() => {
    const exp = useWatchStore.getState().explode;
    if (flipLockRef.current) {
      // Positive X-rotation swings the -Y flip-lock flap outward toward -Z (open!)
      flipLockRef.current.rotation.x = 0.78 * exp;
    }
    if (upperBladeRef.current) {
      // Positive X-rotation opens the +Y blade inward toward +Z out of the C-channel
      upperBladeRef.current.rotation.x = 0.36 * exp;
    }
    if (lowerBladeRef.current) {
      // Negative X-rotation opens the -Y blade further toward +Z (Z-fold deployant)
      lowerBladeRef.current.rotation.x = -0.44 * exp;
    }
  }, []);

  // Live smooth articulation of Oysterlock flip-lock & deployant blades during explode
  useFrame((_, delta) => {
    const { explode, deterministicTime } = useWatchStore.getState();
    const targetFlip = 0.78 * explode; // Safety catch pivots visibly open ~45° outward
    const targetUpper = 0.36 * explode; // Upper deployant blade hinges open
    const targetLower = -0.44 * explode; // Lower deployant blade unfolds counter-wise

    if (deterministicTime !== null) {
      if (flipLockRef.current) flipLockRef.current.rotation.x = targetFlip;
      if (upperBladeRef.current) upperBladeRef.current.rotation.x = targetUpper;
      if (lowerBladeRef.current) lowerBladeRef.current.rotation.x = targetLower;
      return;
    }

    const alpha = 1 - Math.exp(-8.0 * Math.min(delta, 0.05));
    if (flipLockRef.current) {
      flipLockRef.current.rotation.x += (targetFlip - flipLockRef.current.rotation.x) * alpha;
    }
    if (upperBladeRef.current) {
      upperBladeRef.current.rotation.x += (targetUpper - upperBladeRef.current.rotation.x) * alpha;
    }
    if (lowerBladeRef.current) {
      lowerBladeRef.current.rotation.x += (targetLower - lowerBladeRef.current.rotation.x) * alpha;
    }
  });

  // 5 Rolex Coronet tines layout (angle in XY, length scale, x offset at base)
  const coronetTines = [
    { x: -0.088, rotZ: 0.34, lenScale: 0.86, tipX: -0.148, tipY: 0.152 },
    { x: -0.044, rotZ: 0.16, lenScale: 0.98, tipX: -0.072, tipY: 0.194 },
    { x: 0.0, rotZ: 0.0, lenScale: 1.08, tipX: 0.0, tipY: 0.214 },
    { x: 0.044, rotZ: -0.16, lenScale: 0.98, tipX: 0.072, tipY: 0.194 },
    { x: 0.088, rotZ: -0.34, lenScale: 0.86, tipX: 0.148, tipY: 0.152 },
  ];

  // Hinge coordinate for flip-lock at +Y end of clasp arc
  const flipHingeAngle = CLASP_HALF_ANGLE * 0.72;
  const flipHingeY = CLASP_ARC_RADIUS * Math.sin(flipHingeAngle);
  const flipHingeZ = CLASP_ARC_RADIUS * (1 - Math.cos(flipHingeAngle)) - 0.04;

  // End pin coordinates at ±Y ends of clasp cover
  const endY = CLASP_ARC_RADIUS * Math.sin(CLASP_HALF_ANGLE * 0.96);
  const endZ = CLASP_ARC_RADIUS * (1 - Math.cos(CLASP_HALF_ANGLE * 0.96)) + 0.18;

  // Explode placement:
  // Catalog explodeOffset = [0, -1.75, -2.2].
  // With extraOffset = [0, -1.68, 1.48], total offset = [0, -3.43, -0.72].
  // Exploded clasp center = (0, -3.65, -5.37) -> top edge at y ≈ -2.10, cleanly BELOW caseback (y >= -1.77)!
  return (
    <ExplodablePart
      partId="oysterlock-clasp"
      basePosition={[0, CLASP_CENTER_Y, CLASP_CENTER_Z]}
      extraOffset={[0, -1.68, 1.48]}
      extraRotation={[0.24, 0, 0]}
    >
      <group name="oysterlock-clasp-root">
        {/* === SCULPTED CURVED OUTER CLASP COVER === */}
        {/* Satin-brushed left & right shoulders */}
        <mesh
          geometry={geos.shoulderStrip}
          material={materials.whiteGoldBrushed}
          position={[-0.605, 0, 0]}
          castShadow
          receiveShadow
        />
        <mesh
          geometry={geos.shoulderStrip}
          material={materials.whiteGoldBrushed}
          position={[0.605, 0, 0]}
          castShadow
          receiveShadow
        />

        {/* Continuous mirror-polished center racing stripe */}
        <mesh
          geometry={geos.centerStripe}
          material={materials.whiteGoldPolished}
          castShadow
          receiveShadow
        />

        {/* Mirror-polished curved C-channel outer side walls */}
        <mesh
          geometry={geos.sideWall}
          material={materials.whiteGoldPolished}
          position={[-0.822, 0, 0]}
          castShadow
          receiveShadow
        />
        <mesh
          geometry={geos.sideWall}
          material={materials.whiteGoldPolished}
          position={[0.822, 0, 0]}
          castShadow
          receiveShadow
        />

        {/* Underside structural ceiling */}
        <mesh geometry={geos.innerCeiling} material={materials.whiteGoldSatin} />

        {/* End articulation hinge bars connecting to 12h & 6h Oyster links */}
        <mesh
          geometry={geos.endPin}
          material={materials.steelPolished}
          position={[0, endY, endZ]}
        />
        <mesh
          geometry={geos.endPin}
          material={materials.steelPolished}
          position={[0, -endY, endZ]}
        />

        {/* === HINGED OYSTERLOCK SAFETY FLIP-LOCK CATCH + RAISED 3D CORONET === */}
        <group position={[0, flipHingeY, flipHingeZ]} rotation={[flipHingeAngle, 0, 0]}>
          <mesh geometry={geos.flipLockHingePin} material={materials.steelPolished} />
          <group ref={flipLockRef}>
            <group position={[0, -0.32, -0.06]}>
              {/* Brushed safety catch flap */}
              <mesh
                geometry={geos.flipLockBody}
                material={materials.whiteGoldBrushed}
                castShadow
                receiveShadow
              />
              {/* Polished center stripe continuing onto flip-lock */}
              <mesh
                geometry={geos.flipLockCenter}
                material={materials.whiteGoldPolished}
                castShadow
              />
              {/* Left & right ergonomic finger-lift lips */}
              <mesh
                geometry={geos.flipLockSideTab}
                material={materials.whiteGoldPolished}
                position={[-0.84, 0.02, 0.09]}
              />
              <mesh
                geometry={geos.flipLockSideTab}
                material={materials.whiteGoldPolished}
                position={[0.84, 0.02, 0.09]}
              />

              {/* Raised 3D 5-Pointed Rolex Coronet Emblem */}
              <group position={[0, -0.08, -0.075]}>
                <mesh
                  geometry={geos.coronetBase}
                  material={materials.whiteGoldPolished}
                  castShadow
                />
                {coronetTines.map((tine, idx) => (
                  <group key={idx}>
                    <mesh
                      geometry={geos.coronetTine}
                      material={materials.whiteGoldPolished}
                      position={[tine.x + (tine.tipX - tine.x) * 0.45, tine.tipY * 0.5, 0]}
                      rotation={[0, 0, tine.rotZ]}
                      scale={[1, tine.lenScale, 1]}
                    />
                    <mesh
                      geometry={geos.coronetPearl}
                      material={materials.whiteGoldPolished}
                      position={[tine.tipX, tine.tipY, -0.004]}
                    />
                  </group>
                ))}
              </group>
            </group>
          </group>
        </group>

        {/* === INTERNAL FOLDING TWIN DEPLOYANT BLADES === */}
        {/* Upper folding deployant blade hinged near -Y end */}
        <group position={[0, -1.16, 0.34]}>
          <mesh geometry={geos.bladePivotBar} material={materials.steelPolished} />
          <group ref={upperBladeRef}>
            <mesh
              geometry={geos.upperBlade}
              material={materials.whiteGoldPolished}
              position={[0, 1.15, -0.02]}
              castShadow
            />
            {/* Brushed Rolex hallmark center plaque on deployant blade */}
            <mesh
              geometry={geos.bladeMedallion}
              material={materials.whiteGoldSatin}
              position={[0, 1.15, 0.025]}
            />
            {/* Spring-loaded snap latch hook at free tip */}
            <mesh
              geometry={geos.bladeLatchHook}
              material={materials.steelPolished}
              position={[0, 2.26, -0.08]}
            />
          </group>
        </group>

        {/* Lower folding deployant blade hinged near +Y end */}
        <group position={[0, 1.12, 0.43]}>
          <mesh geometry={geos.bladePivotBar} material={materials.steelPolished} />
          <group ref={lowerBladeRef}>
            <mesh
              geometry={geos.lowerBlade}
              material={materials.whiteGoldPolished}
              position={[0, -1.08, 0.03]}
              castShadow
            />
          </group>
        </group>
      </group>
    </ExplodablePart>
  );
};

// ============================================================================
// 5. EASYLINK 5 MM COMFORT EXTENSION LINK (Unfolds & Extends on Explode)
// ============================================================================

const EasylinkExtensionPart: React.FC = () => {
  const materials = useMemo(() => getWatchMaterials(), []);
  const foldYokeRef = useRef<THREE.Group>(null);
  const halfLinkRef = useRef<THREE.Group>(null);

  const geos = useMemo(() => {
    // Solid 18k white gold Easylink 5 mm folding half-link (3-piece matching bracelet)
    const centerBar = createTaperedBlockGeo(0.64, 0.65, 0.50, 0.255, 0.015, 0.015, 0.012);
    const outerBar = createTaperedBlockGeo(0.41, 0.42, 0.48, 0.24, 0.014, 0.014, 0.01);

    // Concealed folding U-shaped comfort-extension toggle yoke
    const yokeArm = new THREE.BoxGeometry(0.11, 0.54, 0.085);
    const yokeCrossbar = new THREE.CylinderGeometry(0.044, 0.044, 1.38, 14);
    yokeCrossbar.rotateZ(Math.PI * 0.5);

    const springPin = new THREE.CylinderGeometry(0.036, 0.036, 1.48, 12);
    springPin.rotateZ(Math.PI * 0.5);

    const detentNotch = new THREE.CylinderGeometry(0.056, 0.056, 0.14, 12);
    detentNotch.rotateZ(Math.PI * 0.5);

    return { centerBar, outerBar, yokeArm, yokeCrossbar, springPin, detentNotch };
  }, []);

  useEffect(() => {
    return () => {
      Object.values(geos).forEach((g) => g.dispose());
    };
  }, [geos]);

  // Synchronize initial unfold state for deterministic URL screenshots (?explode=1)
  useEffect(() => {
    const exp = useWatchStore.getState().explode;
    if (foldYokeRef.current) {
      foldYokeRef.current.rotation.x = Math.PI * 0.78 * exp;
    }
    if (halfLinkRef.current) {
      // Extends outward by 0.54 units (>5.0 mm!) when unfolded
      halfLinkRef.current.position.y = -0.54 * exp;
      halfLinkRef.current.position.z = -0.14 * exp;
    }
  }, []);

  useFrame((_, delta) => {
    const { explode, deterministicTime } = useWatchStore.getState();
    const targetFold = Math.PI * 0.78 * explode;
    const targetSlideY = -0.54 * explode; // +5.4 mm visible tool-free extension
    const targetSlideZ = -0.14 * explode;

    if (deterministicTime !== null) {
      if (foldYokeRef.current) foldYokeRef.current.rotation.x = targetFold;
      if (halfLinkRef.current) {
        halfLinkRef.current.position.y = targetSlideY;
        halfLinkRef.current.position.z = targetSlideZ;
      }
      return;
    }

    const alpha = 1 - Math.exp(-8.0 * Math.min(delta, 0.05));
    if (foldYokeRef.current) {
      foldYokeRef.current.rotation.x += (targetFold - foldYokeRef.current.rotation.x) * alpha;
    }
    if (halfLinkRef.current) {
      halfLinkRef.current.position.y += (targetSlideY - halfLinkRef.current.position.y) * alpha;
      halfLinkRef.current.position.z += (targetSlideZ - halfLinkRef.current.position.z) * alpha;
    }
  });

  // Nestled cleanly inside the -Y tail end of the Oysterlock clasp when assembled:
  // Clasp -Y end sits at y ≈ -1.72, z ≈ -4.32.
  // Catalog explodeOffset = [0, -2.35, -2.75].
  // With extraOffset = [0, -1.45, 1.90], total offset = [0, -3.80, -0.85].
  // Exploded anchor sits at (0, -5.20, -5.13) right off the exploded clasp tail,
  // with the half-link unfolding & sliding outward by +5.4 mm!
  const tailAngle = -CLASP_HALF_ANGLE * 0.82;
  const innerArcR = CLASP_ARC_RADIUS - 0.16;
  const restY = CLASP_CENTER_Y + innerArcR * Math.sin(tailAngle);
  const restZ = CLASP_ARC_CENTER_Z - innerArcR * Math.cos(tailAngle);

  return (
    <ExplodablePart
      partId="easylink-extension"
      basePosition={[0, restY, restZ]}
      baseRotation={[tailAngle, 0, 0]}
      extraOffset={[0, -1.45, 1.90]}
      extraRotation={[0.24, 0, 0]}
    >
      <group name="easylink-extension-root">
        {/* Anchor spring bar seated in clasp micro-adjustment holes */}
        <mesh geometry={geos.springPin} material={materials.steelPolished} />

        {/* Folding Comfort-Extension Yoke (pivots open during explode) */}
        <group ref={foldYokeRef}>
          <mesh
            geometry={geos.yokeArm}
            material={materials.whiteGoldPolished}
            position={[-0.62, 0.25, 0.03]}
            castShadow
          />
          <mesh
            geometry={geos.yokeArm}
            material={materials.whiteGoldPolished}
            position={[0.62, 0.25, 0.03]}
            castShadow
          />
          <mesh
            geometry={geos.yokeCrossbar}
            material={materials.steelPolished}
            position={[0, 0.50, 0.03]}
          />
          {/* Snap-detent locking collars */}
          <mesh
            geometry={geos.detentNotch}
            material={materials.steelPolished}
            position={[-0.62, 0.0, 0.0]}
          />
          <mesh
            geometry={geos.detentNotch}
            material={materials.steelPolished}
            position={[0.62, 0.0, 0.0]}
          />
        </group>

        {/* Extending 5 mm Solid 3-Piece Half-Link */}
        <group ref={halfLinkRef}>
          {/* Mirror-polished center bar */}
          <mesh
            geometry={geos.centerBar}
            material={materials.whiteGoldPolished}
            position={[0, -0.05, -0.02]}
            castShadow
            receiveShadow
          />
          {/* Satin-brushed left & right outer half-link bars */}
          <mesh
            geometry={geos.outerBar}
            material={materials.whiteGoldBrushed}
            position={[-0.545, -0.05, -0.02]}
            castShadow
            receiveShadow
          />
          <mesh
            geometry={geos.outerBar}
            material={materials.whiteGoldBrushed}
            position={[0.545, -0.05, -0.02]}
            castShadow
            receiveShadow
          />
          {/* Connecting micro-pin */}
          <mesh
            geometry={geos.springPin}
            material={materials.steelPolished}
            position={[0, -0.26, -0.02]}
          />
        </group>
      </group>
    </ExplodablePart>
  );
};

// ============================================================================
// MAIN BRACELET ASSEMBLY EXPORT
// ============================================================================

export const BraceletAssembly: React.FC = () => {
  return (
    <group name="bracelet-assembly">
      <SolidEndLinksPart />
      <SpringBarsPart />
      <OysterLinksPart />
      <OysterlockClaspPart />
      <EasylinkExtensionPart />
    </group>
  );
};

export default BraceletAssembly;
