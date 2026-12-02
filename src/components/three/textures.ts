import * as THREE from 'three';

export interface DisposableTracker {
  geometries: THREE.BufferGeometry[];
  materials: THREE.Material[];
  textures: THREE.Texture[];
}

export function trackGeo<T extends THREE.BufferGeometry>(
  tracker: DisposableTracker,
  geo: T
): T {
  tracker.geometries.push(geo);
  return geo;
}

export function trackMat<T extends THREE.Material>(
  tracker: DisposableTracker,
  mat: T
): T {
  tracker.materials.push(mat);
  return mat;
}

export function trackTex<T extends THREE.Texture>(
  tracker: DisposableTracker,
  tex: T
): T {
  tracker.textures.push(tex);
  return tex;
}

export function disposeTracked(tracker: DisposableTracker): void {
  for (const geo of tracker.geometries) {
    geo.dispose();
  }
  for (const mat of tracker.materials) {
    mat.dispose();
  }
  for (const tex of tracker.textures) {
    tex.dispose();
  }
  tracker.geometries.length = 0;
  tracker.materials.length = 0;
  tracker.textures.length = 0;
}

export function createArchitecturalFloorTexture(
  maxAnisotropy: number,
  tracker: DisposableTracker
): THREE.CanvasTexture {
  const size = 1024;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#E2E8F0';
  ctx.fillRect(0, 0, size, size);

  const cx = size / 2;
  const cy = size / 2;

  // Radial studio gradient
  const grad = ctx.createRadialGradient(cx, cy, 40, cx, cy, size * 0.5);
  grad.addColorStop(0, '#F8FAFC');
  grad.addColorStop(0.65, '#EDF2F7');
  grad.addColorStop(1, '#CBD5E1');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  // Subtle architectural grid
  ctx.strokeStyle = 'rgba(15, 23, 42, 0.06)';
  ctx.lineWidth = 1;
  const step = 64;
  for (let i = 0; i <= size; i += step) {
    ctx.beginPath();
    ctx.moveTo(i, 0);
    ctx.lineTo(i, size);
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(0, i);
    ctx.lineTo(size, i);
    ctx.stroke();
  }

  // Concentric technical dial rings
  const radii = [120, 220, 320, 420];
  for (let idx = 0; idx < radii.length; idx++) {
    const r = radii[idx];
    ctx.strokeStyle =
      idx === 2 ? 'rgba(30, 58, 138, 0.28)' : 'rgba(51, 65, 85, 0.16)';
    ctx.lineWidth = idx === 2 ? 2 : 1.2;
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.stroke();
  }

  // Precision degree tick marks around outer ring
  ctx.strokeStyle = 'rgba(30, 58, 138, 0.32)';
  for (let deg = 0; deg < 360; deg += 5) {
    const rad = (deg * Math.PI) / 180;
    const isMajor = deg % 30 === 0;
    const inner = isMajor ? 404 : 412;
    const outer = 420;
    ctx.lineWidth = isMajor ? 2 : 1;
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(rad) * inner, cy + Math.sin(rad) * inner);
    ctx.lineTo(cx + Math.cos(rad) * outer, cy + Math.sin(rad) * outer);
    ctx.stroke();
  }

  // Crosshair axes
  ctx.strokeStyle = 'rgba(30, 58, 138, 0.16)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(cx - 440, cy);
  ctx.lineTo(cx + 440, cy);
  ctx.moveTo(cx, cy - 440);
  ctx.lineTo(cx, cy + 440);
  ctx.stroke();

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = maxAnisotropy;
  texture.needsUpdate = true;
  return trackTex(tracker, texture);
}

export function createRadialContactShadowTexture(
  tracker: DisposableTracker
): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  const grad = ctx.createRadialGradient(
    size / 2,
    size / 2,
    size * 0.08,
    size / 2,
    size / 2,
    size * 0.5
  );
  grad.addColorStop(0, 'rgba(15, 23, 42, 0.42)');
  grad.addColorStop(0.5, 'rgba(15, 23, 42, 0.18)');
  grad.addColorStop(1, 'rgba(15, 23, 42, 0)');

  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.needsUpdate = true;
  return trackTex(tracker, texture);
}
