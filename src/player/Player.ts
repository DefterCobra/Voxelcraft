import * as THREE from 'three';
import { GameMode } from '../game/GameMode';

export interface AABB {
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
  minZ: number;
  maxZ: number;
}

/**
 * Represents the player's physical state, hitbox dimensions, and camera orientation.
 * `position` denotes the bottom-center (feet) of the player's bounding box.
 */
export class Player {
  public static readonly WIDTH = 0.6;
  public static readonly HEIGHT = 1.8;
  public static readonly DEPTH = 0.6;
  public static readonly EYE_HEIGHT = 1.62;
  public static readonly CROUCH_EYE_HEIGHT = 1.27;
  public static readonly MIN_SPECTATOR_SPEED = 2;
  public static readonly MAX_SPECTATOR_SPEED = 48;

  public readonly position = new THREE.Vector3();
  public readonly velocity = new THREE.Vector3();

  public yaw = 0;
  public pitch = 0;

  public gameMode: GameMode = 'creative';
  public spectatorSpeed = 12;
  public onGround = false;
  public inWater = false;
  public headInWater = false;
  public crouching = false;
  public sprinting = false;

  private currentEyeHeight = Player.EYE_HEIGHT;

  constructor(x = 0, y = 40, z = 0) {
    this.position.set(x, y, z);
  }

  public getAABB(pos: THREE.Vector3 = this.position): AABB {
    const hw = Player.WIDTH * 0.5;
    const hd = Player.DEPTH * 0.5;
    return {
      minX: pos.x - hw,
      maxX: pos.x + hw,
      minY: pos.y,
      maxY: pos.y + Player.HEIGHT,
      minZ: pos.z - hd,
      maxZ: pos.z + hd,
    };
  }

  public adjustSpectatorSpeed(steps: number): void {
    const next = this.spectatorSpeed + steps * 2;
    this.spectatorSpeed = Math.max(
      Player.MIN_SPECTATOR_SPEED,
      Math.min(Player.MAX_SPECTATOR_SPEED, next),
    );
  }

  /**
   * Resets transient crouch/sprint flags (used when entering Spectator mode).
   */
  public resetMovementFlags(): void {
    this.crouching = false;
    this.sprinting = false;
    this.onGround = false;
  }

  /**
   * Returns true if the unit voxel block at integer (bx, by, bz) overlaps the player's hitbox.
   */
  public intersectsBlock(bx: number, by: number, bz: number): boolean {
    const box = this.getAABB();
    return (
      box.maxX > bx &&
      box.minX < bx + 1 &&
      box.maxY > by &&
      box.minY < by + 1 &&
      box.maxZ > bz &&
      box.minZ < bz + 1
    );
  }

  /**
   * Smoothly interpolates eye height when crouching/standing and writes it into `out`.
   */
  public getEyePosition(dt: number, out: THREE.Vector3): THREE.Vector3 {
    const targetEye = this.crouching ? Player.CROUCH_EYE_HEIGHT : Player.EYE_HEIGHT;
    const alpha = 1 - Math.exp(-18 * dt);
    this.currentEyeHeight += (targetEye - this.currentEyeHeight) * alpha;
    return out.set(
      this.position.x,
      this.position.y + this.currentEyeHeight,
      this.position.z,
    );
  }
}
