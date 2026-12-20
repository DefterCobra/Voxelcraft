import * as THREE from 'three';
import {
  ATLAS_COLUMNS,
  ATLAS_HEIGHT,
  ATLAS_TILE_SIZE,
  ATLAS_WIDTH,
  TextureTile,
} from '../world/BlockRegistry';

/**
 * Deterministic PRNG (Mulberry32) so procedural pixel art stays crisp and identical every load.
 */
function createRng(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function clampByte(n: number): number {
  return Math.max(0, Math.min(255, Math.round(n)));
}

function fillPixel(
  ctx: CanvasRenderingContext2D,
  ox: number,
  oy: number,
  x: number,
  y: number,
  r: number,
  g: number,
  b: number,
  a = 1,
): void {
  ctx.fillStyle = a < 1
    ? `rgba(${clampByte(r)},${clampByte(g)},${clampByte(b)},${a})`
    : `rgb(${clampByte(r)},${clampByte(g)},${clampByte(b)})`;
  ctx.fillRect(ox + x, oy + y, 1, 1);
}

function tileOrigin(tile: TextureTile): [number, number] {
  const col = tile % ATLAS_COLUMNS;
  const row = Math.floor(tile / ATLAS_COLUMNS);
  return [col * ATLAS_TILE_SIZE, row * ATLAS_TILE_SIZE];
}

function drawNoiseTile(
  ctx: CanvasRenderingContext2D,
  tile: TextureTile,
  base: [number, number, number],
  variance: number,
  seed: number,
  alpha = 1,
): void {
  const [ox, oy] = tileOrigin(tile);
  const rng = createRng(seed);
  for (let y = 0; y < ATLAS_TILE_SIZE; y++) {
    for (let x = 0; x < ATLAS_TILE_SIZE; x++) {
      const delta = (rng() - 0.5) * 2 * variance;
      fillPixel(ctx, ox, oy, x, y, base[0] + delta, base[1] + delta, base[2] + delta, alpha);
    }
  }
}

function drawGrassTop(ctx: CanvasRenderingContext2D): void {
  const [ox, oy] = tileOrigin(TextureTile.GrassTop);
  const rng = createRng(101);
  for (let y = 0; y < ATLAS_TILE_SIZE; y++) {
    for (let x = 0; x < ATLAS_TILE_SIZE; x++) {
      const n = (rng() - 0.5) * 28;
      const blade = rng() < 0.14 ? 16 : 0;
      fillPixel(ctx, ox, oy, x, y, 89 + n, 152 + n + blade, 57 + n * 0.6);
    }
  }
}

function drawGrassSide(ctx: CanvasRenderingContext2D): void {
  const [ox, oy] = tileOrigin(TextureTile.GrassSide);
  const rng = createRng(102);

  // Dirt base
  for (let y = 0; y < ATLAS_TILE_SIZE; y++) {
    for (let x = 0; x < ATLAS_TILE_SIZE; x++) {
      const n = (rng() - 0.5) * 26;
      const speck = rng() < 0.08 ? -20 : 0;
      fillPixel(ctx, ox, oy, x, y, 134 + n + speck, 96 + n * 0.8 + speck, 67 + n * 0.6 + speck);
    }
  }

  // Hanging grass edge along top rows
  for (let x = 0; x < ATLAS_TILE_SIZE; x++) {
    const depth = 3 + Math.floor(rng() * 3);
    for (let y = 0; y < depth; y++) {
      const n = (rng() - 0.5) * 24;
      const shade = y === depth - 1 ? -14 : 0;
      fillPixel(ctx, ox, oy, x, y, 88 + n + shade, 148 + n + shade, 55 + n * 0.5 + shade);
    }
  }
}

function drawDirt(ctx: CanvasRenderingContext2D): void {
  const [ox, oy] = tileOrigin(TextureTile.Dirt);
  const rng = createRng(103);
  for (let y = 0; y < ATLAS_TILE_SIZE; y++) {
    for (let x = 0; x < ATLAS_TILE_SIZE; x++) {
      const n = (rng() - 0.5) * 26;
      const pebble = rng() < 0.06 ? -24 : rng() > 0.94 ? 18 : 0;
      fillPixel(ctx, ox, oy, x, y, 134 + n + pebble, 96 + n * 0.8 + pebble, 67 + n * 0.6 + pebble);
    }
  }
}

function drawStone(ctx: CanvasRenderingContext2D): void {
  const [ox, oy] = tileOrigin(TextureTile.Stone);
  const rng = createRng(104);
  for (let y = 0; y < ATLAS_TILE_SIZE; y++) {
    for (let x = 0; x < ATLAS_TILE_SIZE; x++) {
      const n = (rng() - 0.5) * 24;
      const band = Math.sin((x + y * 0.5) * 0.9) * 6;
      const v = 132 + n + band;
      fillPixel(ctx, ox, oy, x, y, v, v, v + 2);
    }
  }
}

function drawSand(ctx: CanvasRenderingContext2D): void {
  const [ox, oy] = tileOrigin(TextureTile.Sand);
  const rng = createRng(105);
  for (let y = 0; y < ATLAS_TILE_SIZE; y++) {
    for (let x = 0; x < ATLAS_TILE_SIZE; x++) {
      const n = (rng() - 0.5) * 18;
      const speckle = rng() < 0.1 ? -14 : 0;
      fillPixel(ctx, ox, oy, x, y, 222 + n + speckle, 206 + n + speckle, 152 + n + speckle);
    }
  }
}

function drawWater(ctx: CanvasRenderingContext2D): void {
  const [ox, oy] = tileOrigin(TextureTile.Water);
  const rng = createRng(106);
  for (let y = 0; y < ATLAS_TILE_SIZE; y++) {
    for (let x = 0; x < ATLAS_TILE_SIZE; x++) {
      const ripple = Math.sin(x * 0.8 + y * 0.4) * 10 + (rng() - 0.5) * 8;
      const foam = rng() < 0.04 ? 32 : 0;
      fillPixel(ctx, ox, oy, x, y, 42 + ripple + foam, 118 + ripple + foam, 208 + ripple * 0.6 + foam, 0.72);
    }
  }
}

function drawLogTop(ctx: CanvasRenderingContext2D): void {
  const [ox, oy] = tileOrigin(TextureTile.LogTop);
  const rng = createRng(107);
  const cx = 7.5;
  const cy = 7.5;
  for (let y = 0; y < ATLAS_TILE_SIZE; y++) {
    for (let x = 0; x < ATLAS_TILE_SIZE; x++) {
      const dx = Math.abs(x - cx);
      const dy = Math.abs(y - cy);
      const dist = Math.max(dx, dy);
      const n = (rng() - 0.5) * 16;

      if (dist > 6.4) {
        // Outer bark rim
        fillPixel(ctx, ox, oy, x, y, 92 + n, 68 + n * 0.7, 42 + n * 0.5);
      } else {
        // Concentric growth rings
        const ring = Math.floor(dist) % 2 === 0 ? 12 : -10;
        fillPixel(ctx, ox, oy, x, y, 174 + ring + n, 140 + ring + n * 0.8, 92 + ring + n * 0.5);
      }
    }
  }
}

function drawLogSide(ctx: CanvasRenderingContext2D): void {
  const [ox, oy] = tileOrigin(TextureTile.LogSide);
  const rng = createRng(108);
  for (let y = 0; y < ATLAS_TILE_SIZE; y++) {
    for (let x = 0; x < ATLAS_TILE_SIZE; x++) {
      const ridge = (x % 4 === 0 ? -18 : x % 4 === 2 ? 12 : 0);
      const n = (rng() - 0.5) * 18;
      fillPixel(ctx, ox, oy, x, y, 102 + ridge + n, 76 + ridge * 0.8 + n * 0.7, 48 + ridge * 0.5 + n * 0.5);
    }
  }
}

function drawLeaves(ctx: CanvasRenderingContext2D): void {
  const [ox, oy] = tileOrigin(TextureTile.Leaves);
  const rng = createRng(109);
  for (let y = 0; y < ATLAS_TILE_SIZE; y++) {
    for (let x = 0; x < ATLAS_TILE_SIZE; x++) {
      const r = rng();
      if (r < 0.18) {
        // Transparent gap so sunlight peeks through canopy
        continue;
      }
      const n = (rng() - 0.5) * 32;
      const highlight = r > 0.82 ? 20 : 0;
      fillPixel(ctx, ox, oy, x, y, 56 + n + highlight, 122 + n + highlight, 44 + n * 0.6, 1);
    }
  }
}

function drawBedrock(ctx: CanvasRenderingContext2D): void {
  drawNoiseTile(ctx, TextureTile.Bedrock, [64, 64, 68], 44, 110);
}

function drawPlanks(ctx: CanvasRenderingContext2D): void {
  const [ox, oy] = tileOrigin(TextureTile.Planks);
  const rng = createRng(111);
  for (let y = 0; y < ATLAS_TILE_SIZE; y++) {
    const seam = y % 4 === 0;
    const plankShift = (Math.floor(y / 4) % 2) * 8;
    for (let x = 0; x < ATLAS_TILE_SIZE; x++) {
      const vSeam = (x + plankShift) % 16 === 0 && !seam;
      const n = (rng() - 0.5) * 14;
      const grain = Math.sin(x * 0.7) * 5;
      if (seam || vSeam) {
        fillPixel(ctx, ox, oy, x, y, 124 + n, 92 + n * 0.8, 52 + n * 0.5);
      } else {
        fillPixel(ctx, ox, oy, x, y, 178 + grain + n, 140 + grain + n * 0.8, 86 + grain * 0.5 + n * 0.5);
      }
    }
  }
}

function drawCobblestone(ctx: CanvasRenderingContext2D): void {
  const [ox, oy] = tileOrigin(TextureTile.Cobblestone);
  const rng = createRng(112);

  // Mortar background
  for (let y = 0; y < ATLAS_TILE_SIZE; y++) {
    for (let x = 0; x < ATLAS_TILE_SIZE; x++) {
      const n = (rng() - 0.5) * 14;
      fillPixel(ctx, ox, oy, x, y, 82 + n, 82 + n, 84 + n);
    }
  }

  // Hand-placed stone rectangles
  const stones: Array<[number, number, number, number, number]> = [
    [1, 1, 6, 4, 148],
    [8, 1, 7, 3, 134],
    [1, 6, 4, 4, 128],
    [6, 5, 5, 5, 156],
    [12, 5, 3, 5, 138],
    [1, 11, 7, 4, 142],
    [9, 11, 6, 4, 150],
  ];

  for (const [sx, sy, sw, sh, shade] of stones) {
    for (let y = sy; y < sy + sh; y++) {
      for (let x = sx; x < sx + sw; x++) {
        const edge = x === sx || y === sy ? 16 : x === sx + sw - 1 || y === sy + sh - 1 ? -16 : 0;
        const n = (rng() - 0.5) * 16;
        const v = shade + edge + n;
        fillPixel(ctx, ox, oy, x, y, v, v, v + 2);
      }
    }
  }
}

function drawGlass(ctx: CanvasRenderingContext2D): void {
  const [ox, oy] = tileOrigin(TextureTile.Glass);
  for (let y = 0; y < ATLAS_TILE_SIZE; y++) {
    for (let x = 0; x < ATLAS_TILE_SIZE; x++) {
      const border = x === 0 || y === 0 || x === 15 || y === 15;
      const glint = (x + y === 5 || x + y === 6) && x > 1 && x < 7;
      if (border) {
        fillPixel(ctx, ox, oy, x, y, 185, 226, 240, 0.92);
      } else if (glint) {
        fillPixel(ctx, ox, oy, x, y, 232, 248, 255, 0.7);
      } else {
        fillPixel(ctx, ox, oy, x, y, 196, 235, 248, 0.14);
      }
    }
  }
}

export interface TextureAtlasResult {
  canvas: HTMLCanvasElement;
  texture: THREE.CanvasTexture;
}

/**
 * Generates the procedural 16x16 pixel-art texture atlas on an offscreen canvas.
 */
export function createTextureAtlas(): TextureAtlasResult {
  const canvas = document.createElement('canvas');
  canvas.width = ATLAS_WIDTH;
  canvas.height = ATLAS_HEIGHT;

  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Could not initialize 2D canvas context for texture atlas.');
  }

  ctx.clearRect(0, 0, canvas.width, canvas.height);

  drawGrassTop(ctx);
  drawGrassSide(ctx);
  drawDirt(ctx);
  drawStone(ctx);
  drawSand(ctx);
  drawWater(ctx);
  drawLogTop(ctx);
  drawLogSide(ctx);
  drawLeaves(ctx);
  drawBedrock(ctx);
  drawPlanks(ctx);
  drawCobblestone(ctx);
  drawGlass(ctx);

  const texture = new THREE.CanvasTexture(canvas);
  texture.magFilter = THREE.NearestFilter;
  texture.minFilter = THREE.NearestFilter;
  texture.generateMipmaps = false;
  texture.wrapS = THREE.ClampToEdgeWrapping;
  texture.wrapT = THREE.ClampToEdgeWrapping;
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.needsUpdate = true;

  return { canvas, texture };
}
