import React, { useEffect, useMemo, useRef } from 'react';
import { ThreeEvent, useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { PARTS_BY_ID } from '../data/partsCatalog';
import { useWatchStore } from '../store/watchStore';
import type { PartId, Vec3 } from '../types/watch';

export interface ExplodablePartProps {
  partId: PartId;
  children: React.ReactNode;
  /** Additional explode offset added to catalog explodeOffset (e.g. for top/bottom bracelet halves) */
  extraOffset?: Vec3;
  /** Additional Euler rotation [rx, ry, rz] applied linearly with explode */
  extraRotation?: Vec3;
  /** Rest position when explode = 0 */
  basePosition?: Vec3;
  /** Rest Euler rotation when explode = 0 */
  baseRotation?: Vec3;
  /** Custom click handler (e.g. interactive chronograph pushers) */
  onClickOverride?: (event: ThreeEvent<MouseEvent>) => void;
  /** If true, clicking with onClickOverride does not select the part in the inspector */
  preventSelect?: boolean;
  /** Disable pointer hover/click handling on this wrapper */
  disablePointer?: boolean;
  /** Exponential damping speed (default 8.0) */
  damping?: number;
}

const ZERO_VEC3: Vec3 = [0, 0, 0];

export const ExplodablePart: React.FC<ExplodablePartProps> = ({
  partId,
  children,
  extraOffset = ZERO_VEC3,
  extraRotation = ZERO_VEC3,
  basePosition = ZERO_VEC3,
  baseRotation = ZERO_VEC3,
  onClickOverride,
  preventSelect = false,
  disablePointer = false,
  damping = 8.0,
}) => {
  const groupRef = useRef<THREE.Group>(null);
  const meta = PARTS_BY_ID[partId];

  const totalOffset = useMemo<Vec3>(
    () => [
      (meta?.explodeOffset[0] ?? 0) + extraOffset[0],
      (meta?.explodeOffset[1] ?? 0) + extraOffset[1],
      (meta?.explodeOffset[2] ?? 0) + extraOffset[2],
    ],
    [meta, extraOffset[0], extraOffset[1], extraOffset[2]]
  );

  const totalRotOffset = useMemo<Vec3>(
    () => [
      (meta?.explodeRotation?.[0] ?? 0) + extraRotation[0],
      (meta?.explodeRotation?.[1] ?? 0) + extraRotation[1],
      (meta?.explodeRotation?.[2] ?? 0) + extraRotation[2],
    ],
    [meta, extraRotation[0], extraRotation[1], extraRotation[2]]
  );

  // Compute exact initial transform so deterministic URL screenshots (?explode=1) start in place
  const initialTransform = useMemo(() => {
    const initialExplode = useWatchStore.getState().explode;
    return {
      position: [
        basePosition[0] + totalOffset[0] * initialExplode,
        basePosition[1] + totalOffset[1] * initialExplode,
        basePosition[2] + totalOffset[2] * initialExplode,
      ] as Vec3,
      rotation: [
        baseRotation[0] + totalRotOffset[0] * initialExplode,
        baseRotation[1] + totalRotOffset[1] * initialExplode,
        baseRotation[2] + totalRotOffset[2] * initialExplode,
      ] as Vec3,
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Pre-allocated direction vector for subtle exploded hover/selection lift
  const liftDir = useMemo(() => {
    const v = new THREE.Vector3(totalOffset[0], totalOffset[1], totalOffset[2]);
    if (v.lengthSq() > 0.0001) {
      v.normalize();
    } else {
      v.set(0, 0, 1);
    }
    return v;
  }, [totalOffset]);

  // Reset cursor on unmount if this part was hovered
  useEffect(() => {
    return () => {
      const state = useWatchStore.getState();
      if (state.hoveredPartId === partId) {
        state.setHoveredPart(null);
        if (typeof document !== 'undefined') {
          document.body.style.cursor = 'auto';
        }
      }
    };
  }, [partId]);

  useFrame((_, delta) => {
    const group = groupRef.current;
    if (!group) return;

    const { explode, hoveredPartId, selectedPartId, deterministicTime } = useWatchStore.getState();

    const isHovered = hoveredPartId === partId;
    const isSelected = selectedPartId === partId;

    // Subtle micro-lift only when dispersed so assembled fits stay hermetically flush
    const liftAmount =
      explode > 0.08 ? (isSelected ? 0.055 : isHovered ? 0.032 : 0) : 0;

    const targetX = basePosition[0] + totalOffset[0] * explode + liftDir.x * liftAmount;
    const targetY = basePosition[1] + totalOffset[1] * explode + liftDir.y * liftAmount;
    const targetZ = basePosition[2] + totalOffset[2] * explode + liftDir.z * liftAmount;

    const targetRx = baseRotation[0] + totalRotOffset[0] * explode;
    const targetRy = baseRotation[1] + totalRotOffset[1] * explode;
    const targetRz = baseRotation[2] + totalRotOffset[2] * explode;

    // Micro scale emphasis when hovered or selected
    const targetScale = isSelected ? 1.012 : isHovered ? 1.006 : 1.0;

    if (deterministicTime !== null) {
      group.position.set(targetX, targetY, targetZ);
      group.rotation.set(targetRx, targetRy, targetRz);
      group.scale.setScalar(targetScale);
      return;
    }

    const alpha = 1 - Math.exp(-damping * Math.min(delta, 0.05));

    group.position.x += (targetX - group.position.x) * alpha;
    group.position.y += (targetY - group.position.y) * alpha;
    group.position.z += (targetZ - group.position.z) * alpha;

    group.rotation.x += (targetRx - group.rotation.x) * alpha;
    group.rotation.y += (targetRy - group.rotation.y) * alpha;
    group.rotation.z += (targetRz - group.rotation.z) * alpha;

    const nextScale = group.scale.x + (targetScale - group.scale.x) * alpha;
    group.scale.setScalar(nextScale);
  });

  const handlePointerOver = (event: ThreeEvent<PointerEvent>) => {
    if (disablePointer) return;
    event.stopPropagation();
    useWatchStore.getState().setHoveredPart(partId);
    if (typeof document !== 'undefined') {
      document.body.style.cursor = 'pointer';
    }
  };

  const handlePointerOut = (event: ThreeEvent<PointerEvent>) => {
    if (disablePointer) return;
    event.stopPropagation();
    const state = useWatchStore.getState();
    if (state.hoveredPartId === partId) {
      state.setHoveredPart(null);
      if (typeof document !== 'undefined') {
        document.body.style.cursor = 'auto';
      }
    }
  };

  const handleClick = (event: ThreeEvent<MouseEvent>) => {
    if (disablePointer) return;
    event.stopPropagation();
    if (onClickOverride) {
      onClickOverride(event);
      if (preventSelect) return;
    }
    useWatchStore.getState().selectPart(partId);
  };

  return (
    <group
      ref={groupRef}
      name={`part-${partId}`}
      position={initialTransform.position}
      rotation={initialTransform.rotation}
      onPointerOver={disablePointer ? undefined : handlePointerOver}
      onPointerOut={disablePointer ? undefined : handlePointerOut}
      onClick={disablePointer ? undefined : handleClick}
    >
      {children}
    </group>
  );
};

export default ExplodablePart;
