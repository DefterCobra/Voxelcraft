import { GAME_MODE_RULES, GameModeRules } from '../game/GameMode';
import { Player } from '../player/Player';
import { BlockId, isLiquid, isSolid } from '../world/BlockRegistry';
import { CHUNK_HEIGHT } from '../world/Chunk';

export type VoxelLookup = (wx: number, wy: number, wz: number) => BlockId;

export interface MovementInput {
  forward: number; // -1..1
  strafe: number;  // -1..1
  jump: boolean;
  crouch: boolean;
  sprint: boolean;
}

export const FIXED_DT = 1 / 60;

const GRAVITY = 28.0;
const JUMP_VELOCITY = 8.9; // Clears ~1.4 blocks cleanly
const WALK_SPEED = 4.6;
const SPRINT_MULTIPLIER = 1.35;
const SPRINT_SPEED = WALK_SPEED * SPRINT_MULTIPLIER;
const CROUCH_SPEED = 2.05;
const WATER_SPEED = 2.8;
const WATER_GRAVITY = 6.0;
const SWIM_UP_SPEED = 4.6;
const EPS = 1e-4;
const MAX_STEP_DIST = 0.25;

/**
 * Fixed-timestep swept AABB voxel physics solver.
 * Resolves collisions per axis independently (X -> Y -> Z) for smooth wall sliding,
 * zero tunneling, grounded crouch ledge-guard, and Spectator 3D noclip flight.
 */
export class VoxelPhysics {
  private readonly getBlock: VoxelLookup;

  constructor(getBlock: VoxelLookup) {
    this.getBlock = getBlock;
  }

  public step(
    player: Player,
    input: MovementInput,
    dt: number,
    rules: GameModeRules = GAME_MODE_RULES.creative,
  ): void {
    // Spectator mode: 3D noclip flight along camera look vector
    if (!rules.canCollide && !rules.hasGravity) {
      this.stepSpectator(player, input, dt);
      return;
    }

    // 1. Sample water state at feet and head
    const eyeY = player.position.y + Player.EYE_HEIGHT - 0.12;
    player.inWater =
      isLiquid(this.getBlock(player.position.x, player.position.y + 0.35, player.position.z)) ||
      isLiquid(this.getBlock(player.position.x, eyeY, player.position.z));
    player.headInWater = isLiquid(this.getBlock(player.position.x, eyeY, player.position.z));

    // Enforce mutual exclusivity: crouching cancels sprint
    player.crouching = input.crouch;
    player.sprinting = input.sprint && input.forward > 0 && !input.crouch && !player.inWater;

    // 2. Desired horizontal velocity in world space from yaw + WASD
    const sinYaw = Math.sin(player.yaw);
    const cosYaw = Math.cos(player.yaw);
    let moveX = -sinYaw * input.forward + cosYaw * input.strafe;
    let moveZ = -cosYaw * input.forward - sinYaw * input.strafe;

    const len = Math.hypot(moveX, moveZ);
    if (len > 1) {
      moveX /= len;
      moveZ /= len;
    }

    const targetSpeed = player.inWater
      ? WATER_SPEED
      : player.crouching
        ? CROUCH_SPEED
        : player.sprinting
          ? SPRINT_SPEED
          : WALK_SPEED;

    const accel = player.inWater ? 7.0 : player.onGround ? 18.0 : 6.0;
    const blend = 1 - Math.exp(-accel * dt);
    player.velocity.x += (moveX * targetSpeed - player.velocity.x) * blend;
    player.velocity.z += (moveZ * targetSpeed - player.velocity.z) * blend;

    // 3. Vertical forces (gravity, jump, swimming)
    if (player.inWater) {
      if (input.jump) {
        player.velocity.y += (SWIM_UP_SPEED - player.velocity.y) * (1 - Math.exp(-8 * dt));
      } else {
        player.velocity.y -= WATER_GRAVITY * dt;
        player.velocity.y = Math.max(player.velocity.y, -3.5);
      }
      if (input.crouch) {
        player.velocity.y = Math.max(player.velocity.y - 10 * dt, -4.0);
      }
    } else {
      if (input.jump && player.onGround) {
        player.velocity.y = JUMP_VELOCITY;
        player.onGround = false;
      }
      player.velocity.y -= GRAVITY * dt;
      player.velocity.y = Math.max(player.velocity.y, -48);
    }

    // 4. Sub-step displacement so fast falls never tunnel through thin floors
    const totalDx = player.velocity.x * dt;
    const totalDy = player.velocity.y * dt;
    const totalDz = player.velocity.z * dt;
    const maxDelta = Math.max(Math.abs(totalDx), Math.abs(totalDy), Math.abs(totalDz));
    const subSteps = Math.max(1, Math.ceil(maxDelta / MAX_STEP_DIST));
    const stepDx = totalDx / subSteps;
    const stepDy = totalDy / subSteps;
    const stepDz = totalDz / subSteps;

    const wasGrounded = player.onGround;
    const guardActive =
      rules.canSneakGuard && player.crouching && wasGrounded && !player.inWater;

    player.onGround = false;

    for (let s = 0; s < subSteps; s++) {
      this.moveAxisX(player, stepDx, guardActive);
      this.moveAxisY(player, stepDy);
      this.moveAxisZ(player, stepDz, guardActive);
    }

    // Respawn safety if player somehow falls below bedrock
    if (player.position.y < -12) {
      player.position.y = 64;
      player.velocity.set(0, 0, 0);
    }
  }

  private stepSpectator(player: Player, input: MovementInput, dt: number): void {
    player.resetMovementFlags();
    const eyeY = player.position.y + Player.EYE_HEIGHT - 0.12;
    player.headInWater = isLiquid(this.getBlock(player.position.x, eyeY, player.position.z));
    player.inWater = player.headInWater;

    // 3D forward vector from camera yaw + pitch
    const cosPitch = Math.cos(player.pitch);
    const fwdX = -Math.sin(player.yaw) * cosPitch;
    const fwdY = Math.sin(player.pitch);
    const fwdZ = -Math.cos(player.yaw) * cosPitch;

    // Horizontal right vector
    const rightX = Math.cos(player.yaw);
    const rightZ = -Math.sin(player.yaw);

    let dirX = fwdX * input.forward + rightX * input.strafe;
    let dirY = fwdY * input.forward + (input.jump ? 1 : 0) - (input.crouch ? 1 : 0);
    let dirZ = fwdZ * input.forward + rightZ * input.strafe;

    const len = Math.hypot(dirX, dirY, dirZ);
    if (len > 1) {
      dirX /= len;
      dirY /= len;
      dirZ /= len;
    }

    const blend = 1 - Math.exp(-10 * dt);
    player.velocity.x += (dirX * player.spectatorSpeed - player.velocity.x) * blend;
    player.velocity.y += (dirY * player.spectatorSpeed - player.velocity.y) * blend;
    player.velocity.z += (dirZ * player.spectatorSpeed - player.velocity.z) * blend;

    player.position.x += player.velocity.x * dt;
    player.position.y += player.velocity.y * dt;
    player.position.z += player.velocity.z * dt;
  }

  /**
   * Checks whether the player's hitbox overlaps solid voxels and lifts them
   * to the nearest open position above (used when leaving Spectator mode).
   * Returns true if the player had to be moved.
   */
  public ensureUnstuck(player: Player): boolean {
    if (!this.overlapsSolid(player)) {
      return false;
    }

    const startY = Math.max(1, Math.floor(player.position.y));
    for (let y = startY; y < CHUNK_HEIGHT - 2; y++) {
      player.position.y = y;
      if (!this.overlapsSolid(player)) {
        player.velocity.set(0, 0, 0);
        return true;
      }
    }

    player.position.y = CHUNK_HEIGHT + 2;
    player.velocity.set(0, 0, 0);
    return true;
  }

  private overlapsSolid(player: Player): boolean {
    const box = player.getAABB();
    const minX = Math.floor(box.minX + EPS);
    const maxX = Math.floor(box.maxX - EPS);
    const minY = Math.floor(box.minY + EPS);
    const maxY = Math.floor(box.maxY - EPS);
    const minZ = Math.floor(box.minZ + EPS);
    const maxZ = Math.floor(box.maxZ - EPS);

    for (let y = minY; y <= maxY; y++) {
      for (let x = minX; x <= maxX; x++) {
        for (let z = minZ; z <= maxZ; z++) {
          if (isSolid(this.getBlock(x, y, z))) return true;
        }
      }
    }
    return false;
  }

  private hasSupportUnderFootprint(cx: number, y: number, cz: number): boolean {
    const hw = Player.WIDTH * 0.5;
    const hd = Player.DEPTH * 0.5;
    const checkY = Math.floor(y - 0.08);
    const minX = Math.floor(cx - hw + EPS);
    const maxX = Math.floor(cx + hw - EPS);
    const minZ = Math.floor(cz - hd + EPS);
    const maxZ = Math.floor(cz + hd - EPS);

    for (let x = minX; x <= maxX; x++) {
      for (let z = minZ; z <= maxZ; z++) {
        if (isSolid(this.getBlock(x, checkY, z))) {
          return true;
        }
      }
    }
    return false;
  }

  private moveAxisX(player: Player, dx: number, guardActive: boolean): void {
    if (dx === 0) return;
    const box = player.getAABB();
    const minY = Math.floor(box.minY + EPS);
    const maxY = Math.floor(box.maxY - EPS);
    const minZ = Math.floor(box.minZ + EPS);
    const maxZ = Math.floor(box.maxZ - EPS);

    let resolvedDx = dx;
    if (dx > 0) {
      const targetMaxX = box.maxX + dx;
      const startX = Math.floor(box.maxX - EPS);
      const endX = Math.floor(targetMaxX);
      for (let x = startX; x <= endX; x++) {
        if (this.hasSolidInSliceX(x, minY, maxY, minZ, maxZ)) {
          const allowed = x - box.maxX - EPS;
          if (allowed < resolvedDx) {
            resolvedDx = Math.max(0, allowed);
            player.velocity.x = 0;
          }
          break;
        }
      }
    } else {
      const targetMinX = box.minX + dx;
      const startX = Math.floor(box.minX + EPS);
      const endX = Math.floor(targetMinX);
      for (let x = startX; x >= endX; x--) {
        if (this.hasSolidInSliceX(x, minY, maxY, minZ, maxZ)) {
          const allowed = x + 1 - box.minX + EPS;
          if (allowed > resolvedDx) {
            resolvedDx = Math.min(0, allowed);
            player.velocity.x = 0;
          }
          break;
        }
      }
    }

    if (
      guardActive &&
      resolvedDx !== 0 &&
      this.hasSupportUnderFootprint(player.position.x, player.position.y, player.position.z) &&
      !this.hasSupportUnderFootprint(player.position.x + resolvedDx, player.position.y, player.position.z)
    ) {
      resolvedDx = 0;
      player.velocity.x = 0;
    }

    player.position.x += resolvedDx;
  }

  private moveAxisY(player: Player, dy: number): void {
    if (dy === 0) return;
    const box = player.getAABB();
    const minX = Math.floor(box.minX + EPS);
    const maxX = Math.floor(box.maxX - EPS);
    const minZ = Math.floor(box.minZ + EPS);
    const maxZ = Math.floor(box.maxZ - EPS);

    let resolvedDy = dy;
    if (dy > 0) {
      const targetMaxY = box.maxY + dy;
      const startY = Math.floor(box.maxY - EPS);
      const endY = Math.floor(targetMaxY);
      for (let y = startY; y <= endY; y++) {
        if (this.hasSolidInSliceY(y, minX, maxX, minZ, maxZ)) {
          const allowed = y - box.maxY - EPS;
          if (allowed < resolvedDy) {
            resolvedDy = Math.max(0, allowed);
            player.velocity.y = 0;
          }
          break;
        }
      }
    } else {
      const targetMinY = box.minY + dy;
      const startY = Math.floor(box.minY + EPS);
      const endY = Math.floor(targetMinY);
      for (let y = startY; y >= endY; y--) {
        if (this.hasSolidInSliceY(y, minX, maxX, minZ, maxZ)) {
          const allowed = y + 1 - box.minY;
          if (allowed >= resolvedDy) {
            resolvedDy = Math.min(0, allowed);
            player.velocity.y = 0;
            player.onGround = true;
          }
          break;
        }
      }
    }

    player.position.y += resolvedDy;
  }

  private moveAxisZ(player: Player, dz: number, guardActive: boolean): void {
    if (dz === 0) return;
    const box = player.getAABB();
    const minX = Math.floor(box.minX + EPS);
    const maxX = Math.floor(box.maxX - EPS);
    const minY = Math.floor(box.minY + EPS);
    const maxY = Math.floor(box.maxY - EPS);

    let resolvedDz = dz;
    if (dz > 0) {
      const targetMaxZ = box.maxZ + dz;
      const startZ = Math.floor(box.maxZ - EPS);
      const endZ = Math.floor(targetMaxZ);
      for (let z = startZ; z <= endZ; z++) {
        if (this.hasSolidInSliceZ(z, minX, maxX, minY, maxY)) {
          const allowed = z - box.maxZ - EPS;
          if (allowed < resolvedDz) {
            resolvedDz = Math.max(0, allowed);
            player.velocity.z = 0;
          }
          break;
        }
      }
    } else {
      const targetMinZ = box.minZ + dz;
      const startZ = Math.floor(box.minZ + EPS);
      const endZ = Math.floor(targetMinZ);
      for (let z = startZ; z >= endZ; z--) {
        if (this.hasSolidInSliceZ(z, minX, maxX, minY, maxY)) {
          const allowed = z + 1 - box.minZ + EPS;
          if (allowed > resolvedDz) {
            resolvedDz = Math.min(0, allowed);
            player.velocity.z = 0;
          }
          break;
        }
      }
    }

    if (
      guardActive &&
      resolvedDz !== 0 &&
      this.hasSupportUnderFootprint(player.position.x, player.position.y, player.position.z) &&
      !this.hasSupportUnderFootprint(player.position.x, player.position.y, player.position.z + resolvedDz)
    ) {
      resolvedDz = 0;
      player.velocity.z = 0;
    }

    player.position.z += resolvedDz;
  }

  private hasSolidInSliceX(x: number, minY: number, maxY: number, minZ: number, maxZ: number): boolean {
    for (let y = minY; y <= maxY; y++) {
      for (let z = minZ; z <= maxZ; z++) {
        if (isSolid(this.getBlock(x, y, z))) return true;
      }
    }
    return false;
  }

  private hasSolidInSliceY(y: number, minX: number, maxX: number, minZ: number, maxZ: number): boolean {
    for (let x = minX; x <= maxX; x++) {
      for (let z = minZ; z <= maxZ; z++) {
        if (isSolid(this.getBlock(x, y, z))) return true;
      }
    }
    return false;
  }

  private hasSolidInSliceZ(z: number, minX: number, maxX: number, minY: number, maxY: number): boolean {
    for (let x = minX; x <= maxX; x++) {
      for (let y = minY; y <= maxY; y++) {
        if (isSolid(this.getBlock(x, y, z))) return true;
      }
    }
    return false;
  }
}
