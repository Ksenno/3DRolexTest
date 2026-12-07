import React, { useMemo, useState } from 'react';
import {
  Compass,
  Layers,
  Moon,
  Orbit,
  Sparkles,
  Tag,
} from 'lucide-react';
import { LAYER_PRESETS, getPartById } from '../data/partsCatalog';
import { useWatchStore } from '../store/watchStore';
import { ChronoControls } from './ChronoControls';
import { PartInspector } from './PartInspector';
import type { LayerPreset } from '../types/watch';

const PRESET_DISPLAY_LABELS: Record<LayerPreset, string> = {
  overview: 'Overview',
  exterior: 'Exterior',
  dial: 'Dial & Hands',
  movement: 'Calibre 4130',
  bracelet: 'Bracelet',
};

const QUICK_EXPLODE_STOPS = [
  { label: 'Assembled', value: 0 },
  { label: 'Half', value: 0.5 },
  { label: 'Full Disperse', value: 1 },
] as const;

export const HUD: React.FC = () => {
  const [isDirectoryOpen, setIsDirectoryOpen] = useState(false);

  const explode = useWatchStore((s) => s.explode);
  const activePreset = useWatchStore((s) => s.activePreset);
  const selectedPartId = useWatchStore((s) => s.selectedPartId);
  const hoveredPartId = useWatchStore((s) => s.hoveredPartId);
  const lumeMode = useWatchStore((s) => s.lumeMode);
  const autoRotate = useWatchStore((s) => s.autoRotate);
  const showAnnotations = useWatchStore((s) => s.showAnnotations);

  const setExplode = useWatchStore((s) => s.setExplode);
  const setPreset = useWatchStore((s) => s.setPreset);
  const toggleLumeMode = useWatchStore((s) => s.toggleLumeMode);
  const toggleAutoRotate = useWatchStore((s) => s.toggleAutoRotate);
  const toggleAnnotations = useWatchStore((s) => s.toggleAnnotations);
  const resetView = useWatchStore((s) => s.resetView);

  const hoveredPart = useMemo(() => getPartById(hoveredPartId), [hoveredPartId]);
  const explodePercent = Math.round(explode * 100);

  const handleToggleDirectory = () => {
    setIsDirectoryOpen((prev) => !prev);
  };

  return (
    <div className="pointer-events-none fixed inset-0 z-20 flex flex-col justify-between p-4 sm:p-6">
      {/* Top Bar: Editorial Title Block (Left) + Compact Utility Controls (Right) */}
      <header className="flex items-start justify-between gap-4">
        {/* Top-Left Editorial Title Block */}
        <div className="pointer-events-auto select-none">
          <div className="flex items-center gap-2.5">
            <span className="h-[1px] w-4 bg-[#c9a86a]/70" />
            <span className="text-[10px] font-medium tracking-[0.36em] text-[#c9a86a] uppercase">
              ROLEX
            </span>
          </div>
          <h1 className="mt-1 font-serif text-[26px] sm:text-[32px] font-medium leading-[1.05] tracking-[-0.01em] text-[#f7f4ec] drop-shadow-[0_4px_18px_rgba(0,0,0,0.65)]">
            Cosmograph Daytona
          </h1>
          <p className="mt-1.5 font-mono text-[9.5px] sm:text-[10px] tracking-[0.17em] text-[#9b978c] uppercase">
            REF. 116509 · 18K WHITE GOLD · CALIBRE 4130
          </p>
        </div>

        {/* Top-Right Compact Utility Bar */}
        <div className="pointer-events-auto flex flex-wrap items-center justify-end gap-2">
          <ChronoControls />

          <div className="flex items-center gap-1 rounded-full border border-white/[0.09] bg-[#0a0c12]/80 p-1 backdrop-blur-xl shadow-[0_8px_32px_rgba(0,0,0,0.45)]">
            {/* Chromalight Night Mode Toggle */}
            <button
              type="button"
              onClick={toggleLumeMode}
              title="Toggle Chromalight Night Mode"
              aria-label="Toggle Chromalight Night Mode"
              aria-pressed={lumeMode}
              className={`flex items-center gap-1.5 rounded-full border px-2.5 py-1.5 text-[10.5px] font-medium tracking-[0.08em] uppercase transition-all duration-200 cursor-pointer ${
                lumeMode
                  ? 'border-[#33ccff]/60 bg-[#1496cc]/20 text-[#7ae8ff] shadow-[0_0_18px_rgba(42,212,255,0.28)]'
                  : 'border-transparent bg-transparent text-[#c8c4ba] hover:bg-white/[0.06] hover:text-white'
              }`}
            >
              {lumeMode ? (
                <Sparkles className="h-3.5 w-3.5 text-[#58dcff]" />
              ) : (
                <Moon className="h-3.5 w-3.5" />
              )}
              <span className="hidden lg:inline">Lume</span>
            </button>

            {/* Auto-Rotate Toggle */}
            <button
              type="button"
              onClick={toggleAutoRotate}
              title="Toggle Studio Turntable Auto-Rotate"
              aria-label="Toggle Auto-Rotate"
              aria-pressed={autoRotate}
              className={`flex h-7 w-7 items-center justify-center rounded-full border transition-all duration-200 cursor-pointer ${
                autoRotate
                  ? 'border-[#c9a86a]/55 bg-[#c9a86a]/15 text-[#f0d8a8]'
                  : 'border-transparent bg-transparent text-[#c8c4ba] hover:bg-white/[0.06] hover:text-white'
              }`}
            >
              <Orbit className={`h-3.5 w-3.5 ${autoRotate ? 'animate-spin [animation-duration:9s]' : ''}`} />
            </button>

            {/* Optional 3D Callout Labels Toggle */}
            <button
              type="button"
              onClick={toggleAnnotations}
              title="Toggle 3D Exploded Callout Labels"
              aria-label="Toggle 3D Callout Labels"
              aria-pressed={showAnnotations}
              className={`flex h-7 w-7 items-center justify-center rounded-full border transition-all duration-200 cursor-pointer ${
                showAnnotations
                  ? 'border-[#c9a86a]/55 bg-[#c9a86a]/15 text-[#f0d8a8]'
                  : 'border-transparent bg-transparent text-[#c8c4ba] hover:bg-white/[0.06] hover:text-white'
              }`}
            >
              <Tag className="h-3.5 w-3.5" />
            </button>

            <div className="mx-0.5 h-3.5 w-[1px] bg-white/[0.08]" />

            {/* Parts Tree / Directory Toggle */}
            <button
              type="button"
              onClick={handleToggleDirectory}
              title="Open 33-Component Parts Directory"
              aria-label="Toggle Parts Directory"
              aria-pressed={isDirectoryOpen}
              className={`flex items-center gap-1.5 rounded-full border px-2.5 py-1.5 text-[10.5px] font-medium tracking-[0.08em] uppercase transition-all duration-200 cursor-pointer ${
                isDirectoryOpen
                  ? 'border-[#c9a86a]/55 bg-[#c9a86a]/15 text-[#f0d8a8]'
                  : 'border-transparent bg-transparent text-[#c8c4ba] hover:bg-white/[0.06] hover:text-white'
              }`}
            >
              <Layers className="h-3.5 w-3.5" />
              <span className="hidden md:inline">Parts</span>
            </button>

            {/* Reset View */}
            <button
              type="button"
              onClick={() => {
                setIsDirectoryOpen(false);
                resetView();
              }}
              title="Reset Camera & Assembly View"
              aria-label="Reset View"
              className="flex h-7 w-7 items-center justify-center rounded-full border border-transparent text-[#c8c4ba] transition-all duration-200 hover:bg-white/[0.06] hover:text-white cursor-pointer"
            >
              <Compass className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      </header>

      {/* Hovered Part Tooltip Pill (positioned cleanly above bottom dock to never collide with top header controls) */}
      <div
        aria-live="polite"
        className={`pointer-events-none fixed bottom-[152px] left-1/2 z-30 -translate-x-1/2 transition-all duration-200 ${
          hoveredPart
            ? 'translate-y-0 opacity-100'
            : 'translate-y-2 opacity-0'
        }`}
      >
        {hoveredPart && (
          <div className="flex items-center gap-2.5 rounded-full border border-[#c9a86a]/30 bg-[#0a0c12]/88 px-3.5 py-1.5 backdrop-blur-xl shadow-[0_12px_32px_rgba(0,0,0,0.6)]">
            <span
              className={`h-1.5 w-1.5 rounded-full ${
                hoveredPart.layer === 'dial'
                  ? 'bg-[#c81d25]'
                  : hoveredPart.layer === 'movement'
                    ? 'bg-[#5aa2f2]'
                    : 'bg-[#c9a86a]'
              }`}
            />
            <span className="text-[11.5px] font-medium tracking-[0.02em] text-[#f5f2ea] whitespace-nowrap">
              {hoveredPart.name}
            </span>
            <span className="hidden sm:inline border-l border-white/[0.1] pl-2 font-mono text-[9.5px] tracking-[0.12em] text-[#9b978c] uppercase">
              Click to inspect
            </span>
          </div>
        )}
      </div>

      {/* Right-Side Slide-In Glassmorphic Part Inspector & Directory */}
      <PartInspector
        isDirectoryOpen={isDirectoryOpen}
        onCloseDirectory={() => setIsDirectoryOpen(false)}
      />

      {/* Bottom Floating Control Dock */}
      <footer className="pointer-events-none flex justify-center">
        <div className="pointer-events-auto w-full max-w-[680px] rounded-2xl border border-white/[0.09] bg-[#0a0c12]/80 px-4 py-3 backdrop-blur-2xl shadow-[0_20px_60px_rgba(0,0,0,0.65)]">
          {/* Row 1: Disperse / Explode Slider + Quick-Jump Buttons */}
          <div className="flex flex-wrap items-center gap-3 sm:gap-4">
            <div className="flex items-center gap-2 min-w-[108px]">
              <span className="font-mono text-[10px] font-medium tracking-[0.2em] text-[#9b978c] uppercase">
                Disperse
              </span>
              <span className="font-mono text-[12px] font-medium tabular-nums text-[#f3dfba]">
                {explodePercent}%
              </span>
            </div>

            {/* Custom Styled Luxury Range Slider */}
            <div className="relative flex flex-1 items-center min-w-[140px]">
              <input
                type="range"
                min={0}
                max={1}
                step={0.005}
                value={explode}
                onChange={(e) => setExplode(parseFloat(e.target.value))}
                aria-label="Watch Assembly Disperse Amount"
                style={
                  {
                    '--range-progress': `${explodePercent}%`,
                  } as React.CSSProperties
                }
                className="horology-slider w-full cursor-pointer"
              />
            </div>

            {/* Quick-Jump Explode Stops */}
            <div className="flex items-center gap-1 rounded-full border border-white/[0.07] bg-white/[0.025] p-0.5">
              {QUICK_EXPLODE_STOPS.map((stop) => {
                const isClose = Math.abs(explode - stop.value) < 0.03;
                return (
                  <button
                    key={stop.label}
                    type="button"
                    onClick={() => setExplode(stop.value)}
                    className={`rounded-full px-2.5 py-1 text-[10px] font-medium tracking-[0.06em] transition-all cursor-pointer ${
                      isClose
                        ? 'bg-[#c9a86a]/22 text-[#f6e4c1] shadow-[inset_0_0_0_1px_rgba(201,168,106,0.45)]'
                        : 'text-[#9d998f] hover:text-white'
                    }`}
                  >
                    {stop.label}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Hairline Divider */}
          <div className="my-2.5 h-[1px] w-full bg-gradient-to-r from-transparent via-white/[0.08] to-transparent" />

          {/* Row 2: Layer Preset Pills */}
          <nav
            aria-label="Horological Layer Camera Presets"
            className="flex flex-wrap items-center justify-between gap-1.5"
          >
            <div className="flex flex-wrap items-center gap-1.5">
              {LAYER_PRESETS.map((preset) => {
                const isActive = activePreset === preset.id && selectedPartId === null;
                return (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => setPreset(preset.id)}
                    title={preset.subtitle}
                    className={`rounded-full border px-3 py-1 text-[11px] font-medium tracking-[0.05em] transition-all duration-200 cursor-pointer ${
                      isActive
                        ? 'border-[#c9a86a]/65 bg-[#c9a86a]/16 text-[#f8ead0] shadow-[0_0_18px_rgba(201,168,106,0.18)]'
                        : 'border-white/[0.07] bg-white/[0.02] text-[#a9a59b] hover:border-white/20 hover:bg-white/[0.06] hover:text-white'
                    }`}
                  >
                    {PRESET_DISPLAY_LABELS[preset.id]}
                  </button>
                );
              })}
            </div>

            <span className="hidden md:inline font-mono text-[9.5px] tracking-[0.12em] text-[#6d6a62] uppercase">
              Drag to orbit · Click any part
            </span>
          </nav>
        </div>
      </footer>
    </div>
  );
};

export default HUD;
