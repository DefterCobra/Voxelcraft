import { BlockId } from './BlockRegistry';
import { Chunk, CHUNK_HEIGHT, CHUNK_SIZE } from './Chunk';

export const SEA_LEVEL = 32;

/**
 * Deterministic 2D integer hash returning a value in [0, 1).
 */
function hash2D(seed: number, x: number, z: number): number {
  let h = (Math.imul(x, 374761393) + Math.imul(z, 668265263) + Math.imul(seed, 1442695041)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h = h ^ (h >>> 16);
  return (h >>> 0) / 4294967296;
}

/**
 * Smoothstep fade curve: 6t^5 - 15t^4 + 10t^3
 */
function fade(t: number): number {
  return t * t * t * (t * (t * 6 - 15) + 10);
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

/**
 * 2D Perlin gradient table (8 unit/diagonal directions).
 */
const GRADIENTS: readonly [number, number][] = [
  [1, 0],
  [-1, 0],
  [0, 1],
  [0, -1],
  [Math.SQRT1_2, Math.SQRT1_2],
  [-Math.SQRT1_2, Math.SQRT1_2],
  [Math.SQRT1_2, -Math.SQRT1_2],
  [-Math.SQRT1_2, -Math.SQRT1_2],
];

function dotGridGradient(seed: number, ix: number, iz: number, x: number, z: number): number {
  const idx = Math.floor(hash2D(seed, ix, iz) * GRADIENTS.length);
  const grad = GRADIENTS[idx]!;
  return grad[0] * (x - ix) + grad[1] * (z - iz);
}

/**
 * Seeded 2D Perlin noise returning values roughly in [-1, 1].
 */
function perlin2D(seed: number, x: number, z: number): number {
  const x0 = Math.floor(x);
  const z0 = Math.floor(z);
  const x1 = x0 + 1;
  const z1 = z0 + 1;

  const sx = fade(x - x0);
  const sz = fade(z - z0);

  const n00 = dotGridGradient(seed, x0, z0, x, z);
  const n10 = dotGridGradient(seed, x1, z0, x, z);
  const n01 = dotGridGradient(seed, x0, z1, x, z);
  const n11 = dotGridGradient(seed, x1, z1, x, z);

  const ix0 = lerp(n00, n10, sx);
  const ix1 = lerp(n01, n11, sx);
  return lerp(ix0, ix1, sz);
}

/**
 * Fractional Brownian Motion (multi-octave Perlin noise).
 */
function fbm2D(
  seed: number,
  x: number,
  z: number,
  octaves: number,
  lacunarity = 2.0,
  gain = 0.5,
): number {
  let sum = 0;
  let amplitude = 1;
  let frequency = 1;
  let maxAmp = 0;

  for (let i = 0; i < octaves; i++) {
    sum += perlin2D(seed + i * 101, x * frequency, z * frequency) * amplitude;
    maxAmp += amplitude;
    amplitude *= gain;
    frequency *= lacunarity;
  }

  return sum / maxAmp;
}

/**
 * Generates terrain height, biome strata, water, and cross-chunk deterministic trees.
 */
export class TerrainGenerator {
  public readonly seed: number;

  constructor(seed = 1337) {
    this.seed = seed | 0;
  }

  /**
   * Computes deterministic terrain surface elevation for world coordinate (wx, wz).
   */
  public getHeight(wx: number, wz: number): number {
    const continental = fbm2D(this.seed, wx * 0.0045, wz * 0.0045, 3);
    const hills = fbm2D(this.seed + 17, wx * 0.015, wz * 0.015, 4);
    const ridgeRaw = 1 - Math.abs(fbm2D(this.seed + 53, wx * 0.007, wz * 0.007, 3));
    const mountainMask = Math.max(0, Math.min(1, (continental - 0.15) * 2.2));

    const height =
      SEA_LEVEL +
      2 +
      continental * 16 +
      hills * 10 +
      mountainMask * Math.pow(ridgeRaw, 2) * 28;

    return Math.max(4, Math.min(CHUNK_HEIGHT - 16, Math.round(height)));
  }

  /**
   * Biome moisture signal in [0, 1] used to modulate forest tree density.
   */
  public getMoisture(wx: number, wz: number): number {
    return (fbm2D(this.seed + 313, wx * 0.01, wz * 0.01, 2) + 1) * 0.5;
  }

  private isTreeOrigin(wx: number, wz: number, surfaceY: number): boolean {
    // Only grow trees on grassy land well above sea level and below stone peaks
    if (surfaceY <= SEA_LEVEL + 2 || surfaceY >= 58) {
      return false;
    }

    const moisture = this.getMoisture(wx, wz);
    const threshold = 0.012 + moisture * 0.022;
    const roll = hash2D(this.seed + 777, wx, wz);
    if (roll >= threshold) {
      return false;
    }

    // Simple spacing rule: check immediate 3x3 neighborhood so trunks never touch
    for (let dz = -2; dz <= 2; dz++) {
      for (let dx = -2; dx <= 2; dx++) {
        if (dx === 0 && dz === 0) continue;
        const nRoll = hash2D(this.seed + 777, wx + dx, wz + dz);
        if (nRoll < roll) {
          return false;
        }
      }
    }

    return true;
  }

  /**
   * Populates the given chunk deterministically using seeded 2D noise and layered strata.
   */
  public populateChunk(chunk: Chunk): void {
    const worldX = chunk.getWorldX();
    const worldZ = chunk.getWorldZ();

    // 1. Base terrain strata and water
    for (let lz = 0; lz < CHUNK_SIZE; lz++) {
      const wz = worldZ + lz;
      for (let lx = 0; lx < CHUNK_SIZE; lx++) {
        const wx = worldX + lx;
        const h = this.getHeight(wx, wz);

        const isBeach = h <= SEA_LEVEL + 2;
        const isPeak = h >= 60;

        for (let y = 0; y < CHUNK_HEIGHT; y++) {
          if (y === 0) {
            chunk.setBlock(lx, y, lz, BlockId.Bedrock);
          } else if (y < h - 3) {
            chunk.setBlock(lx, y, lz, BlockId.Stone);
          } else if (y < h) {
            if (isPeak) {
              chunk.setBlock(lx, y, lz, BlockId.Stone);
            } else if (isBeach) {
              chunk.setBlock(lx, y, lz, BlockId.Sand);
            } else {
              chunk.setBlock(lx, y, lz, BlockId.Dirt);
            }
          } else if (y === h) {
            if (isPeak) {
              chunk.setBlock(lx, y, lz, BlockId.Stone);
            } else if (isBeach) {
              chunk.setBlock(lx, y, lz, BlockId.Sand);
            } else {
              chunk.setBlock(lx, y, lz, BlockId.Grass);
            }
          } else if (y <= SEA_LEVEL) {
            chunk.setBlock(lx, y, lz, BlockId.Water);
          } else {
            break;
          }
        }
      }
    }

    // 2. Deterministic trees (including roots up to 2 blocks outside chunk bounds
    //    so canopies seamlessly bridge chunk borders regardless of load order).
    const margin = 2;
    for (let tz = -margin; tz < CHUNK_SIZE + margin; tz++) {
      const wz = worldZ + tz;
      for (let tx = -margin; tx < CHUNK_SIZE + margin; tx++) {
        const wx = worldX + tx;
        const baseY = this.getHeight(wx, wz);

        if (!this.isTreeOrigin(wx, wz, baseY)) {
          continue;
        }

        const trunkHeight = 4 + Math.floor(hash2D(this.seed + 999, wx, wz) * 3); // 4..6
        const topY = baseY + trunkHeight;

        // Place leaf canopy first so trunk overwrites center safely
        for (let dy = trunkHeight - 2; dy <= trunkHeight + 1; dy++) {
          const ly = baseY + dy;
          if (ly >= CHUNK_HEIGHT) continue;
          const radius = dy >= trunkHeight + 1 ? 1 : 2;

          for (let dz = -radius; dz <= radius; dz++) {
            for (let dx = -radius; dx <= radius; dx++) {
              // Trim outer corners for a rounded canopy
              if (radius === 2 && Math.abs(dx) === 2 && Math.abs(dz) === 2) {
                const cornerKeep = hash2D(this.seed + 555 + dy, wx + dx, wz + dz) > 0.65;
                if (!cornerKeep) continue;
              }
              const cx = tx + dx;
              const cz = tz + dz;
              if (Chunk.inBounds(cx, ly, cz) && chunk.getBlock(cx, ly, cz) === BlockId.Air) {
                chunk.setBlock(cx, ly, cz, BlockId.Leaves);
              }
            }
          }
        }

        // Place trunk
        for (let y = baseY + 1; y <= topY; y++) {
          if (Chunk.inBounds(tx, y, tz)) {
            chunk.setBlock(tx, y, tz, BlockId.WoodLog);
          }
        }

        // Ensure dirt sits underneath the trunk root
        if (Chunk.inBounds(tx, baseY, tz)) {
          chunk.setBlock(tx, baseY, tz, BlockId.Dirt);
        }
      }
    }

    chunk.dirty = true;
  }
}
