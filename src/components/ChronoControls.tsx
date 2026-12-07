import React from 'react';
import { Play, Square, RotateCcw } from 'lucide-react';
import { useWatchStore } from '../store/watchStore';

function formatChronoTime(totalSeconds: number): string {
  const safe = Math.max(0, Number.isFinite(totalSeconds) ? totalSeconds : 0);
  const minutes = Math.floor(safe / 60) % 60;
  const seconds = Math.floor(safe % 60);
  const tenths = Math.floor((safe * 10) % 10);
  const mm = String(minutes).padStart(2, '0');
  const ss = String(seconds).padStart(2, '0');
  return `${mm}:${ss}.${tenths}`;
}

export const ChronoControls: React.FC = () => {
  const chronoRunning = useWatchStore((s) => s.chronoRunning);
  const chronoElapsed = useWatchStore((s) => s.chronoElapsed);
  const toggleChrono = useWatchStore((s) => s.toggleChrono);
  const resetChrono = useWatchStore((s) => s.resetChrono);

  const canReset = chronoElapsed > 0.001 || chronoRunning;

  return (
    <div
      className="flex items-center gap-2.5 rounded-full border border-white/[0.09] bg-[#0a0c12]/80 px-3 py-1.5 backdrop-blur-xl shadow-[0_8px_32px_rgba(0,0,0,0.45)]"
      aria-label="Mechanical Chronograph Controls"
    >
      {/* Live 4 Hz / 28,800 VPH Mechanical Beat Indicator */}
      <div className="hidden xl:flex items-center gap-1.5 border-r border-white/[0.08] pr-2.5">
        <span className="relative flex h-2 w-2">
          <span
            className={`absolute inline-flex h-full w-full rounded-full opacity-75 ${
              chronoRunning
                ? 'animate-ping bg-[#c81d25]'
                : 'animate-pulse bg-[#c9a86a]/65'
            }`}
          />
          <span
            className={`relative inline-flex h-2 w-2 rounded-full ${
              chronoRunning ? 'bg-[#e32b34]' : 'bg-[#c9a86a]'
            }`}
          />
        </span>
        <span className="font-mono text-[10px] tracking-[0.12em] text-[#9b988e] uppercase whitespace-nowrap">
          4 Hz · 28,800 VPH
        </span>
      </div>

      {/* Monospace Chronograph Elapsed Readout */}
      <div className="flex items-center gap-1.5 px-1">
        <span className="hidden sm:inline font-mono text-[9px] uppercase tracking-[0.16em] text-[#7c7970]">
          CHR
        </span>
        <span
          className={`font-mono text-[13px] font-medium tabular-nums tracking-[0.08em] transition-colors ${
            chronoRunning ? 'text-white' : 'text-[#e8e4db]'
          }`}
        >
          {formatChronoTime(chronoElapsed)}
        </span>
      </div>

      {/* Tactile Start / Stop Button */}
      <button
        type="button"
        onClick={toggleChrono}
        title={chronoRunning ? 'Stop Chronograph (2h Pusher)' : 'Start Chronograph (2h Pusher)'}
        aria-label={chronoRunning ? 'Stop Chronograph' : 'Start Chronograph'}
        className={`flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-medium tracking-[0.08em] uppercase transition-all duration-200 cursor-pointer ${
          chronoRunning
            ? 'border-[#e03840]/70 bg-[#c81d25] text-white shadow-[0_0_16px_rgba(200,29,37,0.45)] hover:bg-[#d9262f]'
            : 'border-[#c9a86a]/35 bg-white/[0.05] text-[#f0ece2] hover:border-[#c9a86a]/70 hover:bg-[#c9a86a]/15 hover:text-white'
        }`}
      >
        {chronoRunning ? (
          <>
            <Square className="h-2.5 w-2.5 fill-current" />
            <span>Stop</span>
          </>
        ) : (
          <>
            <Play className="h-2.5 w-2.5 fill-current" />
            <span>Start</span>
          </>
        )}
      </button>

      {/* Tactile Reset Button */}
      <button
        type="button"
        onClick={resetChrono}
        disabled={!canReset}
        title="Reset Chronograph to 00:00.0 (4h Pusher)"
        aria-label="Reset Chronograph"
        className={`flex h-6 w-6 items-center justify-center rounded-full border transition-all duration-200 ${
          canReset
            ? 'border-white/[0.12] bg-white/[0.04] text-[#d8d4ca] hover:border-white/30 hover:bg-white/[0.1] hover:text-white cursor-pointer'
            : 'border-white/[0.05] bg-transparent text-[#52504a] cursor-not-allowed'
        }`}
      >
        <RotateCcw className="h-3 w-3" />
      </button>
    </div>
  );
};

export default ChronoControls;
