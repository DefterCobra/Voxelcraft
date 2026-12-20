/**
 * Canonical block identifiers stored in Chunk Uint8Array buffers.
 */
export const BlockId = {
  Air: 0,
  Grass: 1,
  Dirt: 2,
  Stone: 3,
  Sand: 4,
  Water: 5,
  WoodLog: 6,
  Leaves: 7,
  Bedrock: 8,
  Planks: 9,
  Cobblestone: 10,
  Glass: 11,
} as const;

export type BlockId = (typeof BlockId)[keyof typeof BlockId];

/**
 * Tile indices in the procedural texture atlas grid (4 columns x 4 rows).
 */
export const TextureTile = {
  GrassTop: 0,
  GrassSide: 1,
  Dirt: 2,
  Stone: 3,
  Sand: 4,
  Water: 5,
  LogTop: 6,
  LogSide: 7,
  Leaves: 8,
  Bedrock: 9,
  Planks: 10,
  Cobblestone: 11,
  Glass: 12,
} as const;

export type TextureTile = (typeof TextureTile)[keyof typeof TextureTile];

export const ATLAS_TILE_SIZE = 16;
export const ATLAS_COLUMNS = 4;
export const ATLAS_ROWS = 4;
export const ATLAS_WIDTH = ATLAS_TILE_SIZE * ATLAS_COLUMNS;
export const ATLAS_HEIGHT = ATLAS_TILE_SIZE * ATLAS_ROWS;

export interface UVRect {
  u0: number;
  v0: number;
  u1: number;
  v1: number;
}

export interface BlockFaceTextures {
  top: TextureTile;
  bottom: TextureTile;
  side: TextureTile;
}

export interface BlockDefinition {
  id: BlockId;
  name: string;
  transparent: boolean;
  solid: boolean;
  liquid: boolean;
  hardness: number;
  textures: BlockFaceTextures;
}

/**
 * Precomputed UV coordinates for each tile in the atlas.
 *
 * Three.js CanvasTexture defaults to `flipY = true`, meaning canvas row 0 (top)
 * maps to UV `v = 1.0`. We inset each tile edge by 0.5 texel (divided by atlas
 * dimension) to eliminate floating-point sampling bleed between adjacent tiles.
 */
const HALF_TEXEL_U = 0.05 / ATLAS_WIDTH;
const HALF_TEXEL_V = 0.05 / ATLAS_HEIGHT;

const TILE_UV_CACHE: UVRect[] = [];
for (let i = 0; i < ATLAS_COLUMNS * ATLAS_ROWS; i++) {
  const col = i % ATLAS_COLUMNS;
  const row = Math.floor(i / ATLAS_COLUMNS);

  const u0 = (col * ATLAS_TILE_SIZE) / ATLAS_WIDTH + HALF_TEXEL_U;
  const u1 = ((col + 1) * ATLAS_TILE_SIZE) / ATLAS_WIDTH - HALF_TEXEL_U;

  // Flip Y because CanvasTexture has flipY = true
  const v1 = 1 - (row * ATLAS_TILE_SIZE) / ATLAS_HEIGHT - HALF_TEXEL_V;
  const v0 = 1 - ((row + 1) * ATLAS_TILE_SIZE) / ATLAS_HEIGHT + HALF_TEXEL_V;

  TILE_UV_CACHE.push({ u0, v0, u1, v1 });
}

export function getTileUV(tile: TextureTile): UVRect {
  const uv = TILE_UV_CACHE[tile];
  if (!uv) {
    throw new Error(`Invalid texture tile index: ${tile}`);
  }
  return uv;
}

export const BLOCK_DEFINITIONS: Readonly<Record<BlockId, BlockDefinition>> = {
  [BlockId.Air]: {
    id: BlockId.Air,
    name: 'Air',
    transparent: true,
    solid: false,
    liquid: false,
    hardness: 0,
    textures: { top: TextureTile.Dirt, bottom: TextureTile.Dirt, side: TextureTile.Dirt },
  },
  [BlockId.Grass]: {
    id: BlockId.Grass,
    name: 'Grass',
    transparent: false,
    solid: true,
    liquid: false,
    hardness: 0.6,
    textures: { top: TextureTile.GrassTop, bottom: TextureTile.Dirt, side: TextureTile.GrassSide },
  },
  [BlockId.Dirt]: {
    id: BlockId.Dirt,
    name: 'Dirt',
    transparent: false,
    solid: true,
    liquid: false,
    hardness: 0.5,
    textures: { top: TextureTile.Dirt, bottom: TextureTile.Dirt, side: TextureTile.Dirt },
  },
  [BlockId.Stone]: {
    id: BlockId.Stone,
    name: 'Stone',
    transparent: false,
    solid: true,
    liquid: false,
    hardness: 1.5,
    textures: { top: TextureTile.Stone, bottom: TextureTile.Stone, side: TextureTile.Stone },
  },
  [BlockId.Sand]: {
    id: BlockId.Sand,
    name: 'Sand',
    transparent: false,
    solid: true,
    liquid: false,
    hardness: 0.5,
    textures: { top: TextureTile.Sand, bottom: TextureTile.Sand, side: TextureTile.Sand },
  },
  [BlockId.Water]: {
    id: BlockId.Water,
    name: 'Water',
    transparent: true,
    solid: false,
    liquid: true,
    hardness: 100,
    textures: { top: TextureTile.Water, bottom: TextureTile.Water, side: TextureTile.Water },
  },
  [BlockId.WoodLog]: {
    id: BlockId.WoodLog,
    name: 'Wood Log',
    transparent: false,
    solid: true,
    liquid: false,
    hardness: 2.0,
    textures: { top: TextureTile.LogTop, bottom: TextureTile.LogTop, side: TextureTile.LogSide },
  },
  [BlockId.Leaves]: {
    id: BlockId.Leaves,
    name: 'Leaves',
    transparent: true,
    solid: true,
    liquid: false,
    hardness: 0.2,
    textures: { top: TextureTile.Leaves, bottom: TextureTile.Leaves, side: TextureTile.Leaves },
  },
  [BlockId.Bedrock]: {
    id: BlockId.Bedrock,
    name: 'Bedrock',
    transparent: false,
    solid: true,
    liquid: false,
    hardness: Infinity,
    textures: { top: TextureTile.Bedrock, bottom: TextureTile.Bedrock, side: TextureTile.Bedrock },
  },
  [BlockId.Planks]: {
    id: BlockId.Planks,
    name: 'Planks',
    transparent: false,
    solid: true,
    liquid: false,
    hardness: 2.0,
    textures: { top: TextureTile.Planks, bottom: TextureTile.Planks, side: TextureTile.Planks },
  },
  [BlockId.Cobblestone]: {
    id: BlockId.Cobblestone,
    name: 'Cobblestone',
    transparent: false,
    solid: true,
    liquid: false,
    hardness: 2.0,
    textures: { top: TextureTile.Cobblestone, bottom: TextureTile.Cobblestone, side: TextureTile.Cobblestone },
  },
  [BlockId.Glass]: {
    id: BlockId.Glass,
    name: 'Glass',
    transparent: true,
    solid: true,
    liquid: false,
    hardness: 0.3,
    textures: { top: TextureTile.Glass, bottom: TextureTile.Glass, side: TextureTile.Glass },
  },
};

/**
 * Default hotbar ordering (keys 1–9).
 */
export const HOTBAR_BLOCKS: readonly BlockId[] = [
  BlockId.Grass,
  BlockId.Dirt,
  BlockId.Stone,
  BlockId.Cobblestone,
  BlockId.Planks,
  BlockId.WoodLog,
  BlockId.Leaves,
  BlockId.Sand,
  BlockId.Glass,
];

export function getBlockDef(id: number): BlockDefinition {
  const def = BLOCK_DEFINITIONS[id as BlockId];
  return def ?? BLOCK_DEFINITIONS[BlockId.Air];
}

export function isOpaque(id: number): boolean {
  return id !== BlockId.Air && !getBlockDef(id).transparent;
}

export function isSolid(id: number): boolean {
  return id !== BlockId.Air && getBlockDef(id).solid;
}

export function isLiquid(id: number): boolean {
  return getBlockDef(id).liquid;
}
