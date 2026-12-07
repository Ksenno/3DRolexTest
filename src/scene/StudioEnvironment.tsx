import React, { useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import { ContactShadows, Environment, Lightformer } from '@react-three/drei';
import * as THREE from 'three';
import { useWatchStore } from '../store/watchStore';

/**
 * Procedural luxury horology studio lighting & reflection rig.
 * Uses pure procedural Drei <Lightformer> softboxes (zero external HDRI URLs)
 * modeled after a Swiss macro watch photography light tent: broad warm-platinum
 * front (+Z), overhead, and side softbox cyclorama walls ensure mirror-polished
 * 18k White Gold bezels and lugs gleam silver-white from every angle (never
 * reflecting black void), layered with higher-intensity key specular strips and
 * crisp contrast spacing for unmistakable luxury metallic relief.
 *
 * Smoothly dims lights and environment intensity in Chromalight Night Mode.
 */
export const StudioEnvironment: React.FC = () => {
  const { scene } = useThree();
  const lumeMode = useWatchStore((s) => s.lumeMode);

  const keyLightRef = useRef<THREE.DirectionalLight>(null);
  const backLightRef = useRef<THREE.DirectionalLight>(null);
  const rimLightRef = useRef<THREE.PointLight>(null);
  const ambientLightRef = useRef<THREE.AmbientLight>(null);
  const lumeGlowLightRef = useRef<THREE.PointLight>(null);

  // Track smoothed factor: 0 = daylight studio, 1 = Chromalight night mode
  const nightFactorRef = useRef<number>(lumeMode ? 1 : 0);

  useFrame((_, delta) => {
    const state = useWatchStore.getState();
    const targetNight = state.lumeMode ? 1 : 0;

    if (state.deterministicTime !== null) {
      nightFactorRef.current = targetNight;
    } else {
      const alpha = 1 - Math.exp(-5.5 * Math.min(delta, 0.05));
      nightFactorRef.current += (targetNight - nightFactorRef.current) * alpha;
    }

    const n = nightFactorRef.current;

    // Smoothly adjust IBL environment intensity (Three r170 native property)
    scene.environmentIntensity = THREE.MathUtils.lerp(1.02, 0.14, n);

    if (keyLightRef.current) {
      keyLightRef.current.intensity = THREE.MathUtils.lerp(1.65, 0.12, n);
    }
    if (backLightRef.current) {
      backLightRef.current.intensity = THREE.MathUtils.lerp(1.3, 0.09, n);
    }
    if (rimLightRef.current) {
      rimLightRef.current.intensity = THREE.MathUtils.lerp(1.15, 0.08, n);
    }
    if (ambientLightRef.current) {
      ambientLightRef.current.intensity = THREE.MathUtils.lerp(0.24, 0.025, n);
    }
    if (lumeGlowLightRef.current) {
      // Subtle cyan-blue Chromalight dial bounce onto the white-gold rehaut & bezel inner edge
      lumeGlowLightRef.current.intensity = THREE.MathUtils.lerp(0.0, 0.55, n);
    }
  });

  return (
    <group name="studio-environment">
      {/* Procedural Swiss Macro Light-Tent IBL Environment (rendered once into a 512px cubemap) */}
      <Environment resolution={512} frames={1}>
        {/* Broad Front-Upper (+Z) Light-Tent Softbox — fills sloped 18k White Gold bezel & lugs with rich platinum-ivory */}
        <Lightformer
          form="rect"
          intensity={1.55}
          color="#f8f5ef"
          scale={[16, 7.5, 1]}
          position={[0, 3.6, 9.5]}
          target={[0, 0, 0]}
        />

        {/* Broad Front-Lower (+Z) Fill Softbox — illuminates lower bezel arc (6h) & 6h lugs/bracelet */}
        <Lightformer
          form="rect"
          intensity={1.15}
          color="#edf1f8"
          scale={[15, 5.5, 1]}
          position={[0, -2.4, 9.5]}
          target={[0, 0, 0]}
        />

        {/* Wide Front-Left Cyclorama Wall — continuous cool-silver wrap across left bezel bevel & lugs */}
        <Lightformer
          form="rect"
          intensity={1.4}
          color="#e8effa"
          scale={[10, 12, 1]}
          position={[-8.8, 1.4, 6.2]}
          target={[0, 0, 0]}
        />

        {/* Wide Front-Right Cyclorama Wall — warm champagne wrap across right bezel, crown & pushers */}
        <Lightformer
          form="rect"
          intensity={1.55}
          color="#fff4e4"
          scale={[10, 12, 1]}
          position={[8.8, 1.8, 5.8]}
          target={[0, 0, 0]}
        />

        {/* Overhead Broad Soft Dome Ceiling — balanced silver-ivory crown highlight on top lugs & bezel */}
        <Lightformer
          form="rect"
          intensity={1.9}
          color="#fff9f0"
          scale={[16, 10, 1]}
          position={[0, 9.2, 2.0]}
          target={[0, 0, 0]}
        />

        {/* High-Intensity Overhead Key Specular Strip — crisp specular ribbon across polished white gold */}
        <Lightformer
          form="rect"
          intensity={3.4}
          color="#fffaf2"
          scale={[11, 2.2, 1]}
          position={[0.8, 7.2, 5.0]}
          target={[0, 0, 0]}
        />

        {/* High-Intensity Left Platinum Specular Strip — crisp metallic edge gleam on bezel & bracelet */}
        <Lightformer
          form="rect"
          intensity={3.0}
          color="#e4efff"
          scale={[2.2, 10, 1]}
          position={[-8.5, 2.6, 2.6]}
          target={[0, 0, 0]}
        />

        {/* High-Intensity Right Champagne Specular Strip — highlights Triplock crown & screw-down pushers */}
        <Lightformer
          form="rect"
          intensity={3.1}
          color="#fff1da"
          scale={[2.4, 9.2, 1]}
          position={[8.8, 2.8, 1.8]}
          target={[0, 0, 0]}
        />

        {/* Narrow Front-Center Horizon Highlight — glints across applied Arabic numerals & chamfered crystal */}
        <Lightformer
          form="rect"
          intensity={2.2}
          color="#ffffff"
          scale={[8.5, 1.1, 1]}
          position={[0, 1.4, 9.8]}
          target={[0, 0, 0]}
        />

        {/* Rear Circular Rim Halo — separates watch silhouette from deep obsidian studio */}
        <Lightformer
          form="ring"
          intensity={2.5}
          color="#dce6ff"
          scale={9.0}
          position={[0, 1.8, -9.5]}
          target={[0, 0, 0]}
        />

        {/* Rear-Upper Macro Softbox — lights Calibre 4130 Côtes de Genève bridges & Perpetual Rotor */}
        <Lightformer
          form="rect"
          intensity={3.6}
          color="#fff6e8"
          scale={[11, 4.8, 1]}
          position={[3.2, 4.8, -8.0]}
          target={[0, 0, 0]}
        />

        {/* Rear-Left Cool Fill Softbox — picks out blue Parachrom hairspring, balance wheel & column wheel */}
        <Lightformer
          form="rect"
          intensity={2.6}
          color="#d4e4ff"
          scale={[6.5, 8.5, 1]}
          position={[-7.2, 0.5, -6.2]}
          target={[0, 0, 0]}
        />

        {/* Subtle Warm-Champagne Studio Floor Bounce — keeps lower bracelet links & clasp lush */}
        <Lightformer
          form="circle"
          intensity={1.25}
          color="#8c7a62"
          scale={14}
          position={[0, -7.8, 1.2]}
          target={[0, 0, 0]}
        />
      </Environment>

      {/* Primary Key Directional Light with crisp soft shadows */}
      <directionalLight
        ref={keyLightRef}
        position={[5.5, 7.5, 7.2]}
        intensity={lumeMode ? 0.12 : 1.65}
        color="#fff8ee"
        castShadow
        shadow-mapSize={[1024, 1024]}
        shadow-bias={-0.00035}
        shadow-normalBias={0.02}
        shadow-camera-near={1}
        shadow-camera-far={26}
        shadow-camera-left={-6.5}
        shadow-camera-right={6.5}
        shadow-camera-top={6.5}
        shadow-camera-bottom={-6.5}
      />

      {/* Rear Movement Inspection Fill Light (illuminates Calibre 4130 when orbited to back) */}
      <directionalLight
        ref={backLightRef}
        position={[-4.5, 4.8, -8.2]}
        intensity={lumeMode ? 0.09 : 1.3}
        color="#dde8ff"
      />

      {/* Subtle Warm Specular Rim Point Light */}
      <pointLight
        ref={rimLightRef}
        position={[-5.2, 2.2, 4.5]}
        intensity={lumeMode ? 0.08 : 1.15}
        distance={18}
        decay={2}
        color="#ffe8cc"
      />

      {/* Low-intensity Studio Ambient Fill */}
      <ambientLight
        ref={ambientLightRef}
        intensity={lumeMode ? 0.025 : 0.24}
        color="#d4dce8"
      />

      {/* Chromalight Night Mode Dial Glow Bounce (active only when lumeMode === true) */}
      <pointLight
        ref={lumeGlowLightRef}
        position={[0, 0, 1.85]}
        intensity={lumeMode ? 0.55 : 0}
        distance={4.8}
        decay={2}
        color="#22c8ff"
      />

      {/* Grounded Studio Table Contact Shadow below the watch & bracelet arc */}
      <ContactShadows
        position={[0, -3.65, -1.1]}
        opacity={lumeMode ? 0.16 : 0.52}
        scale={16}
        blur={2.5}
        far={9}
        resolution={256}
        color="#020305"
      />
    </group>
  );
};

export default StudioEnvironment;
