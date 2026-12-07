import React, { useEffect, useMemo, useState } from 'react';
import {
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Crosshair,
  Layers,
  X,
} from 'lucide-react';
import {
  LAYER_LABELS,
  LAYER_ORDER,
  PARTS_BY_LAYER,
  PARTS_CATALOG,
  getPartById,
} from '../data/partsCatalog';
import { useWatchStore } from '../store/watchStore';
import type { PartMetadata, WatchLayer } from '../types/watch';

interface PartInspectorProps {
  isDirectoryOpen: boolean;
  onCloseDirectory: () => void;
}

const LAYER_BADGE_STYLES: Record<WatchLayer, string> = {
  exterior: 'border-[#c9a86a]/40 bg-[#c9a86a]/10 text-[#dfc38c]',
  dial: 'border-[#c81d25]/45 bg-[#c81d25]/12 text-[#f07b81]',
  movement: 'border-[#4a90e2]/45 bg-[#4a90e2]/12 text-[#8dc2ff]',
  bracelet: 'border-white/20 bg-white/[0.07] text-[#dcd9d0]',
};

const LAYER_SHORT_NAMES: Record<WatchLayer, string> = {
  exterior: 'Exterior',
  dial: 'Dial & Hands',
  movement: 'Calibre 4130',
  bracelet: 'Bracelet & Clasp',
};

const INTERNAL_EXPLODE_THRESHOLD: Partial<Record<string, number>> = {
  'crystal-gasket': 0.65,
  'caseback-gasket': 0.75,
  'spring-bars': 0.65,
  'easylink-extension': 0.7,
};

export const PartInspector: React.FC<PartInspectorProps> = ({
  isDirectoryOpen,
  onCloseDirectory,
}) => {
  const selectedPartId = useWatchStore((s) => s.selectedPartId);
  const selectPart = useWatchStore((s) => s.selectPart);
  const setExplode = useWatchStore((s) => s.setExplode);
  const focusCamera = useWatchStore((s) => s.focusCamera);

  const selectedPart = useMemo(() => getPartById(selectedPartId), [selectedPartId]);
  const selectedIndex = useMemo(
    () => (selectedPart ? PARTS_CATALOG.findIndex((p) => p.id === selectedPart.id) : -1),
    [selectedPart]
  );

  // Whether the directory accordion section below the detail card is expanded
  const [directoryExpanded, setDirectoryExpanded] = useState<boolean>(true);
  const [expandedLayers, setExpandedLayers] = useState<Record<WatchLayer, boolean>>({
    exterior: true,
    dial: true,
    movement: true,
    bracelet: true,
  });

  // When a part is selected, ensure its layer is expanded in the directory
  useEffect(() => {
    if (selectedPart) {
      setExpandedLayers((prev) => ({ ...prev, [selectedPart.layer]: true }));
    }
  }, [selectedPart]);

  // If user opens directory explicitly via HUD button, expand the directory list
  useEffect(() => {
    if (isDirectoryOpen) {
      setDirectoryExpanded(true);
    }
  }, [isDirectoryOpen]);

  const isVisible = selectedPart !== undefined || isDirectoryOpen;

  const handleCloseDrawer = () => {
    selectPart(null);
    onCloseDirectory();
  };

  const handleSelectFromDirectory = (part: PartMetadata) => {
    const currentExplode = useWatchStore.getState().explode;
    // Automatically reveal internal components if the watch is currently assembled
    if (part.layer === 'movement' && currentExplode < 0.65) {
      setExplode(0.9);
    } else {
      const minExplode = INTERNAL_EXPLODE_THRESHOLD[part.id];
      if (minExplode && currentExplode < minExplode * 0.7) {
        setExplode(minExplode);
      }
    }
    selectPart(part.id);
  };

  const handleStepPart = (direction: -1 | 1) => {
    if (PARTS_CATALOG.length === 0) return;
    const baseIdx = selectedIndex >= 0 ? selectedIndex : 0;
    const nextIdx = (baseIdx + direction + PARTS_CATALOG.length) % PARTS_CATALOG.length;
    handleSelectFromDirectory(PARTS_CATALOG[nextIdx]);
  };

  const toggleLayerGroup = (layer: WatchLayer) => {
    setExpandedLayers((prev) => ({ ...prev, [layer]: !prev[layer] }));
  };

  return (
    <aside
      aria-label="Horological Part Inspector and Component Directory"
      className={`pointer-events-auto fixed top-20 right-4 bottom-24 z-30 flex w-[348px] max-w-[calc(100vw-2rem)] flex-col overflow-hidden rounded-2xl border border-white/[0.09] bg-[#0a0c12]/82 backdrop-blur-2xl shadow-[0_24px_64px_rgba(0,0,0,0.65)] transition-all duration-300 ease-out ${
        isVisible
          ? 'translate-x-0 opacity-100'
          : 'pointer-events-none translate-x-[110%] opacity-0'
      }`}
    >
      {/* Subtle top champagne accent hairline */}
      <div className="h-[1px] w-full bg-gradient-to-r from-transparent via-[#c9a86a]/45 to-transparent" />

      {/* Drawer Header */}
      <div className="flex items-center justify-between border-b border-white/[0.07] px-5 py-3.5">
        <div className="flex items-center gap-2">
          <Layers className="h-3.5 w-3.5 text-[#c9a86a]" />
          <span className="text-[10px] font-medium tracking-[0.2em] text-[#c9a86a] uppercase">
            {selectedPart ? 'Component Dossier' : 'Horology Directory'}
          </span>
        </div>

        <div className="flex items-center gap-2">
          {selectedPart && (
            <span className="font-mono text-[10px] tracking-[0.08em] text-[#8a867c]">
              {String(selectedIndex + 1).padStart(2, '0')} / {PARTS_CATALOG.length}
            </span>
          )}
          <button
            type="button"
            onClick={handleCloseDrawer}
            aria-label="Close Inspector"
            className="flex h-6 w-6 items-center justify-center rounded-full border border-white/[0.08] bg-white/[0.03] text-[#a6a298] transition-colors hover:border-white/20 hover:bg-white/[0.08] hover:text-white cursor-pointer"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      {/* Scrollable Drawer Body */}
      <div className="custom-scrollbar flex-1 overflow-y-auto px-5 py-4 space-y-5">
        {/* Selected Component Detail View */}
        {selectedPart && (
          <section className="space-y-4">
            <div className="space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span
                  className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-[10px] font-medium tracking-[0.14em] uppercase ${
                    LAYER_BADGE_STYLES[selectedPart.layer]
                  }`}
                >
                  {LAYER_SHORT_NAMES[selectedPart.layer]}
                </span>
                <button
                  type="button"
                  onClick={() => selectPart(null)}
                  className="text-[10px] tracking-[0.12em] text-[#8b877d] uppercase hover:text-[#e8e4db] transition-colors cursor-pointer"
                >
                  Clear
                </button>
              </div>

              <h2 className="font-serif text-[23px] font-medium leading-[1.15] tracking-[-0.01em] text-[#f7f4ec]">
                {selectedPart.name}
              </h2>

              <p className="text-[12px] leading-snug text-[#c9a86a]/90">
                {selectedPart.functionSummary}
              </p>
            </div>

            {/* Technical Specifications Grid */}
            <div className="grid grid-cols-1 gap-2 rounded-xl border border-white/[0.07] bg-white/[0.025] p-3">
              <div>
                <div className="text-[9px] font-medium tracking-[0.18em] text-[#7c7970] uppercase">
                  Material
                </div>
                <div className="mt-0.5 font-mono text-[11px] leading-snug text-[#e5e1d8]">
                  {selectedPart.material}
                </div>
              </div>
              <div className="border-t border-white/[0.06] pt-2">
                <div className="text-[9px] font-medium tracking-[0.18em] text-[#7c7970] uppercase">
                  Dimensions &amp; Spec
                </div>
                <div className="mt-0.5 font-mono text-[11px] leading-snug text-[#d4d0c7]">
                  {selectedPart.dimensions}
                </div>
              </div>
            </div>

            {/* Horological Description */}
            <p className="text-[12.5px] leading-[1.65] text-[#bfbbb0]">
              {selectedPart.description}
            </p>

            {/* Key Engineering Highlights */}
            {selectedPart.highlights.length > 0 && (
              <ul className="space-y-1.5 border-t border-white/[0.07] pt-3">
                {selectedPart.highlights.map((item) => (
                  <li
                    key={item}
                    className="flex items-start gap-2 text-[11.5px] leading-snug text-[#d2cec4]"
                  >
                    <span className="mt-1.5 h-1 w-1 shrink-0 rounded-full bg-[#c9a86a]" />
                    <span>{item}</span>
                  </li>
                ))}
              </ul>
            )}

            {/* Focus Camera + Previous / Next Part Controls */}
            <div className="flex items-center gap-2 pt-1">
              <button
                type="button"
                onClick={focusCamera}
                className="flex flex-1 items-center justify-center gap-1.5 rounded-lg border border-[#c9a86a]/40 bg-[#c9a86a]/12 px-3 py-2 text-[11px] font-medium tracking-[0.1em] text-[#f3dfba] uppercase transition-all hover:border-[#c9a86a]/75 hover:bg-[#c9a86a]/22 hover:text-white cursor-pointer"
              >
                <Crosshair className="h-3.5 w-3.5" />
                <span>Focus Camera</span>
              </button>

              <button
                type="button"
                onClick={() => handleStepPart(-1)}
                title="Previous Component"
                aria-label="Previous Component"
                className="flex h-8 w-8 items-center justify-center rounded-lg border border-white/[0.1] bg-white/[0.04] text-[#d5d1c8] transition-colors hover:border-white/25 hover:bg-white/[0.1] hover:text-white cursor-pointer"
              >
                <ChevronLeft className="h-4 w-4" />
              </button>

              <button
                type="button"
                onClick={() => handleStepPart(1)}
                title="Next Component"
                aria-label="Next Component"
                className="flex h-8 w-8 items-center justify-center rounded-lg border border-white/[0.1] bg-white/[0.04] text-[#d5d1c8] transition-colors hover:border-white/25 hover:bg-white/[0.1] hover:text-white cursor-pointer"
              >
                <ChevronRight className="h-4 w-4" />
              </button>
            </div>
          </section>
        )}

        {/* Collapsible 33-Component Parts Directory */}
        <section
          className={
            selectedPart ? 'border-t border-white/[0.08] pt-4' : ''
          }
        >
          <button
            type="button"
            onClick={() => setDirectoryExpanded((v) => !v)}
            className="flex w-full items-center justify-between text-left group cursor-pointer"
          >
            <div>
              <div className="text-[10px] font-medium tracking-[0.18em] text-[#b7b3a8] uppercase group-hover:text-white transition-colors">
                Parts Directory
              </div>
              <div className="font-mono text-[10px] text-[#78746c]">
                {PARTS_CATALOG.length} Precision Components · 4 Assemblies
              </div>
            </div>
            <ChevronDown
              className={`h-4 w-4 text-[#8c887e] transition-transform duration-200 ${
                directoryExpanded ? 'rotate-180' : ''
              }`}
            />
          </button>

          {directoryExpanded && (
            <div className="mt-3 space-y-2.5">
              {LAYER_ORDER.map((layer) => {
                const parts = PARTS_BY_LAYER[layer];
                const isOpen = expandedLayers[layer];

                return (
                  <div
                    key={layer}
                    className="overflow-hidden rounded-xl border border-white/[0.07] bg-white/[0.02]"
                  >
                    <button
                      type="button"
                      onClick={() => toggleLayerGroup(layer)}
                      className="flex w-full items-center justify-between px-3 py-2.5 text-left transition-colors hover:bg-white/[0.03] cursor-pointer"
                    >
                      <div className="flex items-center gap-2">
                        <span
                          className={`h-1.5 w-1.5 rounded-full ${
                            layer === 'exterior'
                              ? 'bg-[#c9a86a]'
                              : layer === 'dial'
                                ? 'bg-[#c81d25]'
                                : layer === 'movement'
                                  ? 'bg-[#5aa2f2]'
                                  : 'bg-[#c4c1b8]'
                          }`}
                        />
                        <span className="text-[11px] font-medium tracking-[0.06em] text-[#e5e1d8]">
                          {LAYER_LABELS[layer]}
                        </span>
                      </div>
                      <div className="flex items-center gap-1.5">
                        <span className="font-mono text-[10px] text-[#7f7b72]">
                          {parts.length}
                        </span>
                        <ChevronDown
                          className={`h-3.5 w-3.5 text-[#7f7b72] transition-transform duration-200 ${
                            isOpen ? 'rotate-180' : ''
                          }`}
                        />
                      </div>
                    </button>

                    {isOpen && (
                      <div className="border-t border-white/[0.05] p-1.5 space-y-0.5">
                        {parts.map((part) => {
                          const isSelected = selectedPartId === part.id;
                          return (
                            <button
                              key={part.id}
                              type="button"
                              onClick={() => handleSelectFromDirectory(part)}
                              className={`flex w-full items-center justify-between rounded-lg px-2.5 py-1.5 text-left text-[11.5px] transition-all cursor-pointer ${
                                isSelected
                                  ? 'bg-[#c9a86a]/18 text-[#f7e7c6] font-medium border border-[#c9a86a]/40'
                                  : 'border border-transparent text-[#b8b4aa] hover:bg-white/[0.05] hover:text-white'
                              }`}
                            >
                              <span className="truncate pr-2">{part.shortName}</span>
                              {isSelected && (
                                <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-[#c9a86a]" />
                              )}
                            </button>
                          );
                        })}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </section>
      </div>
    </aside>
  );
};

export default PartInspector;
