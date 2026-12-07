import * as THREE from 'three';

export interface WatchMaterials {
  whiteGoldPolished: THREE.MeshStandardMaterial;
  whiteGoldBrushed: THREE.MeshStandardMaterial;
  whiteGoldSatin: THREE.MeshStandardMaterial;
  blackDialMatte: THREE.MeshStandardMaterial;
  racingRed: THREE.MeshPhysicalMaterial;
  sapphireGlass: THREE.MeshPhysicalMaterial;
  gasketWhite: THREE.MeshPhysicalMaterial;
  gasketRubber: THREE.MeshStandardMaterial;
  chromalightLume: THREE.MeshStandardMaterial;
  rhodiumPerlage: THREE.MeshStandardMaterial;
  rhodiumGeneva: THREE.MeshStandardMaterial;
  goldBalance: THREE.MeshStandardMaterial;
  brassGear: THREE.MeshStandardMaterial;
  steelPolished: THREE.MeshStandardMaterial;
  steelBlued: THREE.MeshStandardMaterial;
  parachromBlue: THREE.MeshStandardMaterial;
  rubyJewel: THREE.MeshPhysicalMaterial;
  reverserRed: THREE.MeshStandardMaterial;
  crownLume: THREE.MeshStandardMaterial;
}

let cachedMaterials: WatchMaterials | null = null;
const createdTextures: THREE.Texture[] = [];

function createCanvas(width: number, height: number): HTMLCanvasElement | null {
  if (typeof document === 'undefined') return null;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  return canvas;
}

/**
 * Procedural directional brushed-metal texture for Oyster bracelet outer links & lug tops.
 */
function createLinearBrushedTexture(size = 512, contrast = 32): THREE.CanvasTexture | null {
  const canvas = createCanvas(size, size);
  if (!canvas) return null;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  ctx.fillStyle = '#808080';
  ctx.fillRect(0, 0, size, size);

  // Deterministic LCG for crisp repeatable brush lines
  let seed = 116509;
  const rand = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };

  for (let i = 0; i < 1800; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const len = 80 + rand() * 320;
    const shade = Math.round(128 + (rand() - 0.5) * contrast * 2);
    ctx.strokeStyle = `rgba(${shade}, ${shade}, ${shade}, ${0.22 + rand() * 0.35})`;
    ctx.lineWidth = 0.6 + rand() * 1.1;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x, y + len);
    ctx.stroke();
    if (y + len > size) {
      ctx.beginPath();
      ctx.moveTo(x, y - size);
      ctx.lineTo(x, y + len - size);
      ctx.stroke();
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(2, 2);
  tex.anisotropy = 8;
  tex.needsUpdate = true;
  createdTextures.push(tex);
  return tex;
}

/**
 * Procedural circular / radial satin-brushed texture for caseback center, rotor & subdials.
 */
function createCircularBrushedTexture(size = 512): THREE.CanvasTexture | null {
  const canvas = createCanvas(size, size);
  if (!canvas) return null;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  const cx = size / 2;
  const cy = size / 2;
  ctx.fillStyle = '#848484';
  ctx.fillRect(0, 0, size, size);

  let seed = 413001;
  const rand = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };

  for (let r = 4; r < size * 0.52; r += 0.9) {
    const shade = Math.round(115 + rand() * 45);
    ctx.strokeStyle = `rgba(${shade}, ${shade}, ${shade}, 0.45)`;
    ctx.lineWidth = 0.75;
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.stroke();
  }

  // Subtle anisotropic metallic sheen sectors
  const conic = ctx.createRadialGradient(cx, cy, 2, cx, cy, size * 0.5);
  conic.addColorStop(0, 'rgba(255,255,255,0.06)');
  conic.addColorStop(0.5, 'rgba(0,0,0,0.04)');
  conic.addColorStop(1, 'rgba(255,255,255,0.05)');
  ctx.fillStyle = conic;
  ctx.fillRect(0, 0, size, size);

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.anisotropy = 8;
  tex.needsUpdate = true;
  createdTextures.push(tex);
  return tex;
}

/**
 * Procedural Côtes de Genève (Geneva Stripes) bump & roughness texture for Calibre 4130 bridges.
 */
function createGenevaStripesTexture(size = 512): THREE.CanvasTexture | null {
  const canvas = createCanvas(size, size);
  if (!canvas) return null;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  ctx.fillStyle = '#808080';
  ctx.fillRect(0, 0, size, size);

  const stripeCount = 10;
  const stripeWidth = size / stripeCount;

  for (let s = 0; s < stripeCount; s++) {
    const x0 = s * stripeWidth;

    // Luminous directional gradient across each Geneva rib
    const grad = ctx.createLinearGradient(x0, 0, x0 + stripeWidth, 0);
    grad.addColorStop(0, '#5a5a5a');
    grad.addColorStop(0.14, '#c8c8c8');
    grad.addColorStop(0.52, '#969696');
    grad.addColorStop(0.88, '#dedede');
    grad.addColorStop(1, '#525252');
    ctx.fillStyle = grad;
    ctx.fillRect(x0, 0, stripeWidth, size);

    // Fine abrasive arc strokes inside each band
    ctx.save();
    ctx.beginPath();
    ctx.rect(x0, 0, stripeWidth, size);
    ctx.clip();

    ctx.strokeStyle = 'rgba(255, 255, 255, 0.14)';
    ctx.lineWidth = 0.7;
    const arcRadius = stripeWidth * 0.95;
    for (let y = -stripeWidth; y < size + stripeWidth; y += 3.2) {
      ctx.beginPath();
      ctx.arc(x0 + stripeWidth * 0.5, y, arcRadius, Math.PI * 0.12, Math.PI * 0.88);
      ctx.stroke();
    }
    ctx.restore();

    // Crisp rib boundary groove
    ctx.fillStyle = 'rgba(30, 30, 34, 0.55)';
    ctx.fillRect(x0, 0, 1.2, size);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(1.5, 1.5);
  tex.anisotropy = 8;
  tex.needsUpdate = true;
  createdTextures.push(tex);
  return tex;
}

/**
 * Procedural Perlage (overlapping circular graining) texture for Calibre 4130 mainplate.
 */
function createPerlageTexture(size = 512): THREE.CanvasTexture | null {
  const canvas = createCanvas(size, size);
  if (!canvas) return null;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  ctx.fillStyle = '#7e7e7e';
  ctx.fillRect(0, 0, size, size);

  const step = 26;
  const radius = 17;

  for (let row = -1; row <= size / step + 1; row++) {
    const offsetX = row % 2 === 0 ? 0 : step * 0.5;
    for (let col = -1; col <= size / step + 1; col++) {
      const cx = col * step + offsetX;
      const cy = row * step;

      const grad = ctx.createRadialGradient(cx - 3, cy - 3, 1, cx, cy, radius);
      grad.addColorStop(0, 'rgba(225,225,230,0.45)');
      grad.addColorStop(0.5, 'rgba(130,130,136,0.22)');
      grad.addColorStop(0.85, 'rgba(210,210,216,0.35)');
      grad.addColorStop(1, 'rgba(70,70,76,0.25)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(cx, cy, radius, 0, Math.PI * 2);
      ctx.fill();

      // Fine concentric swirl lines inside each perlage rosette
      for (let r = 3; r <= radius; r += 3.2) {
        ctx.strokeStyle = r % 6 < 3 ? 'rgba(245,245,250,0.24)' : 'rgba(60,60,65,0.2)';
        ctx.lineWidth = 0.65;
        ctx.beginPath();
        ctx.arc(cx, cy, r, 0, Math.PI * 2);
        ctx.stroke();
      }
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(2.2, 2.2);
  tex.anisotropy = 8;
  tex.needsUpdate = true;
  createdTextures.push(tex);
  return tex;
}

export function getWatchMaterials(): WatchMaterials {
  if (cachedMaterials) {
    return cachedMaterials;
  }

  const linearBrushed = createLinearBrushedTexture(512, 30);
  const circularBrushed = createCircularBrushedTexture(512);
  const genevaMap = createGenevaStripesTexture(512);
  const perlageMap = createPerlageTexture(512);

  cachedMaterials = {
    // 18k White Gold (Rolex warm rhodium-free alloy tint: #eae6de)
    whiteGoldPolished: new THREE.MeshStandardMaterial({
      color: new THREE.Color('#ece8e0'),
      metalness: 0.98,
      roughness: 0.075,
      envMapIntensity: 1.35,
    }),

    whiteGoldBrushed: new THREE.MeshStandardMaterial({
      color: new THREE.Color('#e4e0d8'),
      metalness: 0.95,
      roughness: 0.27,
      bumpMap: linearBrushed ?? undefined,
      bumpScale: 0.008,
      roughnessMap: linearBrushed ?? undefined,
      envMapIntensity: 1.15,
    }),

    whiteGoldSatin: new THREE.MeshStandardMaterial({
      color: new THREE.Color('#e2ded6'),
      metalness: 0.94,
      roughness: 0.31,
      bumpMap: circularBrushed ?? undefined,
      bumpScale: 0.007,
      roughnessMap: circularBrushed ?? undefined,
      envMapIntensity: 1.1,
    }),

    blackDialMatte: new THREE.MeshStandardMaterial({
      color: new THREE.Color('#101114'),
      metalness: 0.14,
      roughness: 0.52,
      envMapIntensity: 0.55,
    }),

    racingRed: new THREE.MeshPhysicalMaterial({
      color: new THREE.Color('#c81d25'),
      metalness: 0.08,
      roughness: 0.22,
      clearcoat: 0.85,
      clearcoatRoughness: 0.12,
      envMapIntensity: 1.0,
    }),

    sapphireGlass: new THREE.MeshPhysicalMaterial({
      color: new THREE.Color('#eef5ff'),
      metalness: 0.0,
      roughness: 0.03,
      transmission: 0.94,
      ior: 1.77,
      thickness: 0.18,
      transparent: true,
      opacity: 1,
      reflectivity: 0.9,
      clearcoat: 1.0,
      clearcoatRoughness: 0.02,
      envMapIntensity: 1.4,
      depthWrite: false,
    }),

    gasketWhite: new THREE.MeshPhysicalMaterial({
      color: new THREE.Color('#d8dde6'),
      metalness: 0.0,
      roughness: 0.35,
      transmission: 0.28,
      thickness: 0.08,
      transparent: true,
      opacity: 0.88,
    }),

    gasketRubber: new THREE.MeshStandardMaterial({
      color: new THREE.Color('#18191d'),
      metalness: 0.02,
      roughness: 0.82,
      envMapIntensity: 0.35,
    }),

    chromalightLume: new THREE.MeshStandardMaterial({
      color: new THREE.Color('#f4f6f2'),
      emissive: new THREE.Color('#2ad4ff'),
      emissiveIntensity: 0.05,
      metalness: 0.04,
      roughness: 0.28,
      toneMapped: false,
    }),

    rhodiumPerlage: new THREE.MeshStandardMaterial({
      color: new THREE.Color('#d4d7de'),
      metalness: 0.92,
      roughness: 0.28,
      bumpMap: perlageMap ?? undefined,
      bumpScale: 0.012,
      roughnessMap: perlageMap ?? undefined,
      envMapIntensity: 1.15,
    }),

    rhodiumGeneva: new THREE.MeshStandardMaterial({
      color: new THREE.Color('#dce0e6'),
      metalness: 0.94,
      roughness: 0.24,
      bumpMap: genevaMap ?? undefined,
      bumpScale: 0.015,
      roughnessMap: genevaMap ?? undefined,
      envMapIntensity: 1.25,
    }),

    goldBalance: new THREE.MeshStandardMaterial({
      color: new THREE.Color('#dfba62'),
      metalness: 0.97,
      roughness: 0.13,
      envMapIntensity: 1.35,
    }),

    brassGear: new THREE.MeshStandardMaterial({
      color: new THREE.Color('#cfa44b'),
      metalness: 0.93,
      roughness: 0.22,
      bumpMap: circularBrushed ?? undefined,
      bumpScale: 0.005,
      envMapIntensity: 1.2,
    }),

    steelPolished: new THREE.MeshStandardMaterial({
      color: new THREE.Color('#dce1e8'),
      metalness: 0.98,
      roughness: 0.09,
      envMapIntensity: 1.35,
    }),

    steelBlued: new THREE.MeshStandardMaterial({
      color: new THREE.Color('#1b4b9c'),
      metalness: 0.94,
      roughness: 0.16,
      envMapIntensity: 1.3,
    }),

    parachromBlue: new THREE.MeshStandardMaterial({
      color: new THREE.Color('#1e66e6'),
      emissive: new THREE.Color('#0c3b99'),
      emissiveIntensity: 0.18,
      metalness: 0.9,
      roughness: 0.16,
      envMapIntensity: 1.4,
    }),

    rubyJewel: new THREE.MeshPhysicalMaterial({
      color: new THREE.Color('#c80f42'),
      emissive: new THREE.Color('#4a0418'),
      emissiveIntensity: 0.2,
      metalness: 0.05,
      roughness: 0.08,
      transmission: 0.55,
      ior: 1.77,
      thickness: 0.06,
      clearcoat: 1.0,
      clearcoatRoughness: 0.04,
      envMapIntensity: 1.5,
    }),

    reverserRed: new THREE.MeshStandardMaterial({
      color: new THREE.Color('#b8182e'),
      metalness: 0.72,
      roughness: 0.26,
      bumpMap: circularBrushed ?? undefined,
      bumpScale: 0.006,
      envMapIntensity: 1.15,
    }),

    crownLume: new THREE.MeshStandardMaterial({
      color: new THREE.Color('#edf1f5'),
      emissive: new THREE.Color('#2ad4ff'),
      emissiveIntensity: 0.04,
      metalness: 0.35,
      roughness: 0.2,
      toneMapped: false,
    }),
  };

  return cachedMaterials;
}

/**
 * Switches Chromalight lume materials smoothly between crisp daylight ivory
 * and radiant Rolex Chromalight cyan-blue night luminescence.
 */
export function updateLumeMaterials(lumeMode: boolean): void {
  const mats = getWatchMaterials();

  if (lumeMode) {
    mats.chromalightLume.color.set('#5be6ff');
    mats.chromalightLume.emissive.set('#1ec8ff');
    mats.chromalightLume.emissiveIntensity = 2.35;

    mats.crownLume.color.set('#7be8ff');
    mats.crownLume.emissive.set('#22c2ff');
    mats.crownLume.emissiveIntensity = 1.55;
  } else {
    mats.chromalightLume.color.set('#f4f6f2');
    mats.chromalightLume.emissive.set('#2ad4ff');
    mats.chromalightLume.emissiveIntensity = 0.05;

    mats.crownLume.color.set('#edf1f5');
    mats.crownLume.emissive.set('#2ad4ff');
    mats.crownLume.emissiveIntensity = 0.04;
  }
}

export function disposeWatchMaterials(): void {
  if (cachedMaterials) {
    (Object.values(cachedMaterials) as THREE.Material[]).forEach((mat) => mat.dispose());
    cachedMaterials = null;
  }
  createdTextures.forEach((tex) => tex.dispose());
  createdTextures.length = 0;
}
