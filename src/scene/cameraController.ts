import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import {
  computeProgressivePolarAngle,
  computeWeightedZoomFactor,
  groundHeightAt,
  type DemBuffer,
} from './metricTerrain';

export interface CameraFlightGoal {
  target: THREE.Vector3;
  dist: number;
  azimuth?: number;
}

const _offset = new THREE.Vector3();
const _sph = new THREE.Spherical();

export class WeightedTerrainCameraController {
  public readonly controls: OrbitControls;
  private camera: THREE.PerspectiveCamera;
  private domElement: HTMLElement;
  private demRef: { current: DemBuffer | null };
  private goal: CameraFlightGoal | null = null;
  private targetDist = 4200;
  private onWakeRender: () => void;

  constructor(
    camera: THREE.PerspectiveCamera,
    domElement: HTMLElement,
    demRef: { current: DemBuffer | null },
    isSoftwareGl: boolean,
    onWakeRender: () => void
  ) {
    this.camera = camera;
    this.domElement = domElement;
    this.demRef = demRef;
    this.onWakeRender = onWakeRender;

    this.controls = new OrbitControls(camera, domElement);
    this.controls.enableDamping = !isSoftwareGl;
    this.controls.dampingFactor = 0.085;
    this.controls.minDistance = 2.0; // 20 m close street / cat view
    this.controls.maxDistance = 16500; // 165 km regional view
    this.controls.maxPolarAngle = Math.PI * 0.485;
    this.controls.minPolarAngle = 0.12;
    this.controls.enableZoom = false; // Handled via logarithmic distance-weighted wheel & pinch
    this.controls.screenSpacePanning = false;
    this.controls.touches = {
      ONE: THREE.TOUCH.ROTATE,
      TWO: THREE.TOUCH.DOLLY_PAN,
    };

    this.controls.addEventListener('start', () => {
      this.goal = null;
      this.onWakeRender();
    });

    this.domElement.addEventListener('wheel', this.handleWheel, { passive: false });
  }

  private handleWheel = (e: WheelEvent) => {
    e.preventDefault();
    this.goal = null;
    const currentDist = this.camera.position.distanceTo(this.controls.target);
    const baseDist = Math.abs(this.targetDist - currentDist) > 1.0 ? this.targetDist : currentDist;
    const factor = computeWeightedZoomFactor(e.deltaY, baseDist);
    this.targetDist = Math.max(this.controls.minDistance, Math.min(this.controls.maxDistance, baseDist * factor));
    if (!this.controls.enableDamping) {
      this.applyDistanceAndPitch(this.targetDist, 1.0);
    }
    this.onWakeRender();
  };

  public applyZoomStep(direction: 'in' | 'out'): void {
    this.goal = null;
    const currentDist = this.camera.position.distanceTo(this.controls.target);
    const factor = direction === 'in' ? 0.48 : 2.05;
    this.targetDist = Math.max(this.controls.minDistance, Math.min(this.controls.maxDistance, currentDist * factor));
    if (!this.controls.enableDamping) {
      this.applyDistanceAndPitch(this.targetDist, 1.0);
    }
    this.onWakeRender();
  }

  public flyTo(x: number, z: number, dist: number, azimuth?: number): void {
    const dem = this.demRef.current;
    const y = dem ? groundHeightAt(dem, x, z) : 20;
    const clampedDist = Math.max(this.controls.minDistance, Math.min(this.controls.maxDistance, dist));
    this.targetDist = clampedDist;

    if (!this.controls.enableDamping) {
      // On software GL, snap smoothly in 1 clean frame so screenshots capture destination reliably
      this.controls.target.set(x, y + Math.min(4.0, clampedDist * 0.012), z);
      const polar = computeProgressivePolarAngle(clampedDist);
      const az = azimuth ?? 0.28;
      _sph.set(clampedDist, polar, az);
      _offset.setFromSpherical(_sph);
      this.camera.position.copy(this.controls.target).add(_offset);
      this.clampAboveTerrain();
      this.controls.update();
      this.goal = null;
      this.onWakeRender();
      return;
    }

    this.goal = {
      target: new THREE.Vector3(x, y + Math.min(4.0, clampedDist * 0.012), z),
      dist: clampedDist,
      azimuth,
    };
    this.onWakeRender();
  }

  public setImmediateOverview(): void {
    this.flyTo(0, 350, 11200, 0.06);
  }

  private applyDistanceAndPitch(desiredDist: number, alpha: number): void {
    _offset.copy(this.camera.position).sub(this.controls.target);
    if (_offset.lengthSq() < 1e-6) _offset.set(0, desiredDist * 0.7, desiredDist * 0.7);
    _sph.setFromVector3(_offset);
    _sph.radius = THREE.MathUtils.lerp(_sph.radius, desiredDist, alpha);
    const idealPolar = computeProgressivePolarAngle(_sph.radius);
    _sph.phi = THREE.MathUtils.lerp(_sph.phi, idealPolar, alpha * 0.65);
    _offset.setFromSpherical(_sph);
    this.camera.position.copy(this.controls.target).add(_offset);
  }

  private clampAboveTerrain(): void {
    const dem = this.demRef.current;
    if (!dem) return;
    const cx = this.camera.position.x;
    const cz = this.camera.position.z;
    const r = 4.5;
    const camGround = Math.max(
      groundHeightAt(dem, cx, cz),
      groundHeightAt(dem, cx + r, cz),
      groundHeightAt(dem, cx - r, cz),
      groundHeightAt(dem, cx, cz + r),
      groundHeightAt(dem, cx, cz - r)
    );
    const dist = this.camera.position.distanceTo(this.controls.target);
    const minCamY = camGround + Math.max(2.2, Math.min(18.0, dist * 0.14));
    if (this.camera.position.y < minCamY) {
      this.camera.position.y = minCamY;
    }
    const targGround = groundHeightAt(dem, this.controls.target.x, this.controls.target.z);
    if (this.controls.target.y < targGround - 0.5) {
      this.controls.target.y = targGround + 0.2;
    }
  }

  public update(dt: number): { dist: number; transitioning: boolean } {
    const lambda = 1 - Math.exp(-9.5 * Math.min(0.1, dt));
    let transitioning = false;

    if (this.goal) {
      this.controls.target.lerp(this.goal.target, lambda);
      _offset.copy(this.camera.position).sub(this.controls.target);
      _sph.setFromVector3(_offset);
      _sph.radius = THREE.MathUtils.lerp(_sph.radius, this.goal.dist, lambda);
      const idealPolar = computeProgressivePolarAngle(this.goal.dist);
      _sph.phi = THREE.MathUtils.lerp(_sph.phi, idealPolar, lambda);
      if (this.goal.azimuth !== undefined) {
        _sph.theta = THREE.MathUtils.lerp(_sph.theta, this.goal.azimuth, lambda);
      }
      _offset.setFromSpherical(_sph);
      this.camera.position.copy(this.controls.target).add(_offset);

      const posGap = this.controls.target.distanceTo(this.goal.target);
      const distGap = Math.abs(_sph.radius - this.goal.dist);
      if (posGap < 0.08 && distGap < 0.25) {
        this.goal = null;
      } else {
        transitioning = true;
      }
    } else {
      const currentDist = this.camera.position.distanceTo(this.controls.target);
      if (Math.abs(currentDist - this.targetDist) > 0.12) {
        this.applyDistanceAndPitch(this.targetDist, lambda);
        transitioning = true;
      }
    }

    this.controls.update();
    this.clampAboveTerrain();

    const dist = this.camera.position.distanceTo(this.controls.target);
    // Keep camera.near dynamic with distance so 15 m close-ups and 90 km vistas share zero Z-fighting
    const nextNear = Math.max(0.05, Math.min(25, dist * 0.012));
    if (Math.abs(this.camera.near - nextNear) / Math.max(0.05, this.camera.near) > 0.1) {
      this.camera.near = nextNear;
      this.camera.updateProjectionMatrix();
    }

    return { dist, transitioning };
  }

  public dispose(): void {
    this.domElement.removeEventListener('wheel', this.handleWheel);
    this.controls.dispose();
  }
}
