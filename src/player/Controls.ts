import { MovementInput } from '../physics/VoxelPhysics';
import { Player } from '../player/Player';

const MOUSE_SENSITIVITY = 0.0022;
const MAX_PITCH = Math.PI / 2 - 0.01;
const DOUBLE_TAP_WINDOW_MS = 280;

/**
 * Manages Pointer Lock API, mouse look, keyboard movement input,
 * double-tap W sprint latching, chat input gating, and stuck-key protection.
 */
export class Controls {
  private readonly domElement: HTMLElement;
  private readonly player: Player;
  private readonly keys = new Set<string>();

  private lastWTapTime = 0;
  private doubleTapSprint = false;
  private enabled = true;

  private readonly onClickBound: () => void;
  private readonly onMouseMoveBound: (event: MouseEvent) => void;
  private readonly onKeyDownBound: (event: KeyboardEvent) => void;
  private readonly onKeyUpBound: (event: KeyboardEvent) => void;
  private readonly onBlurBound: () => void;
  private readonly onVisibilityBound: () => void;

  constructor(domElement: HTMLElement, player: Player) {
    this.domElement = domElement;
    this.player = player;

    this.onClickBound = () => {
      if (!this.enabled) return;
      this.lockPointer();
    };

    this.onMouseMoveBound = (event: MouseEvent) => {
      if (!this.enabled || document.pointerLockElement !== this.domElement) return;
      this.player.yaw -= event.movementX * MOUSE_SENSITIVITY;
      this.player.pitch -= event.movementY * MOUSE_SENSITIVITY;
      this.player.pitch = Math.max(-MAX_PITCH, Math.min(MAX_PITCH, this.player.pitch));
    };

    this.onKeyDownBound = (event: KeyboardEvent) => {
      if (!this.enabled) return;
      if (event.code === 'Space') {
        event.preventDefault();
      }

      if (event.code === 'KeyW' && !event.repeat) {
        const now = performance.now();
        if (now - this.lastWTapTime <= DOUBLE_TAP_WINDOW_MS) {
          this.doubleTapSprint = true;
        }
        this.lastWTapTime = now;
      }

      if (event.code === 'ShiftLeft' || event.code === 'ShiftRight') {
        this.doubleTapSprint = false;
      }

      this.keys.add(event.code);
    };

    this.onKeyUpBound = (event: KeyboardEvent) => {
      if (event.code === 'KeyW') {
        this.doubleTapSprint = false;
      }
      this.keys.delete(event.code);
    };

    this.onBlurBound = () => {
      this.clearKeys();
    };

    this.onVisibilityBound = () => {
      if (document.hidden) {
        this.clearKeys();
      }
    };

    this.domElement.addEventListener('click', this.onClickBound);
    document.addEventListener('mousemove', this.onMouseMoveBound);
    window.addEventListener('keydown', this.onKeyDownBound);
    window.addEventListener('keyup', this.onKeyUpBound);
    window.addEventListener('blur', this.onBlurBound);
    document.addEventListener('visibilitychange', this.onVisibilityBound);
  }

  public get isLocked(): boolean {
    return document.pointerLockElement === this.domElement;
  }

  public setEnabled(enabled: boolean): void {
    this.enabled = enabled;
    if (!enabled) {
      this.clearKeys();
    }
  }

  public lockPointer(): void {
    if (document.pointerLockElement !== this.domElement) {
      try {
        void this.domElement.requestPointerLock();
      } catch {
        // Ignore browser rejections when not triggered by a direct gesture
      }
    }
  }

  public unlockPointer(): void {
    if (document.pointerLockElement === this.domElement) {
      document.exitPointerLock();
    }
  }

  public clearKeys(): void {
    this.keys.clear();
    this.doubleTapSprint = false;
    this.lastWTapTime = 0;
  }

  public getMovementInput(): MovementInput {
    if (!this.enabled) {
      return { forward: 0, strafe: 0, jump: false, crouch: false, sprint: false };
    }

    let forward = 0;
    let strafe = 0;

    if (this.keys.has('KeyW') || this.keys.has('ArrowUp')) forward += 1;
    if (this.keys.has('KeyS') || this.keys.has('ArrowDown')) forward -= 1;
    if (this.keys.has('KeyD') || this.keys.has('ArrowRight')) strafe += 1;
    if (this.keys.has('KeyA') || this.keys.has('ArrowLeft')) strafe -= 1;

    const crouch = this.keys.has('ShiftLeft') || this.keys.has('ShiftRight');
    const sprintKey = this.keys.has('ControlLeft') || this.keys.has('ControlRight');
    const sprint = !crouch && forward > 0 && (sprintKey || this.doubleTapSprint);

    return {
      forward,
      strafe,
      jump: this.keys.has('Space'),
      crouch,
      sprint,
    };
  }

  public dispose(): void {
    this.domElement.removeEventListener('click', this.onClickBound);
    document.removeEventListener('mousemove', this.onMouseMoveBound);
    window.removeEventListener('keydown', this.onKeyDownBound);
    window.removeEventListener('keyup', this.onKeyUpBound);
    window.removeEventListener('blur', this.onBlurBound);
    document.removeEventListener('visibilitychange', this.onVisibilityBound);
  }
}
