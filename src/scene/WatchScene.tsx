import React, { Suspense, useEffect, useRef } from 'react';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { Html, OrbitControls } from '@react-three/drei';
import * as THREE from 'three';
import { getPartById, getPresetById } from '../data/partsCatalog';
import { useWatchStore } from '../store/watchStore';
import { updateLumeMaterials } from './materials';
import { StudioEnvironment } from './StudioEnvironment';
import { ExteriorAssembly } from './assemblies/ExteriorAssembly';
import { DialAssembly } from './assemblies/DialAssembly';
import { MovementAssembly } from './assemblies/MovementAssembly';
import { BraceletAssembly } from './assemblies/BraceletAssembly';
import type { PartId, Vec3 } from '../types/watch';

function lerpVec3(a: Vec3, b: Vec3, t: number, out: THREE.Vector3): THREE.Vector3 {
  const k = THREE.MathUtils.clamp(t, 0, 1);
  return out.set(
    a[0] + (b[0] - a[0]) * k,
    a[1] + (b[1] - a[1]) * k,
    a[2] + (b[2] - a[2]) * k
  );
}

/**
 * Syncs Chromalight materials and advances the chronograph timer cleanly inside the R3F loop.
 * Respects `deterministicTime` when `?t=` is supplied for repeatable visual verification.
 */
const SimulationController: React.FC = () => {
  const { gl } = useThree();
  const lumeMode = useWatchStore((s) => s.lumeMode);

  useEffect(() => {
    updateLumeMaterials(lumeMode);
  }, [lumeMode]);

  useFrame((_, delta) => {
    const state = useWatchStore.getState();

    // Smoothly tune exposure between studio daylight and Chromalight night mode
    const targetExposure = state.lumeMode ? 1.05 : 1.15;
    if (state.deterministicTime !== null) {
      gl.toneMappingExposure = targetExposure;
    } else {
      const alpha = 1 - Math.exp(-5 * Math.min(delta, 0.05));
      gl.toneMappingExposure += (targetExposure - gl.toneMappingExposure) * alpha;
    }

    // Advance mechanical chronograph timer only in live mode
    if (state.deterministicTime === null && state.chronoRunning) {
      state.tickChrono(Math.min(delta, 0.1));
    }
  });

  return null;
};

/**
 * OrbitControls + smooth camera transitions on preset/part selection or explicit camera focus.
 * Immediately yields control to the user on any pointer drag or scroll (`onStart`).
 */
const CameraController: React.FC = () => {
  const { camera } = useThree();
  const controlsRef = useRef<React.ComponentRef<typeof OrbitControls>>(null);

  const activePreset = useWatchStore((s) => s.activePreset);
  const selectedPartId = useWatchStore((s) => s.selectedPartId);
  const cameraVersion = useWatchStore((s) => s.cameraVersion);
  const autoRotate = useWatchStore((s) => s.autoRotate);

  const isTransitioningRef = useRef<boolean>(false);
  const hasInitializedRef = useRef<boolean>(false);
  const desiredPosRef = useRef<THREE.Vector3>(new THREE.Vector3(4.2, 2.2, 6.8));
  const desiredTargetRef = useRef<THREE.Vector3>(new THREE.Vector3(0, 0, -0.25));

  useEffect(() => {
    const state = useWatchStore.getState();
    const t = state.targetExplode;

    const part = selectedPartId ? getPartById(selectedPartId) : undefined;
    if (part) {
      lerpVec3(part.cameraPosition, part.explodedCameraPosition, t, desiredPosRef.current);
      lerpVec3(part.cameraTarget, part.explodedCameraTarget, t, desiredTargetRef.current);
    } else {
      const preset = getPresetById(activePreset);
      // On default overview at explode = 0 before any interaction, honor the crisp hero framing
      if (!hasInitializedRef.current && activePreset === 'overview' && t < 0.01) {
        desiredPosRef.current.set(4.2, 2.2, 6.8);
        desiredTargetRef.current.set(0, 0, -0.25);
      } else {
        lerpVec3(preset.cameraPosition, preset.explodedCameraPosition, t, desiredPosRef.current);
        lerpVec3(preset.cameraTarget, preset.explodedCameraTarget, t, desiredTargetRef.current);
      }
    }

    const controls = controlsRef.current;
    const shouldSnap =
      state.deterministicTime !== null ||
      (!hasInitializedRef.current &&
        (activePreset !== 'overview' || selectedPartId !== null || t > 0.01));

    if (!hasInitializedRef.current) {
      hasInitializedRef.current = true;
      if (shouldSnap) {
        camera.position.copy(desiredPosRef.current);
        if (controls) {
          controls.target.copy(desiredTargetRef.current);
          controls.update();
        } else {
          camera.lookAt(desiredTargetRef.current);
        }
        isTransitioningRef.current = false;
        return;
      }
      // Align initial target gently
      if (controls) {
        controls.target.copy(desiredTargetRef.current);
        controls.update();
      }
      return;
    }

    if (state.deterministicTime !== null) {
      camera.position.copy(desiredPosRef.current);
      if (controls) {
        controls.target.copy(desiredTargetRef.current);
        controls.update();
      }
      isTransitioningRef.current = false;
      return;
    }

    isTransitioningRef.current = true;
  }, [activePreset, selectedPartId, cameraVersion, camera]);

  useFrame((_, delta) => {
    const controls = controlsRef.current;
    if (!controls || !isTransitioningRef.current) return;

    const alpha = 1 - Math.exp(-5 * Math.min(delta, 0.05));
    camera.position.lerp(desiredPosRef.current, alpha);
    controls.target.lerp(desiredTargetRef.current, alpha);
    controls.update();

    const posDist = camera.position.distanceTo(desiredPosRef.current);
    const targetDist = controls.target.distanceTo(desiredTargetRef.current);
    if (posDist < 0.015 && targetDist < 0.015) {
      camera.position.copy(desiredPosRef.current);
      controls.target.copy(desiredTargetRef.current);
      controls.update();
      isTransitioningRef.current = false;
    }
  });

  const handleControlStart = () => {
    // Yield camera transition immediately on any user orbit, zoom, or pan gesture
    isTransitioningRef.current = false;
  };

  return (
    <OrbitControls
      ref={controlsRef}
      makeDefault
      enableDamping
      dampingFactor={0.06}
      rotateSpeed={0.78}
      zoomSpeed={0.85}
      panSpeed={0.7}
      minDistance={2.2}
      maxDistance={18}
      autoRotate={autoRotate}
      autoRotateSpeed={0.9}
      onStart={handleControlStart}
    />
  );
};

interface HeroAnnotationDef {
  partId: PartId;
  label: string;
  anchor: Vec3;
}

const HERO_ANNOTATIONS: HeroAnnotationDef[] = [
  { partId: 'sapphire-crystal', label: 'Sapphire Crystal', anchor: [-1.45, 1.05, 0.56] },
  { partId: 'tachymeter-bezel', label: '18k WG Tachymeter', anchor: [1.65, 1.25, 0.48] },
  { partId: 'dial-plate', label: 'Black Racing Dial', anchor: [-1.52, -0.85, 0.25] },
  { partId: 'cal4130-parachrom-hairspring', label: 'Blue Parachrom', anchor: [0.65, 1.15, -0.14] },
  { partId: 'cal4130-column-wheel', label: '8-Pillar Column Wheel', anchor: [1.15, -0.75, -0.16] },
  { partId: 'cal4130-perpetual-rotor', label: 'Perpetual Rotor', anchor: [-1.35, 0.95, -0.36] },
];

/**
 * Optional floating horology callout pins along exploded hero layers.
 * Hidden by default (`showAnnotations = false`) to keep the studio canvas pristine.
 */
const HeroAnnotations: React.FC = () => {
  const showAnnotations = useWatchStore((s) => s.showAnnotations);
  const explode = useWatchStore((s) => s.explode);
  const selectedPartId = useWatchStore((s) => s.selectedPartId);
  const selectPart = useWatchStore((s) => s.selectPart);

  if (!showAnnotations || explode <= 0.25) {
    return null;
  }

  return (
    <group name="hero-annotations">
      {HERO_ANNOTATIONS.map((item) => {
        const meta = getPartById(item.partId);
        if (!meta) return null;
        const pos: Vec3 = [
          item.anchor[0] + meta.explodeOffset[0] * explode,
          item.anchor[1] + meta.explodeOffset[1] * explode,
          item.anchor[2] + meta.explodeOffset[2] * explode,
        ];
        const isActive = selectedPartId === item.partId;

        return (
          <Html
            key={item.partId}
            position={pos}
            center
            zIndexRange={[10, 0]}
            style={{ pointerEvents: 'auto' }}
          >
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                selectPart(item.partId);
              }}
              className={`group flex items-center gap-1.5 whitespace-nowrap rounded-full border px-2.5 py-1 text-[10px] font-medium tracking-[0.12em] uppercase backdrop-blur-md transition-all duration-200 ${
                isActive
                  ? 'border-[#c9a86a]/80 bg-[#141720]/90 text-[#f5e7c8] shadow-[0_0_16px_rgba(201,168,106,0.28)]'
                  : 'border-white/15 bg-[#090b10]/75 text-[#d7d4cc] hover:border-[#c9a86a]/60 hover:bg-[#12151e]/90 hover:text-white'
              }`}
            >
              <span
                className={`h-1.5 w-1.5 rounded-full transition-colors ${
                  isActive ? 'bg-[#c9a86a]' : 'bg-[#c81d25] group-hover:bg-[#c9a86a]'
                }`}
              />
              {item.label}
            </button>
          </Html>
        );
      })}
    </group>
  );
};

export const WatchScene: React.FC = () => {
  const handlePointerMissed = () => {
    const state = useWatchStore.getState();
    if (state.selectedPartId !== null) {
      state.selectPart(null);
    }
  };

  return (
    <Canvas
      dpr={[1, 2]}
      shadows
      gl={{
        antialias: true,
        powerPreference: 'high-performance',
        toneMapping: THREE.ACESFilmicToneMapping,
        toneMappingExposure: 1.15,
      }}
      camera={{ position: [4.2, 2.2, 6.8], fov: 36, near: 0.1, far: 100 }}
      onPointerMissed={handlePointerMissed}
      className="h-full w-full touch-none"
    >
      <Suspense fallback={null}>
        <StudioEnvironment />
        <SimulationController />
        <CameraController />

        {/* Anchored Watch Root Group matching strict partsCatalog coordinate system */}
        <group name="rolex-daytona-116509-root">
          <ExteriorAssembly />
          <DialAssembly />
          <MovementAssembly />
          <BraceletAssembly />
          <HeroAnnotations />
        </group>
      </Suspense>
    </Canvas>
  );
};

export default WatchScene;
