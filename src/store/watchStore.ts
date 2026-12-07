import { create } from 'zustand';
import { getPresetById, PARTS_BY_ID } from '../data/partsCatalog';
import type { LayerPreset, PartId } from '../types/watch';

const VALID_PRESETS: ReadonlySet<string> = new Set<LayerPreset>([
  'overview',
  'exterior',
  'dial',
  'movement',
  'bracelet',
]);

function clamp01(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.min(1, Math.max(0, value));
}

interface InitialUrlState {
  explode: number;
  activePreset: LayerPreset;
  selectedPartId: PartId | null;
  lumeMode: boolean;
  autoRotate: boolean;
  chronoElapsed: number;
  deterministicTime: number | null;
}

function parseInitialUrlParams(): InitialUrlState {
  const defaults: InitialUrlState = {
    explode: 0,
    activePreset: 'overview',
    selectedPartId: null,
    lumeMode: false,
    autoRotate: false,
    chronoElapsed: 0,
    deterministicTime: null,
  };

  if (typeof window === 'undefined') {
    return defaults;
  }

  try {
    const params = new URLSearchParams(window.location.search);

    const presetParam = params.get('preset')?.toLowerCase();
    let hasExplicitPreset = false;
    if (presetParam && VALID_PRESETS.has(presetParam)) {
      defaults.activePreset = presetParam as LayerPreset;
      hasExplicitPreset = true;
    }

    const explodeParam = params.get('explode');
    if (explodeParam !== null && explodeParam.trim() !== '') {
      const parsed = Number.parseFloat(explodeParam);
      if (Number.isFinite(parsed)) {
        // Support both 0..1 and 0..100 values gracefully
        defaults.explode = clamp01(parsed > 1 ? parsed / 100 : parsed);
      }
    } else if (hasExplicitPreset) {
      defaults.explode = getPresetById(defaults.activePreset).recommendedExplode;
    }

    const lumeParam = params.get('lume');
    if (lumeParam === '1' || lumeParam === 'true') {
      defaults.lumeMode = true;
    }

    const partParam = params.get('part');
    if (partParam && partParam in PARTS_BY_ID) {
      defaults.selectedPartId = partParam as PartId;
    }

    const tParam = params.get('t');
    if (tParam !== null && tParam.trim() !== '') {
      const parsedT = Number.parseFloat(tParam);
      if (Number.isFinite(parsedT) && parsedT >= 0) {
        defaults.deterministicTime = parsedT;
        defaults.chronoElapsed = parsedT;
        defaults.autoRotate = false;
      }
    }

    const autoRotateParam = params.get('autorotate');
    if (autoRotateParam === '1' || autoRotateParam === 'true') {
      defaults.autoRotate = true;
    } else if (autoRotateParam === '0' || autoRotateParam === 'false') {
      defaults.autoRotate = false;
    }
  } catch {
    // Fallback safely to defaults if URLSearchParams fails
  }

  return defaults;
}

const initialUrl = parseInitialUrlParams();

let topPusherTimer: ReturnType<typeof setTimeout> | null = null;
let bottomPusherTimer: ReturnType<typeof setTimeout> | null = null;

export interface WatchStoreState {
  explode: number;
  targetExplode: number;
  activePreset: LayerPreset;
  selectedPartId: PartId | null;
  hoveredPartId: PartId | null;
  chronoRunning: boolean;
  chronoElapsed: number;
  columnWheelStep: number;
  pusherTopPressed: boolean;
  pusherBottomPressed: boolean;
  lumeMode: boolean;
  autoRotate: boolean;
  showAnnotations: boolean;
  cameraVersion: number;
  /** Non-null when ?t=<seconds> is supplied for deterministic animation screenshots */
  deterministicTime: number | null;

  // Actions
  setExplode: (value: number) => void;
  setPreset: (preset: LayerPreset, options?: { keepExplode?: boolean }) => void;
  selectPart: (partId: PartId | string | null) => void;
  setHoveredPart: (partId: PartId | string | null) => void;
  toggleChrono: () => void;
  resetChrono: () => void;
  tickChrono: (dt: number) => void;
  setPusherPressed: (pusher: 'top' | 'bottom', pressed: boolean) => void;
  toggleLumeMode: () => void;
  setLumeMode: (enabled: boolean) => void;
  toggleAutoRotate: () => void;
  toggleAnnotations: () => void;
  resetView: () => void;
  focusCamera: () => void;
}

export const useWatchStore = create<WatchStoreState>((set) => ({
  explode: initialUrl.explode,
  targetExplode: initialUrl.explode,
  activePreset: initialUrl.activePreset,
  selectedPartId: initialUrl.selectedPartId,
  hoveredPartId: null,
  chronoRunning: false,
  chronoElapsed: initialUrl.chronoElapsed,
  columnWheelStep: 0,
  pusherTopPressed: false,
  pusherBottomPressed: false,
  lumeMode: initialUrl.lumeMode,
  autoRotate: initialUrl.autoRotate,
  showAnnotations: false,
  cameraVersion: 0,
  deterministicTime: initialUrl.deterministicTime,

  setExplode: (value: number) => {
    const clamped = clamp01(value);
    set({ explode: clamped, targetExplode: clamped });
  },

  setPreset: (preset: LayerPreset, options?: { keepExplode?: boolean }) => {
    const config = getPresetById(preset);
    set((state) => {
      const nextExplode = options?.keepExplode ? state.targetExplode : config.recommendedExplode;
      return {
        activePreset: preset,
        explode: nextExplode,
        targetExplode: nextExplode,
        selectedPartId: null,
        cameraVersion: state.cameraVersion + 1,
      };
    });
  },

  selectPart: (partId: PartId | string | null) => {
    if (!partId) {
      set({ selectedPartId: null });
      return;
    }
    if (!(partId in PARTS_BY_ID)) {
      return;
    }
    set((state) => ({
      selectedPartId: partId as PartId,
      cameraVersion: state.cameraVersion + 1,
    }));
  },

  setHoveredPart: (partId: PartId | string | null) => {
    if (!partId) {
      set((state) => (state.hoveredPartId === null ? state : { hoveredPartId: null }));
      return;
    }
    if (!(partId in PARTS_BY_ID)) {
      return;
    }
    set((state) =>
      state.hoveredPartId === partId ? state : { hoveredPartId: partId as PartId }
    );
  },

  toggleChrono: () => {
    if (topPusherTimer) clearTimeout(topPusherTimer);
    set((state) => ({
      chronoRunning: !state.chronoRunning,
      columnWheelStep: state.columnWheelStep + 1,
      pusherTopPressed: true,
      deterministicTime: null,
    }));
    topPusherTimer = setTimeout(() => {
      useWatchStore.setState({ pusherTopPressed: false });
      topPusherTimer = null;
    }, 180);
  },

  resetChrono: () => {
    if (bottomPusherTimer) clearTimeout(bottomPusherTimer);
    set((state) => ({
      chronoRunning: false,
      chronoElapsed: 0,
      columnWheelStep: state.columnWheelStep + 1,
      pusherBottomPressed: true,
      deterministicTime: null,
    }));
    bottomPusherTimer = setTimeout(() => {
      useWatchStore.setState({ pusherBottomPressed: false });
      bottomPusherTimer = null;
    }, 180);
  },

  tickChrono: (dt: number) => {
    if (!Number.isFinite(dt) || dt <= 0) return;
    set((state) => {
      if (!state.chronoRunning) return state;
      return { chronoElapsed: state.chronoElapsed + dt };
    });
  },

  setPusherPressed: (pusher: 'top' | 'bottom', pressed: boolean) => {
    if (pusher === 'top') {
      set({ pusherTopPressed: pressed });
    } else {
      set({ pusherBottomPressed: pressed });
    }
  },

  toggleLumeMode: () => set((state) => ({ lumeMode: !state.lumeMode })),

  setLumeMode: (enabled: boolean) => set({ lumeMode: enabled }),

  toggleAutoRotate: () => set((state) => ({ autoRotate: !state.autoRotate })),

  toggleAnnotations: () => set((state) => ({ showAnnotations: !state.showAnnotations })),

  resetView: () =>
    set((state) => ({
      explode: 0,
      targetExplode: 0,
      activePreset: 'overview',
      selectedPartId: null,
      autoRotate: false,
      cameraVersion: state.cameraVersion + 1,
    })),

  focusCamera: () =>
    set((state) => ({
      cameraVersion: state.cameraVersion + 1,
    })),
}));
