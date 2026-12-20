import { BlockId, HOTBAR_BLOCKS } from '../world/BlockRegistry';

export interface MiningTarget {
  x: number;
  y: number;
  z: number;
  blockId: BlockId;
  hardness: number;
}

export interface SurvivalSnapshot {
  health: number;
  hunger: number;
  invulnTimer: number;
  inventory: Record<number, number>;
}

const MAX_HEALTH = 20;
const MAX_HUNGER = 20;
const INVULN_DURATION = 0.45;
const FALL_DAMAGE_THRESHOLD = 3.0;
const SPRINT_HUNGER_DRAIN = 0.45; // per second while sprinting
const PASSIVE_HUNGER_REGEN = 0.25; // slow recovery while not sprinting
const MIN_MINE_TIME = 0.22;

function createStarterInventory(): Record<number, number> {
  return {
    [BlockId.Grass]: 32,
    [BlockId.Dirt]: 64,
    [BlockId.Stone]: 32,
    [BlockId.Cobblestone]: 64,
    [BlockId.Planks]: 64,
    [BlockId.WoodLog]: 32,
    [BlockId.Leaves]: 32,
    [BlockId.Sand]: 32,
    [BlockId.Glass]: 16,
  };
}

/**
 * Tracks Survival Mode vitals, fall damage, progressive mining state,
 * invulnerability frames, and simple per-block inventory counts.
 */
export class SurvivalState {
  public health = MAX_HEALTH;
  public hunger = MAX_HUNGER;
  public invulnTimer = 0;

  // Fall tracking
  private peakY = 0;
  private wasAirborne = false;

  // Mining progress
  private miningKey = '';
  public miningProgress = 0; // 0..1

  // Per-block inventory stack counts
  public inventory: Record<number, number> = createStarterInventory();

  public get isDead(): boolean {
    return this.health <= 0;
  }

  public get canSprint(): boolean {
    return this.hunger > 1.0 && !this.isDead;
  }

  public getCount(blockId: BlockId): number {
    return this.inventory[blockId] ?? 0;
  }

  public addBlock(blockId: BlockId, amount = 1): void {
    if (!HOTBAR_BLOCKS.includes(blockId)) return;
    this.inventory[blockId] = Math.min(999, (this.inventory[blockId] ?? 0) + amount);
  }

  public consumeBlock(blockId: BlockId): boolean {
    const count = this.inventory[blockId] ?? 0;
    if (count <= 0) return false;
    this.inventory[blockId] = count - 1;
    return true;
  }

  public damage(amount: number): number {
    if (amount <= 0 || this.isDead || this.invulnTimer > 0) {
      return 0;
    }
    const applied = Math.min(this.health, Math.round(amount));
    if (applied <= 0) return 0;
    this.health = Math.max(0, this.health - applied);
    this.invulnTimer = INVULN_DURATION;
    return applied;
  }

  /**
   * Advances vitals timers, hunger drain/regen, and fall-damage tracking.
   * Returns damage applied this frame (0 if none).
   */
  public update(
    dt: number,
    playerY: number,
    onGround: boolean,
    inWater: boolean,
    isSprinting: boolean,
  ): number {
    if (this.invulnTimer > 0) {
      this.invulnTimer = Math.max(0, this.invulnTimer - dt);
    }

    if (this.isDead) {
      return 0;
    }

    // Stamina/hunger drain while sprinting, slow regen when resting
    if (isSprinting) {
      this.hunger = Math.max(0, this.hunger - SPRINT_HUNGER_DRAIN * dt);
    } else {
      this.hunger = Math.min(MAX_HUNGER, this.hunger + PASSIVE_HUNGER_REGEN * dt);
    }

    // Gentle HP regen when hunger is high
    if (this.hunger >= 16 && this.health < MAX_HEALTH) {
      this.health = Math.min(MAX_HEALTH, this.health + 0.35 * dt);
    }

    // Water cancels fall damage tracking safely
    if (inWater) {
      this.wasAirborne = false;
      this.peakY = playerY;
      return 0;
    }

    if (!onGround) {
      if (!this.wasAirborne) {
        this.wasAirborne = true;
        this.peakY = playerY;
      } else if (playerY > this.peakY) {
        this.peakY = playerY;
      }
      return 0;
    }

    // Just landed
    let fallDamage = 0;
    if (this.wasAirborne) {
      const fallDistance = this.peakY - playerY;
      this.wasAirborne = false;
      this.peakY = playerY;
      if (fallDistance > FALL_DAMAGE_THRESHOLD) {
        fallDamage = this.damage(fallDistance - FALL_DAMAGE_THRESHOLD);
      }
    } else {
      this.peakY = playerY;
    }

    return fallDamage;
  }

  /**
   * Advances progressive mining on the targeted voxel.
   * Returns true on the exact frame the block breaks.
   */
  public advanceMining(target: MiningTarget | null, dt: number): boolean {
    if (!target || !Number.isFinite(target.hardness)) {
      this.resetMining();
      return false;
    }

    const key = `${target.x},${target.y},${target.z}`;
    if (key !== this.miningKey) {
      this.miningKey = key;
      this.miningProgress = 0;
    }

    const breakDuration = Math.max(MIN_MINE_TIME, target.hardness * 0.75);
    this.miningProgress += dt / breakDuration;

    if (this.miningProgress >= 1) {
      this.resetMining();
      return true;
    }
    return false;
  }

  public resetMining(): void {
    this.miningKey = '';
    this.miningProgress = 0;
  }

  public resetFallTracking(y: number): void {
    this.wasAirborne = false;
    this.peakY = y;
  }

  public respawn(safeY: number): void {
    this.health = MAX_HEALTH;
    this.hunger = MAX_HUNGER;
    this.invulnTimer = 0.8;
    this.resetMining();
    this.resetFallTracking(safeY);
  }

  public getSnapshot(): SurvivalSnapshot {
    return {
      health: this.health,
      hunger: this.hunger,
      invulnTimer: this.invulnTimer,
      inventory: { ...this.inventory },
    };
  }

  public applySnapshot(snap: Partial<SurvivalSnapshot>): void {
    if (typeof snap.health === 'number' && Number.isFinite(snap.health)) {
      this.health = Math.max(0, Math.min(MAX_HEALTH, snap.health));
    }
    if (typeof snap.hunger === 'number' && Number.isFinite(snap.hunger)) {
      this.hunger = Math.max(0, Math.min(MAX_HUNGER, snap.hunger));
    }
    if (snap.inventory && typeof snap.inventory === 'object') {
      for (const [k, v] of Object.entries(snap.inventory)) {
        const id = Number(k);
        if (Number.isFinite(id) && typeof v === 'number' && Number.isFinite(v)) {
          this.inventory[id] = Math.max(0, Math.min(999, Math.floor(v)));
        }
      }
    }
  }
}
