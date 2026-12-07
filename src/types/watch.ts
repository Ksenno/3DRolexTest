export type WatchLayer = 'exterior' | 'dial' | 'movement' | 'bracelet';

export type LayerPreset = 'overview' | 'exterior' | 'dial' | 'movement' | 'bracelet';

export type Vec3 = [number, number, number];

export type PartId =
  // Exterior (9)
  | 'middle-case'
  | 'tachymeter-bezel'
  | 'sapphire-crystal'
  | 'crystal-gasket'
  | 'triplock-crown'
  | 'pusher-start-stop'
  | 'pusher-reset'
  | 'fluted-caseback'
  | 'caseback-gasket'
  // Dial & Hands (7)
  | 'dial-plate'
  | 'subdial-rings'
  | 'applied-arabic-numerals'
  | 'rolex-coronet'
  | 'hands-hour-minute'
  | 'hand-chrono-seconds'
  | 'hands-subdials'
  // Calibre 4130 Movement (12)
  | 'cal4130-mainplate'
  | 'cal4130-barrel'
  | 'cal4130-gear-train'
  | 'cal4130-balance-wheel'
  | 'cal4130-parachrom-hairspring'
  | 'cal4130-paraflex-shock'
  | 'cal4130-escapement'
  | 'cal4130-column-wheel'
  | 'cal4130-vertical-clutch'
  | 'cal4130-bridges'
  | 'cal4130-perpetual-rotor'
  | 'cal4130-reverser-wheels'
  // Oyster Bracelet & Clasp (5)
  | 'sel-end-links'
  | 'spring-bars'
  | 'oyster-links'
  | 'oysterlock-clasp'
  | 'easylink-extension';

export interface PartMetadata {
  id: PartId;
  name: string;
  shortName: string;
  layer: WatchLayer;
  layerLabel: string;
  material: string;
  dimensions: string;
  functionSummary: string;
  description: string;
  highlights: string[];
  /** Displacement vector at explode = 1.0 (in scene units, where 1 unit = 10 mm) */
  explodeOffset: Vec3;
  /** Optional Euler rotation offset [rx, ry, rz] in radians at explode = 1.0 */
  explodeRotation?: Vec3;
  /** Preferred camera position when assembled (explode ≈ 0) */
  cameraPosition: Vec3;
  /** Preferred OrbitControls target when assembled */
  cameraTarget: Vec3;
  /** Preferred camera position when exploded (explode ≈ 1) */
  explodedCameraPosition: Vec3;
  /** Preferred OrbitControls target when exploded */
  explodedCameraTarget: Vec3;
  /** Display sort order within its layer */
  order: number;
}

export interface PresetConfig {
  id: LayerPreset;
  label: string;
  shortLabel: string;
  subtitle: string;
  recommendedExplode: number;
  cameraPosition: Vec3;
  cameraTarget: Vec3;
  explodedCameraPosition: Vec3;
  explodedCameraTarget: Vec3;
}
