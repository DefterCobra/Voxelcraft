import * as THREE from 'three';

export const SKY_COLOR = '#87ceeb';
export const UNDERWATER_COLOR = '#1e4e79';
export const BASE_FOV = 75;
export const SPRINT_FOV = 85;

/**
 * Manages the Three.js WebGLRenderer, scene, sky/underwater fog, camera, lighting, and resize handling.
 */
export class Renderer {
  public readonly scene: THREE.Scene;
  public readonly camera: THREE.PerspectiveCamera;
  public readonly webgl: THREE.WebGLRenderer;

  private readonly skyColor = new THREE.Color(SKY_COLOR);
  private readonly underwaterColor = new THREE.Color(UNDERWATER_COLOR);
  private readonly fog: THREE.Fog;
  private isUnderwater = false;
  private readonly onResizeBound: () => void;

  constructor(container: HTMLElement) {
    this.scene = new THREE.Scene();
    this.scene.background = this.skyColor.clone();
    // Distance fog matched to render distance (~6 chunks * 16 blocks = 96)
    this.fog = new THREE.Fog(SKY_COLOR, 48, 92);
    this.scene.fog = this.fog;

    const width = container.clientWidth || window.innerWidth;
    const height = container.clientHeight || window.innerHeight;

    this.camera = new THREE.PerspectiveCamera(BASE_FOV, width / height, 0.1, 220);

    this.webgl = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    this.webgl.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.webgl.setSize(width, height);
    this.webgl.outputColorSpace = THREE.SRGBColorSpace;
    container.appendChild(this.webgl.domElement);

    // Balanced daylight illumination (vertex colors carry directional shading + AO)
    const hemiLight = new THREE.HemisphereLight('#dff2ff', '#7c6a54', 1.15);
    this.scene.add(hemiLight);

    const sunLight = new THREE.DirectionalLight('#fff8e7', 0.65);
    sunLight.position.set(48, 96, 32);
    this.scene.add(sunLight);

    this.onResizeBound = () => this.handleResize(container);
    window.addEventListener('resize', this.onResizeBound);
  }

  public updateFov(targetFov: number, dt: number): void {
    const alpha = 1 - Math.exp(-12 * dt);
    const next = this.camera.fov + (targetFov - this.camera.fov) * alpha;
    if (Math.abs(next - this.camera.fov) > 0.01) {
      this.camera.fov = next;
      this.camera.updateProjectionMatrix();
    }
  }

  public setUnderwater(underwater: boolean): void {
    if (this.isUnderwater === underwater) return;
    this.isUnderwater = underwater;

    if (underwater) {
      this.scene.background = this.underwaterColor;
      this.fog.color.copy(this.underwaterColor);
      this.fog.near = 2;
      this.fog.far = 22;
    } else {
      this.scene.background = this.skyColor;
      this.fog.color.copy(this.skyColor);
      this.fog.near = 48;
      this.fog.far = 92;
    }
  }

  private handleResize(container: HTMLElement): void {
    const width = container.clientWidth || window.innerWidth;
    const height = container.clientHeight || window.innerHeight;
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    this.webgl.setSize(width, height);
  }

  public render(): void {
    this.webgl.render(this.scene, this.camera);
  }

  public dispose(): void {
    window.removeEventListener('resize', this.onResizeBound);
    this.webgl.dispose();
  }
}
