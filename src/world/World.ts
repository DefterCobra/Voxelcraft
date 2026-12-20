import * as THREE from 'three';
import { buildChunkMesh } from '../rendering/ChunkMesher';
import { BlockId } from './BlockRegistry';
import { Chunk, CHUNK_HEIGHT, CHUNK_SIZE } from './Chunk';
import { TerrainGenerator } from './TerrainGenerator';

export const RENDER_DISTANCE = 6;
const UNLOAD_DISTANCE = RENDER_DISTANCE + 2;
const MAX_GEN_PER_FRAME = 3;
const MAX_MESH_PER_FRAME = 2;

interface ChunkEntry {
  chunk: Chunk;
  opaqueMesh: THREE.Mesh | null;
  transparentMesh: THREE.Mesh | null;
}

function chunkKey(cx: number, cz: number): string {
  return `${cx},${cz}`;
}

function editKey(wx: number, wy: number, wz: number): string {
  return `${wx},${wy},${wz}`;
}

function worldToChunkCoord(w: number): number {
  return Math.floor(w / CHUNK_SIZE);
}

function worldToLocalCoord(w: number): number {
  return ((w % CHUNK_SIZE) + CHUNK_SIZE) % CHUNK_SIZE;
}

/**
 * Manages chunk loading, lazy incremental generation/meshing, unloading,
 * cross-chunk block queries, immediate edge-aware mesh rebuilds, and
 * sparse localStorage persistence for player-modified blocks.
 */
export class World {
  public readonly generator: TerrainGenerator;

  private readonly scene: THREE.Scene;
  private readonly opaqueMaterial: THREE.MeshLambertMaterial;
  private readonly transparentMaterial: THREE.MeshLambertMaterial;
  private readonly entries = new Map<string, ChunkEntry>();
  private readonly pendingKeys: Array<{ cx: number; cz: number; distSq: number }> = [];
  private readonly edits = new Map<string, BlockId>();
  private readonly editsByChunk = new Map<string, Array<[number, number, number, BlockId]>>();
  private readonly storageKey: string;

  private saveTimer: number | null = null;
  private lastFocusCx = Number.NaN;
  private lastFocusCz = Number.NaN;

  constructor(
    scene: THREE.Scene,
    atlasTexture: THREE.CanvasTexture,
    seed = 1337,
  ) {
    this.scene = scene;
    this.generator = new TerrainGenerator(seed);
    this.storageKey = `voxelcraft_edits_${this.generator.seed}`;

    this.opaqueMaterial = new THREE.MeshLambertMaterial({
      map: atlasTexture,
      vertexColors: true,
      side: THREE.FrontSide,
    });

    this.transparentMaterial = new THREE.MeshLambertMaterial({
      map: atlasTexture,
      vertexColors: true,
      transparent: true,
      alphaTest: 0.05,
      side: THREE.FrontSide,
    });

    this.loadEditsFromStorage();
  }

  public getLoadedChunkCount(): number {
    return this.entries.size;
  }

  public getPendingChunkCount(): number {
    return this.pendingKeys.length;
  }

  public getSavedEditCount(): number {
    return this.edits.size;
  }

  public getSurfaceHeight(wx: number, wz: number): number {
    return this.generator.getHeight(Math.floor(wx), Math.floor(wz));
  }

  public getBlock(wx: number, wy: number, wz: number): BlockId {
    const iy = Math.floor(wy);
    if (iy < 0 || iy >= CHUNK_HEIGHT) {
      return BlockId.Air;
    }
    const ix = Math.floor(wx);
    const iz = Math.floor(wz);
    const cx = worldToChunkCoord(ix);
    const cz = worldToChunkCoord(iz);
    const entry = this.entries.get(chunkKey(cx, cz));
    if (!entry) {
      return BlockId.Air;
    }
    return entry.chunk.getBlock(worldToLocalCoord(ix), iy, worldToLocalCoord(iz));
  }

  public setBlock(wx: number, wy: number, wz: number, id: BlockId): boolean {
    const iy = Math.floor(wy);
    if (iy < 0 || iy >= CHUNK_HEIGHT) {
      return false;
    }
    const ix = Math.floor(wx);
    const iz = Math.floor(wz);
    const cx = worldToChunkCoord(ix);
    const cz = worldToChunkCoord(iz);
    const entry = this.entries.get(chunkKey(cx, cz));
    if (!entry) {
      return false;
    }

    const lx = worldToLocalCoord(ix);
    const lz = worldToLocalCoord(iz);
    entry.chunk.setBlock(lx, iy, lz, id);
    this.recordEdit(ix, iy, iz, id);

    if (lx === 0) this.markDirty(cx - 1, cz);
    if (lx === CHUNK_SIZE - 1) this.markDirty(cx + 1, cz);
    if (lz === 0) this.markDirty(cx, cz - 1);
    if (lz === CHUNK_SIZE - 1) this.markDirty(cx, cz + 1);

    return true;
  }

  /**
   * Sets a voxel, records the persistent edit, and immediately rebuilds
   * the containing chunk and any affected adjacent chunks.
   */
  public setBlockImmediate(wx: number, wy: number, wz: number, id: BlockId): boolean {
    const iy = Math.floor(wy);
    if (iy < 0 || iy >= CHUNK_HEIGHT) {
      return false;
    }
    const ix = Math.floor(wx);
    const iz = Math.floor(wz);
    const cx = worldToChunkCoord(ix);
    const cz = worldToChunkCoord(iz);
    const entry = this.entries.get(chunkKey(cx, cz));
    if (!entry) {
      return false;
    }

    const lx = worldToLocalCoord(ix);
    const lz = worldToLocalCoord(iz);
    entry.chunk.setBlock(lx, iy, lz, id);
    this.recordEdit(ix, iy, iz, id);
    this.rebuildMesh(entry);

    if (lx === 0) this.rebuildIfLoaded(cx - 1, cz);
    if (lx === CHUNK_SIZE - 1) this.rebuildIfLoaded(cx + 1, cz);
    if (lz === 0) this.rebuildIfLoaded(cx, cz - 1);
    if (lz === CHUNK_SIZE - 1) this.rebuildIfLoaded(cx, cz + 1);

    return true;
  }

  private recordEdit(wx: number, wy: number, wz: number, id: BlockId): void {
    this.edits.set(editKey(wx, wy, wz), id);
    const ck = chunkKey(worldToChunkCoord(wx), worldToChunkCoord(wz));
    let bucket = this.editsByChunk.get(ck);
    if (!bucket) {
      bucket = [];
      this.editsByChunk.set(ck, bucket);
    }
    const existing = bucket.findIndex((item) => item[0] === wx && item[1] === wy && item[2] === wz);
    if (existing >= 0) {
      bucket[existing] = [wx, wy, wz, id];
    } else {
      bucket.push([wx, wy, wz, id]);
    }
    this.scheduleSaveEdits();
  }

  private scheduleSaveEdits(): void {
    if (this.saveTimer !== null) {
      window.clearTimeout(this.saveTimer);
    }
    this.saveTimer = window.setTimeout(() => {
      this.saveTimer = null;
      this.persistEditsToStorage();
    }, 250);
  }

  private persistEditsToStorage(): void {
    try {
      const payload: Array<[number, number, number, number]> = [];
      for (const [k, id] of this.edits.entries()) {
        const parts = k.split(',');
        const x = Number(parts[0]);
        const y = Number(parts[1]);
        const z = Number(parts[2]);
        payload.push([x, y, z, id]);
      }
      localStorage.setItem(this.storageKey, JSON.stringify(payload));
    } catch {
      // Ignore quota / privacy mode storage failures gracefully
    }
  }

  private loadEditsFromStorage(): void {
    try {
      const raw = localStorage.getItem(this.storageKey);
      if (!raw) return;
      const parsed = JSON.parse(raw) as unknown;
      if (!Array.isArray(parsed)) return;

      for (const item of parsed) {
        if (!Array.isArray(item) || item.length !== 4) continue;
        const [x, y, z, id] = item as [number, number, number, BlockId];
        if (
          typeof x === 'number' &&
          typeof y === 'number' &&
          typeof z === 'number' &&
          typeof id === 'number'
        ) {
          this.edits.set(editKey(x, y, z), id);
          const ck = chunkKey(worldToChunkCoord(x), worldToChunkCoord(z));
          let bucket = this.editsByChunk.get(ck);
          if (!bucket) {
            bucket = [];
            this.editsByChunk.set(ck, bucket);
          }
          bucket.push([x, y, z, id]);
        }
      }
    } catch {
      // Ignore corrupted storage gracefully
    }
  }

  private rebuildIfLoaded(cx: number, cz: number): void {
    const entry = this.entries.get(chunkKey(cx, cz));
    if (entry) {
      this.rebuildMesh(entry);
    }
  }

  private markDirty(cx: number, cz: number): void {
    const entry = this.entries.get(chunkKey(cx, cz));
    if (entry) {
      entry.chunk.dirty = true;
    }
  }

  public prewarm(focusX: number, focusZ: number, radius = 2): void {
    const fcx = worldToChunkCoord(Math.floor(focusX));
    const fcz = worldToChunkCoord(Math.floor(focusZ));

    const coords: Array<{ cx: number; cz: number }> = [];
    for (let dz = -radius; dz <= radius; dz++) {
      for (let dx = -radius; dx <= radius; dx++) {
        coords.push({ cx: fcx + dx, cz: fcz + dz });
      }
    }

    for (const { cx, cz } of coords) {
      this.ensureChunkGenerated(cx, cz);
    }
    for (const { cx, cz } of coords) {
      const entry = this.entries.get(chunkKey(cx, cz));
      if (entry && entry.chunk.dirty) {
        this.rebuildMesh(entry);
      }
    }
  }

  public update(focusX: number, focusZ: number): void {
    const fcx = worldToChunkCoord(Math.floor(focusX));
    const fcz = worldToChunkCoord(Math.floor(focusZ));

    if (fcx !== this.lastFocusCx || fcz !== this.lastFocusCz) {
      this.lastFocusCx = fcx;
      this.lastFocusCz = fcz;
      this.refreshQueue(fcx, fcz);
      this.unloadFarChunks(fcx, fcz);
    }

    let generated = 0;
    while (generated < MAX_GEN_PER_FRAME && this.pendingKeys.length > 0) {
      const next = this.pendingKeys.shift()!;
      if (!this.entries.has(chunkKey(next.cx, next.cz))) {
        this.ensureChunkGenerated(next.cx, next.cz);
        generated++;
      }
    }

    const dirtyCandidates: Array<{ entry: ChunkEntry; distSq: number }> = [];
    for (const entry of this.entries.values()) {
      if (!entry.chunk.dirty) continue;
      const dx = entry.chunk.cx - fcx;
      const dz = entry.chunk.cz - fcz;
      dirtyCandidates.push({ entry, distSq: dx * dx + dz * dz });
    }
    dirtyCandidates.sort((a, b) => a.distSq - b.distSq);

    const meshCount = Math.min(MAX_MESH_PER_FRAME, dirtyCandidates.length);
    for (let i = 0; i < meshCount; i++) {
      this.rebuildMesh(dirtyCandidates[i]!.entry);
    }
  }

  private refreshQueue(fcx: number, fcz: number): void {
    this.pendingKeys.length = 0;
    const rSq = RENDER_DISTANCE * RENDER_DISTANCE + 2;

    for (let dz = -RENDER_DISTANCE; dz <= RENDER_DISTANCE; dz++) {
      for (let dx = -RENDER_DISTANCE; dx <= RENDER_DISTANCE; dx++) {
        const distSq = dx * dx + dz * dz;
        if (distSq > rSq) continue;
        const cx = fcx + dx;
        const cz = fcz + dz;
        if (!this.entries.has(chunkKey(cx, cz))) {
          this.pendingKeys.push({ cx, cz, distSq });
        }
      }
    }

    this.pendingKeys.sort((a, b) => a.distSq - b.distSq);
  }

  private ensureChunkGenerated(cx: number, cz: number): ChunkEntry {
    const key = chunkKey(cx, cz);
    const existing = this.entries.get(key);
    if (existing) {
      return existing;
    }

    const chunk = new Chunk(cx, cz);
    this.generator.populateChunk(chunk);

    // Re-apply persisted player block edits for this chunk
    const savedEdits = this.editsByChunk.get(key);
    if (savedEdits) {
      for (const [wx, wy, wz, id] of savedEdits) {
        chunk.setBlock(worldToLocalCoord(wx), wy, worldToLocalCoord(wz), id);
      }
    }

    const entry: ChunkEntry = {
      chunk,
      opaqueMesh: null,
      transparentMesh: null,
    };
    this.entries.set(key, entry);

    this.markDirty(cx - 1, cz);
    this.markDirty(cx + 1, cz);
    this.markDirty(cx, cz - 1);
    this.markDirty(cx, cz + 1);

    return entry;
  }

  private rebuildMesh(entry: ChunkEntry): void {
    this.disposeEntryMeshes(entry);

    const { chunk } = entry;
    const geometries = buildChunkMesh(chunk, (wx, wy, wz) => this.getBlock(wx, wy, wz));
    const wx = chunk.getWorldX();
    const wz = chunk.getWorldZ();

    if (geometries.opaque) {
      const mesh = new THREE.Mesh(geometries.opaque, this.opaqueMaterial);
      mesh.position.set(wx, 0, wz);
      this.scene.add(mesh);
      entry.opaqueMesh = mesh;
    }

    if (geometries.transparent) {
      const mesh = new THREE.Mesh(geometries.transparent, this.transparentMaterial);
      mesh.position.set(wx, 0, wz);
      mesh.renderOrder = 1;
      this.scene.add(mesh);
      entry.transparentMesh = mesh;
    }

    chunk.dirty = false;
  }

  private unloadFarChunks(fcx: number, fcz: number): void {
    const maxDistSq = UNLOAD_DISTANCE * UNLOAD_DISTANCE;
    for (const [key, entry] of this.entries.entries()) {
      const dx = entry.chunk.cx - fcx;
      const dz = entry.chunk.cz - fcz;
      if (dx * dx + dz * dz > maxDistSq) {
        this.disposeEntryMeshes(entry);
        this.entries.delete(key);
      }
    }
  }

  private disposeEntryMeshes(entry: ChunkEntry): void {
    if (entry.opaqueMesh) {
      this.scene.remove(entry.opaqueMesh);
      entry.opaqueMesh.geometry.dispose();
      entry.opaqueMesh = null;
    }
    if (entry.transparentMesh) {
      this.scene.remove(entry.transparentMesh);
      entry.transparentMesh.geometry.dispose();
      entry.transparentMesh = null;
    }
  }

  public dispose(): void {
    if (this.saveTimer !== null) {
      window.clearTimeout(this.saveTimer);
      this.persistEditsToStorage();
    }
    for (const entry of this.entries.values()) {
      this.disposeEntryMeshes(entry);
    }
    this.entries.clear();
    this.opaqueMaterial.dispose();
    this.transparentMaterial.dispose();
  }
}
