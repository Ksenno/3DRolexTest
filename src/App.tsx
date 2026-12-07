import React, { Component, Suspense, useEffect } from 'react';
import { WatchScene } from './scene/WatchScene';
import { HUD } from './components/HUD';
import { useWatchStore } from './store/watchStore';

interface ErrorBoundaryProps {
  children: React.ReactNode;
}

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
}

class CanvasErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  constructor(props: ErrorBoundaryProps) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return {
      hasError: true,
      message: error?.message || 'Unable to initialize WebGL 3D Studio.',
    };
  }

  componentDidCatch(error: Error): void {
    console.error('[WatchScene ErrorBoundary]', error);
  }

  render(): React.ReactNode {
    if (this.state.hasError) {
      return (
        <div className="flex h-full w-full items-center justify-center px-6">
          <div className="max-w-md rounded-2xl border border-white/10 bg-[#0d1017]/90 p-7 text-center backdrop-blur-xl shadow-2xl">
            <p className="text-[10px] font-medium tracking-[0.28em] text-[#c9a86a] uppercase">
              ROLEX · 3D STUDIO
            </p>
            <h2 className="mt-2 font-serif text-2xl text-[#f7f4ec]">
              WebGL Studio Unavailable
            </h2>
            <p className="mt-2.5 text-xs leading-relaxed text-[#a8a49a]">
              {this.state.message}
            </p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="mt-5 rounded-full border border-[#c9a86a]/50 bg-[#c9a86a]/15 px-5 py-2 text-[11px] font-medium tracking-[0.14em] text-[#f5e3c0] uppercase transition-colors hover:bg-[#c9a86a]/25 cursor-pointer"
            >
              Reload Studio
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}

const StudioLoadingFallback: React.FC = () => (
  <div className="flex h-full w-full flex-col items-center justify-center gap-4 select-none">
    <div className="relative h-12 w-12">
      <div className="absolute inset-0 rounded-full border border-[#c9a86a]/20" />
      <div className="absolute inset-0 animate-spin rounded-full border-t border-[#c9a86a] [animation-duration:1.4s]" />
      <div className="absolute inset-3 rounded-full border border-white/10" />
    </div>
    <div className="text-center">
      <p className="font-serif text-lg tracking-wide text-[#f2eee5]">
        Cosmograph Daytona
      </p>
      <p className="mt-1 font-mono text-[10px] tracking-[0.22em] text-[#8d897f] uppercase">
        Calibre 4130 · Preparing Studio
      </p>
    </div>
  </div>
);

export const App: React.FC = () => {
  const lumeMode = useWatchStore((s) => s.lumeMode);

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      const tag = target?.tagName?.toLowerCase();
      if (tag === 'input' || tag === 'textarea' || tag === 'select' || target?.isContentEditable) {
        return;
      }

      const state = useWatchStore.getState();

      if (event.key === 'Escape') {
        if (state.selectedPartId !== null) {
          state.selectPart(null);
        }
      } else if (event.key === 'l' || event.key === 'L') {
        state.toggleLumeMode();
      } else if (event.key === 'r' || event.key === 'R') {
        state.resetView();
      } else if (event.code === 'Space' && tag !== 'button') {
        event.preventDefault();
        state.toggleChrono();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, []);

  return (
    <main
      className={`relative h-screen w-screen overflow-hidden bg-[#07080b] text-[#f3f1ec] transition-colors duration-700 ${
        lumeMode ? 'studio-backdrop-night' : 'studio-backdrop'
      }`}
    >
      {/* Subtle architectural edge vignette framing the watch */}
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 z-10 bg-[radial-gradient(circle_at_50%_48%,transparent_42%,rgba(4,5,8,0.68)_100%)]"
      />

      {/* Full-Viewport 3D Interactive Studio Canvas */}
      <div className="relative z-0 h-full w-full">
        <CanvasErrorBoundary>
          <Suspense fallback={<StudioLoadingFallback />}>
            <WatchScene />
          </Suspense>
        </CanvasErrorBoundary>
      </div>

      {/* Editorial Horology HUD & Inspector */}
      <HUD />
    </main>
  );
};

export default App;
