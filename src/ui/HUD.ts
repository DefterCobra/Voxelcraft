import { GameMode } from '../game/GameMode';
import { RaycastHit } from '../physics/Raycast';
import {
  ATLAS_COLUMNS,
  ATLAS_TILE_SIZE,
  BlockId,
  getBlockDef,
  HOTBAR_BLOCKS,
} from '../world/BlockRegistry';

export interface DebugStats {
  fps: number;
  x: number;
  y: number;
  z: number;
  yaw: number;
  state: string;
  loadedChunks: number;
  queuedChunks: number;
  savedEdits: number;
  hit: RaycastHit | null;
}

function extractTileDataUrl(atlasCanvas: HTMLCanvasElement, tileIndex: number): string {
  const icon = document.createElement('canvas');
  icon.width = ATLAS_TILE_SIZE;
  icon.height = ATLAS_TILE_SIZE;
  const ctx = icon.getContext('2d');
  if (!ctx) return '';

  const col = tileIndex % ATLAS_COLUMNS;
  const row = Math.floor(tileIndex / ATLAS_COLUMNS);
  ctx.drawImage(
    atlasCanvas,
    col * ATLAS_TILE_SIZE,
    row * ATLAS_TILE_SIZE,
    ATLAS_TILE_SIZE,
    ATLAS_TILE_SIZE,
    0,
    0,
    ATLAS_TILE_SIZE,
    ATLAS_TILE_SIZE,
  );
  return icon.toDataURL();
}

function yawToCompass(yaw: number): string {
  const norm = ((-yaw * 180) / Math.PI % 360 + 360) % 360;
  if (norm >= 315 || norm < 45) return 'North (-Z)';
  if (norm < 135) return 'East (+X)';
  if (norm < 225) return 'South (+Z)';
  return 'West (-X)';
}

/**
 * Manages the game HUD: underwater tint, crosshair, 9-slot hotbar with optional
 * Survival stack counts, Spectator indicator, lock prompt, and F3 debug overlay.
 */
export class HUD {
  private readonly root: HTMLDivElement;
  private readonly waterTintEl: HTMLDivElement;
  private readonly crosshairEl: HTMLDivElement;
  private readonly debugEl: HTMLDivElement;
  private readonly promptEl: HTMLDivElement;
  private readonly labelEl: HTMLDivElement;
  private readonly hotbarEl: HTMLDivElement;
  private readonly spectatorBadgeEl: HTMLDivElement;
  private readonly slotEls: HTMLDivElement[] = [];
  private readonly countEls: HTMLSpanElement[] = [];

  private debugVisible = false;
  private selectedIndex = 0;
  private labelTimer = 0;

  constructor(atlasCanvas: HTMLCanvasElement) {
    this.root = document.createElement('div');
    this.root.id = 'hud';
    Object.assign(this.root.style, {
      position: 'fixed',
      inset: '0',
      pointerEvents: 'none',
      zIndex: '10',
      fontFamily: 'ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace',
    });

    this.waterTintEl = document.createElement('div');
    Object.assign(this.waterTintEl.style, {
      position: 'absolute',
      inset: '0',
      background: 'rgba(14, 116, 174, 0.28)',
      opacity: '0',
      transition: 'opacity 0.15s ease',
    });
    this.root.appendChild(this.waterTintEl);

    this.crosshairEl = document.createElement('div');
    Object.assign(this.crosshairEl.style, {
      position: 'absolute',
      top: '50%',
      left: '50%',
      width: '18px',
      height: '18px',
      transform: 'translate(-50%, -50%)',
      mixBlendMode: 'difference',
    });
    const hBar = document.createElement('div');
    Object.assign(hBar.style, {
      position: 'absolute',
      top: '8px',
      left: '1px',
      width: '16px',
      height: '2px',
      background: '#fff',
    });
    const vBar = document.createElement('div');
    Object.assign(vBar.style, {
      position: 'absolute',
      left: '8px',
      top: '1px',
      width: '2px',
      height: '16px',
      background: '#fff',
    });
    this.crosshairEl.append(hBar, vBar);
    this.root.appendChild(this.crosshairEl);

    this.debugEl = document.createElement('div');
    Object.assign(this.debugEl.style, {
      position: 'absolute',
      top: '10px',
      left: '10px',
      padding: '8px 10px',
      background: 'rgba(15, 23, 42, 0.72)',
      color: '#f8fafc',
      borderRadius: '6px',
      fontSize: '12px',
      lineHeight: '1.5',
      whiteSpace: 'pre',
      display: 'none',
    });
    this.root.appendChild(this.debugEl);

    this.promptEl = document.createElement('div');
    Object.assign(this.promptEl.style, {
      position: 'absolute',
      top: '58%',
      left: '50%',
      transform: 'translateX(-50%)',
      padding: '8px 14px',
      background: 'rgba(15, 23, 42, 0.76)',
      color: '#f8fafc',
      borderRadius: '8px',
      fontSize: '13px',
      textAlign: 'center',
      lineHeight: '1.5',
      border: '1px solid rgba(255,255,255,0.18)',
    });
    this.promptEl.innerHTML =
      '<strong>VoxelCraft</strong> — Click to play<br />' +
      '<span style="opacity:0.8;font-size:11px">WASD Move · Space Jump · Shift Crouch · Ctrl/WW Sprint · T or / Chat · F3 Debug</span>';
    this.root.appendChild(this.promptEl);

    this.labelEl = document.createElement('div');
    Object.assign(this.labelEl.style, {
      position: 'absolute',
      bottom: '96px',
      left: '50%',
      transform: 'translateX(-50%)',
      padding: '3px 9px',
      background: 'rgba(15, 23, 42, 0.6)',
      color: '#fff',
      borderRadius: '4px',
      fontSize: '12px',
      opacity: '0',
      transition: 'opacity 0.25s ease',
    });
    this.root.appendChild(this.labelEl);

    this.spectatorBadgeEl = document.createElement('div');
    Object.assign(this.spectatorBadgeEl.style, {
      position: 'absolute',
      bottom: '18px',
      left: '50%',
      transform: 'translateX(-50%)',
      padding: '5px 12px',
      background: 'rgba(15, 23, 42, 0.62)',
      color: '#e2e8f0',
      borderRadius: '999px',
      fontSize: '12px',
      border: '1px solid rgba(255,255,255,0.18)',
      display: 'none',
    });
    this.root.appendChild(this.spectatorBadgeEl);

    this.hotbarEl = document.createElement('div');
    Object.assign(this.hotbarEl.style, {
      position: 'absolute',
      bottom: '16px',
      left: '50%',
      transform: 'translateX(-50%)',
      display: 'flex',
      gap: '4px',
      padding: '4px',
      background: 'rgba(15, 23, 42, 0.72)',
      borderRadius: '8px',
      border: '1px solid rgba(255,255,255,0.18)',
    });

    HOTBAR_BLOCKS.forEach((blockId, idx) => {
      const def = getBlockDef(blockId);
      const slot = document.createElement('div');
      Object.assign(slot.style, {
        position: 'relative',
        width: '46px',
        height: '46px',
        borderRadius: '4px',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        background: 'rgba(255,255,255,0.06)',
        border: '2px solid transparent',
        transition: 'border-color 0.1s, transform 0.1s',
      });

      const img = document.createElement('img');
      img.src = extractTileDataUrl(atlasCanvas, def.textures.side);
      img.alt = def.name;
      Object.assign(img.style, {
        width: '30px',
        height: '30px',
        imageRendering: 'pixelated',
      });

      const num = document.createElement('span');
      num.textContent = String(idx + 1);
      Object.assign(num.style, {
        position: 'absolute',
        top: '2px',
        left: '4px',
        fontSize: '10px',
        color: 'rgba(255,255,255,0.75)',
        textShadow: '0 1px 2px #000',
      });

      const countEl = document.createElement('span');
      Object.assign(countEl.style, {
        position: 'absolute',
        bottom: '1px',
        right: '3px',
        fontSize: '10px',
        fontWeight: '700',
        color: '#f8fafc',
        textShadow: '0 1px 2px #000',
        display: 'none',
      });

      slot.append(img, num, countEl);
      this.hotbarEl.appendChild(slot);
      this.slotEls.push(slot);
      this.countEls.push(countEl);
    });

    this.root.appendChild(this.hotbarEl);
    document.body.appendChild(this.root);

    this.setSelectedIndex(0, false);
  }

  public getSelectedBlock(): BlockId {
    return HOTBAR_BLOCKS[this.selectedIndex] ?? BlockId.Grass;
  }

  public getSelectedIndex(): number {
    return this.selectedIndex;
  }

  public setSelectedIndex(index: number, showLabel = true): void {
    const count = HOTBAR_BLOCKS.length;
    this.selectedIndex = ((index % count) + count) % count;

    this.slotEls.forEach((slot, i) => {
      const active = i === this.selectedIndex;
      slot.style.borderColor = active ? '#f8fafc' : 'transparent';
      slot.style.background = active ? 'rgba(255,255,255,0.22)' : 'rgba(255,255,255,0.06)';
      slot.style.transform = active ? 'scale(1.06)' : 'scale(1)';
    });

    if (showLabel) {
      const def = getBlockDef(this.getSelectedBlock());
      this.labelEl.textContent = def.name;
      this.labelEl.style.opacity = '1';
      this.labelTimer = 1.6;
    }
  }

  public updateInventoryCounts(counts: Record<number, number> | null): void {
    HOTBAR_BLOCKS.forEach((blockId, i) => {
      const el = this.countEls[i];
      if (!el) return;
      if (!counts) {
        el.style.display = 'none';
      } else {
        const count = counts[blockId] ?? 0;
        el.textContent = String(count);
        el.style.display = 'block';
        el.style.opacity = count > 0 ? '1' : '0.4';
      }
    });
  }

  public setGameMode(mode: GameMode, spectatorSpeed = 12): void {
    const isSpectator = mode === 'spectator';
    this.hotbarEl.style.display = isSpectator ? 'none' : 'flex';
    this.crosshairEl.style.display = isSpectator ? 'none' : 'block';
    if (isSpectator) {
      this.labelEl.style.opacity = '0';
      this.spectatorBadgeEl.style.display = 'block';
      this.spectatorBadgeEl.textContent = `Spectator · Speed ${spectatorSpeed.toFixed(0)} m/s (Scroll to adjust)`;
    } else {
      this.spectatorBadgeEl.style.display = 'none';
    }
  }

  public setUnderwater(underwater: boolean): void {
    this.waterTintEl.style.opacity = underwater ? '1' : '0';
  }

  public toggleDebug(): void {
    this.debugVisible = !this.debugVisible;
    this.debugEl.style.display = this.debugVisible ? 'block' : 'none';
  }

  public update(dt: number, isLocked: boolean, stats: DebugStats): void {
    this.promptEl.style.display = isLocked ? 'none' : 'block';

    if (this.labelTimer > 0) {
      this.labelTimer -= dt;
      if (this.labelTimer <= 0) {
        this.labelEl.style.opacity = '0';
      }
    }

    if (this.debugVisible) {
      const bx = Math.floor(stats.x);
      const by = Math.floor(stats.y);
      const bz = Math.floor(stats.z);
      const cx = Math.floor(bx / 16);
      const cz = Math.floor(bz / 16);
      const target = stats.hit
        ? `${getBlockDef(stats.hit.blockId).name} (${stats.hit.x}, ${stats.hit.y}, ${stats.hit.z})`
        : 'None';

      this.debugEl.textContent =
        `VoxelCraft (F3)\n` +
        `FPS: ${stats.fps.toFixed(0)}\n` +
        `XYZ: ${stats.x.toFixed(2)} / ${stats.y.toFixed(2)} / ${stats.z.toFixed(2)}\n` +
        `Block: ${bx} ${by} ${bz}  Chunk: ${cx}, ${cz}\n` +
        `Facing: ${yawToCompass(stats.yaw)}\n` +
        `State: ${stats.state}\n` +
        `Chunks: ${stats.loadedChunks} loaded (${stats.queuedChunks} queued)\n` +
        `Saved Edits: ${stats.savedEdits}\n` +
        `Target: ${target}`;
    }
  }

  public dispose(): void {
    this.root.remove();
  }
}
