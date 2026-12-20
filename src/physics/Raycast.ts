import { BlockId, isSolid } from '../world/BlockRegistry';
import { CHUNK_HEIGHT } from '../world/Chunk';

export type VoxelLookup = (wx: number, wy: number, wz: number) => BlockId;

export interface RaycastHit {
  x: number;
  y: number;
  z: number;
  normalX: number;
  normalY: number;
  normalZ: number;
  distance: number;
  blockId: BlockId;
}

/**
 * Casts a ray through the integer voxel grid using the Amanatides & Woo DDA algorithm.
 * Returns the first solid (non-air, non-liquid) block hit within `maxDistance`, or null.
 */
export function raycastVoxels(
  originX: number,
  originY: number,
  originZ: number,
  dirX: number,
  dirY: number,
  dirZ: number,
  maxDistance: number,
  getBlock: VoxelLookup,
): RaycastHit | null {
  const dirLen = Math.hypot(dirX, dirY, dirZ);
  if (dirLen === 0) {
    return null;
  }

  const dx = dirX / dirLen;
  const dy = dirY / dirLen;
  const dz = dirZ / dirLen;

  // Current voxel coordinates
  let x = Math.floor(originX);
  let y = Math.floor(originY);
  let z = Math.floor(originZ);

  // Step direction (+1 or -1) along each axis
  const stepX = dx > 0 ? 1 : dx < 0 ? -1 : 0;
  const stepY = dy > 0 ? 1 : dy < 0 ? -1 : 0;
  const stepZ = dz > 0 ? 1 : dz < 0 ? -1 : 0;

  // Parametric distance along ray required to cross one full voxel along each axis
  const tDeltaX = stepX !== 0 ? Math.abs(1 / dx) : Infinity;
  const tDeltaY = stepY !== 0 ? Math.abs(1 / dy) : Infinity;
  const tDeltaZ = stepZ !== 0 ? Math.abs(1 / dz) : Infinity;

  // Distance along ray to the first voxel boundary on each axis
  let tMaxX = stepX > 0 ? (x + 1 - originX) * tDeltaX : stepX < 0 ? (originX - x) * tDeltaX : Infinity;
  let tMaxY = stepY > 0 ? (y + 1 - originY) * tDeltaY : stepY < 0 ? (originY - y) * tDeltaY : Infinity;
  let tMaxZ = stepZ > 0 ? (z + 1 - originZ) * tDeltaZ : stepZ < 0 ? (originZ - z) * tDeltaZ : Infinity;

  let normalX = 0;
  let normalY = 0;
  let normalZ = 0;
  let distance = 0;

  while (distance <= maxDistance) {
    if (y >= 0 && y < CHUNK_HEIGHT) {
      const id = getBlock(x, y, z);
      if (isSolid(id)) {
        return {
          x,
          y,
          z,
          normalX,
          normalY,
          normalZ,
          distance,
          blockId: id,
        };
      }
    }

    // Advance to the nearest next voxel boundary
    if (tMaxX < tMaxY) {
      if (tMaxX < tMaxZ) {
        x += stepX;
        distance = tMaxX;
        tMaxX += tDeltaX;
        normalX = -stepX;
        normalY = 0;
        normalZ = 0;
      } else {
        z += stepZ;
        distance = tMaxZ;
        tMaxZ += tDeltaZ;
        normalX = 0;
        normalY = 0;
        normalZ = -stepZ;
      }
    } else if (tMaxY < tMaxZ) {
      y += stepY;
      distance = tMaxY;
      tMaxY += tDeltaY;
      normalX = 0;
      normalY = -stepY;
      normalZ = 0;
    } else {
      z += stepZ;
      distance = tMaxZ;
      tMaxZ += tDeltaZ;
      normalX = 0;
      normalY = 0;
      normalZ = -stepZ;
    }
  }

  return null;
}
