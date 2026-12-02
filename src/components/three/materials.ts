import * as THREE from 'three';
import { trackMat, type DisposableTracker } from './textures.ts';

export type FinishPreset = 'slate' | 'cobalt' | 'brass';

export interface MaterialPalette {
  plinth: THREE.MeshStandardMaterial;
  deck: THREE.MeshStandardMaterial;
  metalTrim: THREE.MeshPhysicalMaterial;
  spine: THREE.MeshPhysicalMaterial;
  glassShell: THREE.MeshPhysicalMaterial;
  conduit: THREE.MeshStandardMaterial;
  statusMaterials: Record<string, THREE.MeshStandardMaterial>;
  highlightEmissive: number;
}

export function createMaterialPalette(
  finish: FinishPreset,
  isSoftwareGl: boolean,
  tracker: DisposableTracker
): MaterialPalette {
  const finishConfig: Record<
    FinishPreset,
    {
      plinthColor: number;
      plinthRoughness: number;
      metalColor: number;
      metalRoughness: number;
      conduitColor: number;
    }
  > = {
    slate: {
      plinthColor: 0x334155,
      plinthRoughness: 0.72,
      metalColor: 0xcbd5e1,
      metalRoughness: 0.18,
      conduitColor: 0x1e3a8a,
    },
    cobalt: {
      plinthColor: 0x1e293b,
      plinthRoughness: 0.65,
      metalColor: 0x3b82f6,
      metalRoughness: 0.22,
      conduitColor: 0x60a5fa,
    },
    brass: {
      plinthColor: 0x27272a,
      plinthRoughness: 0.68,
      metalColor: 0xd4af37,
      metalRoughness: 0.2,
      conduitColor: 0xb45309,
    },
  };

  const cfg = finishConfig[finish];

  const plinth = trackMat(
    tracker,
    new THREE.MeshStandardMaterial({
      color: cfg.plinthColor,
      roughness: cfg.plinthRoughness,
      metalness: 0.12,
    })
  );

  const deck = trackMat(
    tracker,
    new THREE.MeshStandardMaterial({
      color: 0xf8fafc,
      roughness: 0.85,
      metalness: 0.04,
    })
  );

  // Anisotropic brushed metal with >= 0.25 roughness contrast vs plinth
  const metalTrim = trackMat(
    tracker,
    new THREE.MeshPhysicalMaterial({
      color: cfg.metalColor,
      metalness: 0.92,
      roughness: cfg.metalRoughness,
      anisotropy: 0.8,
      anisotropyRotation: Math.PI / 6,
      clearcoat: 0.35,
      clearcoatRoughness: 0.2,
    })
  );

  const spine = trackMat(
    tracker,
    new THREE.MeshPhysicalMaterial({
      color: 0x94a3b8,
      metalness: 0.9,
      roughness: 0.18,
      anisotropy: 0.75,
    })
  );

  // Optical glass shell with safe software-WebGL fallback
  const glassShell = trackMat(
    tracker,
    new THREE.MeshPhysicalMaterial({
      color: 0xe0f2fe,
      metalness: 0.0,
      roughness: 0.08,
      transmission: isSoftwareGl ? 0 : 0.78,
      transparent: true,
      opacity: isSoftwareGl ? 0.32 : 1.0,
      ior: 1.52,
      thickness: 0.8,
      attenuationColor: new THREE.Color(0xbfdbfe),
      attenuationDistance: 4.0,
      clearcoat: 1.0,
      clearcoatRoughness: 0.08,
      depthWrite: false,
    })
  );

  const conduit = trackMat(
    tracker,
    new THREE.MeshStandardMaterial({
      color: cfg.conduitColor,
      metalness: 0.55,
      roughness: 0.28,
    })
  );

  const makeStatusMat = (color: number, roughness = 0.42, metalness = 0.18) =>
    trackMat(
      tracker,
      new THREE.MeshStandardMaterial({
        color,
        roughness,
        metalness,
      })
    );

  const statusMaterials: Record<string, THREE.MeshStandardMaterial> = {
    completed: makeStatusMat(0x16a34a, 0.36, 0.22),
    approved: makeStatusMat(0x15803d, 0.36, 0.22),
    submitted: makeStatusMat(0x1e3a8a, 0.34, 0.26),
    under_review: makeStatusMat(0x2563eb, 0.36, 0.24),
    in_progress: makeStatusMat(0x0284c7, 0.4, 0.2),
    revision_requested: makeStatusMat(0xd97706, 0.44, 0.16),
    overdue: makeStatusMat(0xdc2626, 0.4, 0.18),
    rejected: makeStatusMat(0xb91c1c, 0.44, 0.16),
    draft: makeStatusMat(0x64748b, 0.62, 0.1),
    pending: makeStatusMat(0x94a3b8, 0.6, 0.1),
  };

  return {
    plinth,
    deck,
    metalTrim,
    spine,
    glassShell,
    conduit,
    statusMaterials,
    highlightEmissive: 0x1e3a8a,
  };
}
