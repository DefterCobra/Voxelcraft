import * as THREE from 'three';
import {
  BlockId,
  getBlockDef,
  getTileUV,
  isOpaque,
  TextureTile,
} from '../world/BlockRegistry';
import { Chunk, CHUNK_HEIGHT, CHUNK_SIZE } from '../world/Chunk';

/**
 * World-space block lookup used for cross-chunk face culling and AO sampling.
 */
export type BlockGetter = (wx: number, wy: number, wz: number) => BlockId;

interface FaceCorner {
  pos: readonly [number, number, number];
  uv: readonly [number, number];
  /** Neighbor offsets (in the plane adjacent to the face) for vertex AO sampling */
  side1: readonly [number, number, number];
  side2: readonly [number, number, number];
  corner: readonly [number, number, number];
}

interface FaceDef {
  dir: readonly [number, number, number];
  faceType: 'top' | 'bottom' | 'side';
  /** Directional sunlight factor for crisp 3D depth */
  shade: number;
  corners: readonly [FaceCorner, FaceCorner, FaceCorner, FaceCorner];
}

/**
 * Six axis-aligned cube faces with outward CCW vertex winding.
 * Verified via (c1 - c0) x (c2 - c0) pointing in the direction of `dir`.
 */
const FACES: readonly FaceDef[] = [
  {
    // +Y (Top)
    dir: [0, 1, 0],
    faceType: 'top',
    shade: 1.0,
    corners: [
      { pos: [0, 1, 1], uv: [0, 0], side1: [-1, 1, 0], side2: [0, 1, 1], corner: [-1, 1, 1] },
      { pos: [1, 1, 1], uv: [1, 0], side1: [1, 1, 0], side2: [0, 1, 1], corner: [1, 1, 1] },
      { pos: [1, 1, 0], uv: [1, 1], side1: [1, 1, 0], side2: [0, 1, -1], corner: [1, 1, -1] },
      { pos: [0, 1, 0], uv: [0, 1], side1: [-1, 1, 0], side2: [0, 1, -1], corner: [-1, 1, -1] },
    ],
  },
  {
    // -Y (Bottom)
    dir: [0, -1, 0],
    faceType: 'bottom',
    shade: 0.56,
    corners: [
      { pos: [0, 0, 0], uv: [0, 0], side1: [-1, -1, 0], side2: [0, -1, -1], corner: [-1, -1, -1] },
      { pos: [1, 0, 0], uv: [1, 0], side1: [1, -1, 0], side2: [0, -1, -1], corner: [1, -1, -1] },
      { pos: [1, 0, 1], uv: [1, 1], side1: [1, -1, 0], side2: [0, -1, 1], corner: [1, -1, 1] },
      { pos: [0, 0, 1], uv: [0, 1], side1: [-1, -1, 0], side2: [0, -1, 1], corner: [-1, -1, 1] },
    ],
  },
  {
    // +X (East)
    dir: [1, 0, 0],
    faceType: 'side',
    shade: 0.78,
    corners: [
      { pos: [1, 0, 1], uv: [0, 0], side1: [1, -1, 0], side2: [1, 0, 1], corner: [1, -1, 1] },
      { pos: [1, 0, 0], uv: [1, 0], side1: [1, -1, 0], side2: [1, 0, -1], corner: [1, -1, -1] },
      { pos: [1, 1, 0], uv: [1, 1], side1: [1, 1, 0], side2: [1, 0, -1], corner: [1, 1, -1] },
      { pos: [1, 1, 1], uv: [0, 1], side1: [1, 1, 0], side2: [1, 0, 1], corner: [1, 1, 1] },
    ],
  },
  {
    // -X (West)
    dir: [-1, 0, 0],
    faceType: 'side',
    shade: 0.78,
    corners: [
      { pos: [0, 0, 0], uv: [0, 0], side1: [-1, -1, 0], side2: [-1, 0, -1], corner: [-1, -1, -1] },
      { pos: [0, 0, 1], uv: [1, 0], side1: [-1, -1, 0], side2: [-1, 0, 1], corner: [-1, -1, 1] },
      { pos: [0, 1, 1], uv: [1, 1], side1: [-1, 1, 0], side2: [-1, 0, 1], corner: [-1, 1, 1] },
      { pos: [0, 1, 0], uv: [0, 1], side1: [-1, 1, 0], side2: [-1, 0, -1], corner: [-1, 1, -1] },
    ],
  },
  {
    // +Z (South)
    dir: [0, 0, 1],
    faceType: 'side',
    shade: 0.88,
    corners: [
      { pos: [0, 0, 1], uv: [0, 0], side1: [-1, 0, 1], side2: [0, -1, 1], corner: [-1, -1, 1] },
      { pos: [1, 0, 1], uv: [1, 0], side1: [1, 0, 1], side2: [0, -1, 1], corner: [1, -1, 1] },
      { pos: [1, 1, 1], uv: [1, 1], side1: [1, 0, 1], side2: [0, 1, 1], corner: [1, 1, 1] },
      { pos: [0, 1, 1], uv: [0, 1], side1: [-1, 0, 1], side2: [0, 1, 1], corner: [-1, 1, 1] },
    ],
  },
  {
    // -Z (North)
    dir: [0, 0, -1],
    faceType: 'side',
    shade: 0.88,
    corners: [
      { pos: [1, 0, 0], uv: [0, 0], side1: [1, 0, -1], side2: [0, -1, -1], corner: [1, -1, -1] },
      { pos: [0, 0, 0], uv: [1, 0], side1: [-1, 0, -1], side2: [0, -1, -1], corner: [-1, -1, -1] },
      { pos: [0, 1, 0], uv: [1, 1], side1: [-1, 0, -1], side2: [0, 1, -1], corner: [-1, 1, -1] },
      { pos: [1, 1, 0], uv: [0, 1], side1: [1, 0, -1], side2: [0, 1, -1], corner: [1, 1, -1] },
    ],
  },
];

/** AO brightness curve indexed by occlusion level 0..3 (0 = fully occluded corner). */
const AO_CURVE = [0.46, 0.68, 0.84, 1.0] as const;

interface GeometryBuffers {
  positions: number[];
  normals: number[];
  uvs: number[];
  colors: number[];
  indices: number[];
}

function createBuffers(): GeometryBuffers {
  return {
    positions: [],
    normals: [],
    uvs: [],
    colors: [],
    indices: [],
  };
}

function toBufferGeometry(buf: GeometryBuffers): THREE.BufferGeometry | null {
  if (buf.indices.length === 0) {
    return null;
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(buf.positions, 3));
  geometry.setAttribute('normal', new THREE.Float32BufferAttribute(buf.normals, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(buf.uvs, 2));
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(buf.colors, 3));
  geometry.setIndex(buf.indices);
  geometry.computeBoundingSphere();
  return geometry;
}

/**
 * Standard voxel Ambient Occlusion calculation for a single face vertex.
 * If both adjacent side voxels are opaque, the corner is completely occluded (0).
 */
function computeVertexAO(side1: boolean, side2: boolean, corner: boolean): number {
  if (side1 && side2) {
    return 0;
  }
  return 3 - ((side1 ? 1 : 0) + (side2 ? 1 : 0) + (corner ? 1 : 0));
}

function shouldEmitFace(currentId: BlockId, neighborId: BlockId): boolean {
  if (neighborId === BlockId.Air) {
    return true;
  }
  const current = getBlockDef(currentId);
  const neighbor = getBlockDef(neighborId);

  if (!current.transparent) {
    // Opaque block emits face whenever neighbor is transparent (air/water/glass/leaves).
    return neighbor.transparent;
  }

  // Transparent blocks: avoid internal faces between identical water/glass blocks.
  if (currentId === neighborId && (current.liquid || currentId === BlockId.Glass)) {
    return false;
  }

  // Transparent block emits face against air or other non-opaque blocks (except itself above).
  return neighbor.transparent;
}

export interface ChunkMeshGeometries {
  opaque: THREE.BufferGeometry | null;
  transparent: THREE.BufferGeometry | null;
}

/**
 * Builds face-culled, vertex-AO-lit BufferGeometries for a single Chunk.
 * Opaque and transparent voxels are split into separate geometries for proper alpha sorting.
 */
export function buildChunkMesh(
  chunk: Chunk,
  getWorldBlock: BlockGetter,
): ChunkMeshGeometries {
  const opaqueBuf = createBuffers();
  const transBuf = createBuffers();

  const worldOffsetX = chunk.getWorldX();
  const worldOffsetZ = chunk.getWorldZ();

  for (let y = 0; y < CHUNK_HEIGHT; y++) {
    for (let z = 0; z < CHUNK_SIZE; z++) {
      for (let x = 0; x < CHUNK_SIZE; x++) {
        const blockId = chunk.getBlock(x, y, z);
        if (blockId === BlockId.Air) {
          continue;
        }

        const def = getBlockDef(blockId);
        const target = def.transparent ? transBuf : opaqueBuf;
        const wx = worldOffsetX + x;
        const wz = worldOffsetZ + z;

        for (let f = 0; f < FACES.length; f++) {
          const face = FACES[f]!;
          const nx = wx + face.dir[0];
          const ny = y + face.dir[1];
          const nz = wz + face.dir[2];

          const neighborId = getWorldBlock(nx, ny, nz);
          if (!shouldEmitFace(blockId, neighborId)) {
            continue;
          }

          const tile: TextureTile =
            face.faceType === 'top'
              ? def.textures.top
              : face.faceType === 'bottom'
                ? def.textures.bottom
                : def.textures.side;
          const uvRect = getTileUV(tile);

          const baseVertexIndex = target.positions.length / 3;
          const aoLevels: [number, number, number, number] = [3, 3, 3, 3];

          for (let c = 0; c < 4; c++) {
            const corner = face.corners[c]!;

            // Lower top face of water slightly for classic visual recess
            const yDrop =
              def.liquid && face.faceType === 'top' && getWorldBlock(wx, y + 1, wz) !== BlockId.Water
                ? -0.12
                : 0;

            target.positions.push(
              x + corner.pos[0],
              y + corner.pos[1] + yDrop,
              z + corner.pos[2],
            );
            target.normals.push(face.dir[0], face.dir[1], face.dir[2]);

            const u = corner.uv[0] === 0 ? uvRect.u0 : uvRect.u1;
            const v = corner.uv[1] === 0 ? uvRect.v0 : uvRect.v1;
            target.uvs.push(u, v);

            // Skip AO for liquid surfaces to keep water clean
            const aoLevel = def.liquid
              ? 3
              : computeVertexAO(
                  isOpaque(getWorldBlock(wx + corner.side1[0], y + corner.side1[1], wz + corner.side1[2])),
                  isOpaque(getWorldBlock(wx + corner.side2[0], y + corner.side2[1], wz + corner.side2[2])),
                  isOpaque(getWorldBlock(wx + corner.corner[0], y + corner.corner[1], wz + corner.corner[2])),
                );
            aoLevels[c] = aoLevel;

            const light = face.shade * (AO_CURVE[aoLevel] ?? 1.0);
            target.colors.push(light, light, light);
          }

          // Flip quad diagonal when needed to eliminate AO interpolation artifacts.
          if (aoLevels[0] + aoLevels[2] > aoLevels[1] + aoLevels[3]) {
            target.indices.push(
              baseVertexIndex,
              baseVertexIndex + 1,
              baseVertexIndex + 2,
              baseVertexIndex,
              baseVertexIndex + 2,
              baseVertexIndex + 3,
            );
          } else {
            target.indices.push(
              baseVertexIndex + 1,
              baseVertexIndex + 2,
              baseVertexIndex + 3,
              baseVertexIndex + 1,
              baseVertexIndex + 3,
              baseVertexIndex,
            );
          }
        }
      }
    }
  }

  return {
    opaque: toBufferGeometry(opaqueBuf),
    transparent: toBufferGeometry(transBuf),
  };
}
