import { BlockId } from './BlockRegistry';

export const CHUNK_SIZE = 16;
export const CHUNK_HEIGHT = 128;
export const CHUNK_VOLUME = CHUNK_SIZE * CHUNK_HEIGHT * CHUNK_SIZE;

/**
 * Pure voxel storage for a 16x128x16 column of the world.
 * Memory layout: index = (y * CHUNK_SIZE + z) * CHUNK_SIZE + x
 */
export class Chunk {
  public readonly cx: number;
  public readonly cz: number;
  public readonly blocks: Uint8Array;
  public dirty = true;

  constructor(cx: number, cz: number) {
    this.cx = cx;
    this.cz = cz;
    this.blocks = new Uint8Array(CHUNK_VOLUME);
  }

  public static inBounds(x: number, y: number, z: number): boolean {
    return (
      x >= 0 &&
      x < CHUNK_SIZE &&
      y >= 0 &&
      y < CHUNK_HEIGHT &&
      z >= 0 &&
      z < CHUNK_SIZE
    );
  }

  public static index(x: number, y: number, z: number): number {
    return (y * CHUNK_SIZE + z) * CHUNK_SIZE + x;
  }

  public getBlock(x: number, y: number, z: number): BlockId {
    if (!Chunk.inBounds(x, y, z)) {
      return BlockId.Air;
    }
    return (this.blocks[Chunk.index(x, y, z)] ?? BlockId.Air) as BlockId;
  }

  public setBlock(x: number, y: number, z: number, id: BlockId): void {
    if (!Chunk.inBounds(x, y, z)) {
      return;
    }
    const idx = Chunk.index(x, y, z);
    if (this.blocks[idx] !== id) {
      this.blocks[idx] = id;
      this.dirty = true;
    }
  }

  public getWorldX(): number {
    return this.cx * CHUNK_SIZE;
  }

  public getWorldZ(): number {
    return this.cz * CHUNK_SIZE;
  }
}
