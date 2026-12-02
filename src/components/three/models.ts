import * as THREE from 'three';
import type { ProjectDetail, ProjectMilestone } from '../../types/splms.ts';
import type { MaterialPalette } from './materials.ts';
import {
  createArchitecturalFloorTexture,
  createRadialContactShadowTexture,
  trackGeo,
  trackMat,
  type DisposableTracker,
} from './textures.ts';

export type Selected3DEntity =
  | {
      kind: 'project';
      projectId: number;
      title: string;
      subtitle: string;
      status: string;
      completionPercent: number;
      overdueCount: number;
    }
  | {
      kind: 'foundation';
      projectId: number;
      title: string;
      subtitle: string;
      status: string;
      teamName: string;
      supervisorName: string;
    }
  | {
      kind: 'milestone';
      projectId: number;
      milestoneId: number;
      title: string;
      subtitle: string;
      status: string;
      dueDate: string;
      docCount: number;
      isOverdue: boolean;
    }
  | {
      kind: 'viva_eval';
      projectId: number;
      title: string;
      subtitle: string;
      status: string;
      vivaRoom: string | null;
      scoreText: string;
    };

export interface ExplodableNode {
  group: THREE.Group;
  baseY: number;
  explodeDeltaY: number;
}

export interface BuiltSceneData {
  root: THREE.Group;
  clickables: THREE.Object3D[];
  explodables: ExplodableNode[];
  disposeExtras: () => void;
}

function createPolygonShape(sides: number, radius: number): THREE.Shape {
  const shape = new THREE.Shape();
  for (let i = 0; i < sides; i++) {
    const angle = (i / sides) * Math.PI * 2 + Math.PI / sides;
    const x = Math.cos(angle) * radius;
    const y = Math.sin(angle) * radius;
    if (i === 0) shape.moveTo(x, y);
    else shape.lineTo(x, y);
  }
  shape.closePath();
  return shape;
}

function createExtrudedPrism(
  sides: number,
  radius: number,
  height: number,
  bevelSize: number,
  tracker: DisposableTracker
): THREE.BufferGeometry {
  const shape = createPolygonShape(sides, radius);
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: height,
    bevelEnabled: true,
    bevelSegments: 2,
    steps: 1,
    bevelSize,
    bevelThickness: bevelSize,
  });
  // Extrude builds along +Z; rotate -90 deg X so bottom sits near y=0 and grows along +Y
  geo.rotateX(-Math.PI / 2);
  geo.computeBoundingBox();
  if (geo.boundingBox) {
    const minY = geo.boundingBox.min.y;
    geo.translate(0, -minY, 0);
  }
  geo.computeVertexNormals();
  return trackGeo(tracker, geo);
}

function createLatheCollar(
  innerR: number,
  outerR: number,
  height: number,
  segments: number,
  tracker: DisposableTracker
): THREE.BufferGeometry {
  const points = [
    new THREE.Vector2(innerR, 0),
    new THREE.Vector2(outerR, 0),
    new THREE.Vector2(outerR + 0.04, height * 0.35),
    new THREE.Vector2(outerR, height * 0.85),
    new THREE.Vector2(innerR, height),
  ];
  const geo = new THREE.LatheGeometry(points, segments);
  geo.computeVertexNormals();
  return trackGeo(tracker, geo);
}

function createProxyHitMesh(
  radius: number,
  height: number,
  yCenter: number,
  entity: Selected3DEntity,
  tracker: DisposableTracker
): THREE.Mesh {
  const geo = trackGeo(
    tracker,
    new THREE.CylinderGeometry(radius, radius, height, 12)
  );
  const mat = trackMat(
    tracker,
    new THREE.MeshBasicMaterial({
      transparent: true,
      opacity: 0,
      depthWrite: false,
    })
  );
  const mesh = new THREE.Mesh(geo, mat);
  mesh.position.y = yCenter;
  mesh.layers.set(1);
  mesh.userData.entity = entity;
  return mesh;
}

function createStageDeck(
  maxAnisotropy: number,
  palette: MaterialPalette,
  tracker: DisposableTracker
): THREE.Group {
  const stage = new THREE.Group();

  // Contact shadow disc grounded under stage
  const shadowTex = createRadialContactShadowTexture(tracker);
  const shadowGeo = trackGeo(tracker, new THREE.PlaneGeometry(30, 30));
  shadowGeo.rotateX(-Math.PI / 2);
  const shadowMat = trackMat(
    tracker,
    new THREE.MeshBasicMaterial({
      map: shadowTex,
      transparent: true,
      opacity: 0.45,
      depthWrite: false,
    })
  );
  const shadowPlane = new THREE.Mesh(shadowGeo, shadowMat);
  shadowPlane.position.y = -0.34;
  stage.add(shadowPlane);

  // Outer beveled architectural plinth base
  const plinthGeo = trackGeo(
    tracker,
    new THREE.CylinderGeometry(11.4, 11.8, 0.32, 48)
  );
  const plinthMesh = new THREE.Mesh(plinthGeo, palette.plinth);
  plinthMesh.position.y = -0.18;
  plinthMesh.receiveShadow = true;
  stage.add(plinthMesh);

  // Textured architectural dial surface offset >= 0.02 above plinth to avoid Z-fighting
  const floorTex = createArchitecturalFloorTexture(maxAnisotropy, tracker);
  const deckGeo = trackGeo(tracker, new THREE.CylinderGeometry(11.1, 11.1, 0.04, 48));
  const deckMat = trackMat(
    tracker,
    new THREE.MeshStandardMaterial({
      map: floorTex,
      roughness: 0.82,
      metalness: 0.05,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    })
  );
  const deckMesh = new THREE.Mesh(deckGeo, deckMat);
  deckMesh.position.y = -0.02;
  deckMesh.receiveShadow = true;
  stage.add(deckMesh);

  // Brushed metal outer rim collar
  const rimGeo = trackGeo(tracker, new THREE.TorusGeometry(11.2, 0.08, 12, 72));
  rimGeo.rotateX(Math.PI / 2);
  const rimMesh = new THREE.Mesh(rimGeo, palette.metalTrim);
  rimMesh.position.y = 0.0;
  stage.add(rimMesh);

  // InstancedMesh perimeter calibration pegs (36 repeated architectural markers)
  const pegCount = 36;
  const pegGeo = trackGeo(tracker, new THREE.CylinderGeometry(0.06, 0.08, 0.14, 10));
  const pegs = new THREE.InstancedMesh(pegGeo, palette.metalTrim, pegCount);
  const dummy = new THREE.Object3D();
  for (let i = 0; i < pegCount; i++) {
    const angle = (i / pegCount) * Math.PI * 2;
    const r = 10.6;
    dummy.position.set(Math.cos(angle) * r, 0.07, Math.sin(angle) * r);
    dummy.rotation.set(0, -angle, 0);
    dummy.scale.setScalar(i % 3 === 0 ? 1.25 : 0.85);
    dummy.updateMatrix();
    pegs.setMatrixAt(i, dummy.matrix);
  }
  pegs.instanceMatrix.needsUpdate = true;
  pegs.computeBoundingSphere();
  stage.add(pegs);

  return stage;
}

export function buildPortfolioScene(
  projects: ProjectDetail[],
  palette: MaterialPalette,
  maxAnisotropy: number,
  tracker: DisposableTracker
): BuiltSceneData {
  const root = new THREE.Group();
  const clickables: THREE.Object3D[] = [];
  const explodables: ExplodableNode[] = [];

  root.add(createStageDeck(maxAnisotropy, palette, tracker));

  // Central Institutional Governance Hub (5-part procedural assembly)
  const hubGroup = new THREE.Group();
  const hubBase = new THREE.Mesh(
    createExtrudedPrism(8, 1.35, 0.35, 0.06, tracker),
    palette.plinth
  );
  hubBase.castShadow = true;
  hubBase.receiveShadow = true;
  hubGroup.add(hubBase);

  const hubCollar = new THREE.Mesh(
    createLatheCollar(0.7, 1.15, 0.25, 24, tracker),
    palette.metalTrim
  );
  hubCollar.position.y = 0.42;
  hubCollar.castShadow = true;
  hubGroup.add(hubCollar);

  const hubCore = new THREE.Mesh(
    createExtrudedPrism(6, 0.65, 1.5, 0.05, tracker),
    palette.conduit
  );
  hubCore.position.y = 0.62;
  hubCore.castShadow = true;
  hubGroup.add(hubCore);

  const hubGlass = new THREE.Mesh(
    trackGeo(tracker, new THREE.CylinderGeometry(0.9, 0.9, 1.65, 24)),
    palette.glassShell
  );
  hubGlass.position.y = 1.45;
  hubGlass.renderOrder = 2;
  hubGroup.add(hubGlass);

  const hubFinial = new THREE.Mesh(
    createLatheCollar(0.18, 0.85, 0.22, 24, tracker),
    palette.metalTrim
  );
  hubFinial.position.y = 2.28;
  hubGroup.add(hubFinial);

  root.add(hubGroup);

  const count = projects.length;
  if (count === 0) {
    return {
      root,
      clickables,
      explodables,
      disposeExtras: () => {},
    };
  }

  const ringRadius = count === 1 ? 0 : Math.min(7.4, 4.2 + count * 0.55);

  projects.forEach((project, idx) => {
    const angle = count === 1 ? 0 : (idx / count) * Math.PI * 2 - Math.PI / 2;
    const px = count === 1 ? 0 : Math.cos(angle) * ringRadius;
    const pz = count === 1 ? 0 : Math.sin(angle) * ringRadius;

    const tower = new THREE.Group();
    tower.position.set(px, 0, pz);

    // 1. Beveled hexagonal foundation plinth grounded at y = 0
    const plinth = new THREE.Mesh(
      createExtrudedPrism(6, 1.35, 0.34, 0.05, tracker),
      palette.plinth
    );
    plinth.castShadow = true;
    plinth.receiveShadow = true;
    tower.add(plinth);

    // 2. Brushed metal collar ring
    const collar = new THREE.Mesh(
      createLatheCollar(0.75, 1.18, 0.22, 20, tracker),
      palette.metalTrim
    );
    collar.position.y = 0.39;
    collar.castShadow = true;
    tower.add(collar);

    // 3. Proposal Status Gate Prism
    const proposalMat =
      palette.statusMaterials[project.proposalStatus] ??
      palette.statusMaterials.draft;
    const proposalPrism = new THREE.Mesh(
      createExtrudedPrism(6, 0.85, 0.52, 0.04, tracker),
      proposalMat
    );
    proposalPrism.position.y = 0.6;
    proposalPrism.castShadow = true;
    tower.add(proposalPrism);

    // 4. Central spine shaft
    const milestones = project.milestones;
    const tierCount = Math.max(milestones.length, 1);
    const spineHeight = 1.2 + tierCount * 0.58;
    const spine = new THREE.Mesh(
      trackGeo(tracker, new THREE.CylinderGeometry(0.14, 0.18, spineHeight, 16)),
      palette.spine
    );
    spine.position.y = 0.85 + spineHeight / 2;
    spine.castShadow = true;
    tower.add(spine);

    // 5. Explodable Milestone Tiers
    const baseStartY = 1.35;
    milestones.forEach((m, mIdx) => {
      const mGroup = new THREE.Group();
      const baseY = baseStartY + mIdx * 0.52;
      mGroup.position.y = baseY;

      const mStatusKey = m.isOverdue ? 'overdue' : m.status;
      const mMat =
        palette.statusMaterials[mStatusKey] ?? palette.statusMaterials.pending;

      const tierDisc = new THREE.Mesh(
        createExtrudedPrism(6, 0.72 - mIdx * 0.03, 0.3, 0.03, tracker),
        mMat
      );
      tierDisc.castShadow = true;
      mGroup.add(tierDisc);

      const tierTrim = new THREE.Mesh(
        trackGeo(
          tracker,
          new THREE.TorusGeometry(0.75 - mIdx * 0.03, 0.035, 8, 24)
        ),
        palette.metalTrim
      );
      tierTrim.rotation.x = Math.PI / 2;
      tierTrim.position.y = 0.18;
      mGroup.add(tierTrim);

      tower.add(mGroup);
      explodables.push({
        group: mGroup,
        baseY,
        explodeDeltaY: (mIdx + 1) * 0.35,
      });
    });

    // 6. Viva / Evaluation Crown Assembly (explodes cleanly at top)
    const crownGroup = new THREE.Group();
    const crownBaseY = baseStartY + tierCount * 0.52 + 0.15;
    crownGroup.position.y = crownBaseY;

    const crownMat = project.evaluation
      ? palette.statusMaterials.completed
      : project.viva
      ? palette.statusMaterials.submitted
      : palette.metalTrim;

    const crownCap = new THREE.Mesh(
      createLatheCollar(0.1, 0.55, 0.36, 20, tracker),
      crownMat
    );
    crownCap.castShadow = true;
    crownGroup.add(crownCap);

    if (project.viva || project.evaluation) {
      const halo = new THREE.Mesh(
        trackGeo(tracker, new THREE.TorusGeometry(0.78, 0.045, 10, 32)),
        palette.metalTrim
      );
      halo.rotation.x = Math.PI / 2;
      halo.position.y = 0.28;
      crownGroup.add(halo);
    }

    tower.add(crownGroup);
    explodables.push({
      group: crownGroup,
      baseY: crownBaseY,
      explodeDeltaY: (tierCount + 1.4) * 0.35,
    });

    // 7. Optical glass outer column sleeve (only when project > 1 so hub never overlaps)
    const sleeveHeight = tierCount * 0.52 + 0.55;
    const sleeve = new THREE.Mesh(
      trackGeo(tracker, new THREE.CylinderGeometry(0.95, 0.95, sleeveHeight, 20)),
      palette.glassShell
    );
    sleeve.position.y = baseStartY + sleeveHeight / 2 - 0.1;
    sleeve.renderOrder = 2;
    tower.add(sleeve);

    // 8. Curved TubeGeometry governance conduit from central hub to project plinth
    if (count > 1) {
      const startVec = new THREE.Vector3(
        Math.cos(angle) * 1.15,
        0.55,
        Math.sin(angle) * 1.15
      );
      const midVec = new THREE.Vector3(
        Math.cos(angle) * (ringRadius * 0.5),
        0.14,
        Math.sin(angle) * (ringRadius * 0.5)
      );
      const endVec = new THREE.Vector3(
        Math.cos(angle) * (ringRadius - 1.15),
        0.35,
        Math.sin(angle) * (ringRadius - 1.15)
      );
      const curve = new THREE.CatmullRomCurve3([startVec, midVec, endVec]);
      const conduitMesh = new THREE.Mesh(
        trackGeo(tracker, new THREE.TubeGeometry(curve, 24, 0.055, 8, false)),
        palette.conduit
      );
      conduitMesh.castShadow = true;
      root.add(conduitMesh);
    }

    // Simplified proxy hit-cylinder for responsive raycasting
    const totalHeight = crownBaseY + 0.9;
    const proxy = createProxyHitMesh(
      1.3,
      totalHeight,
      totalHeight / 2,
      {
        kind: 'project',
        projectId: project.id,
        title: project.title,
        subtitle: `${project.team?.name ?? 'Team'} · ${project.domain}`,
        status: project.proposalStatus,
        completionPercent: project.progress.completionPercent,
        overdueCount: project.progress.overdueCount,
      },
      tracker
    );
    tower.add(proxy);
    clickables.push(proxy);

    root.add(tower);
  });

  return {
    root,
    clickables,
    explodables,
    disposeExtras: () => {},
  };
}

export function buildProjectTowerScene(
  project: ProjectDetail,
  palette: MaterialPalette,
  maxAnisotropy: number,
  tracker: DisposableTracker
): BuiltSceneData {
  const root = new THREE.Group();
  const clickables: THREE.Object3D[] = [];
  const explodables: ExplodableNode[] = [];

  root.add(createStageDeck(maxAnisotropy, palette, tracker));

  const tower = new THREE.Group();
  root.add(tower);

  // Foundation Tier: Team & Proposal Gate (4-part assembly)
  const foundationGroup = new THREE.Group();
  const basePlinth = new THREE.Mesh(
    createExtrudedPrism(8, 3.2, 0.45, 0.08, tracker),
    palette.plinth
  );
  basePlinth.castShadow = true;
  basePlinth.receiveShadow = true;
  foundationGroup.add(basePlinth);

  const baseCollar = new THREE.Mesh(
    createLatheCollar(1.8, 2.7, 0.28, 32, tracker),
    palette.metalTrim
  );
  baseCollar.position.y = 0.52;
  baseCollar.castShadow = true;
  foundationGroup.add(baseCollar);

  const proposalMat =
    palette.statusMaterials[project.proposalStatus] ??
    palette.statusMaterials.draft;
  const proposalPrism = new THREE.Mesh(
    createExtrudedPrism(6, 2.0, 0.65, 0.06, tracker),
    proposalMat
  );
  proposalPrism.position.y = 0.82;
  proposalPrism.castShadow = true;
  foundationGroup.add(proposalPrism);

  // Team member satellite pylons around the foundation
  const members = project.team?.members ?? [];
  const memberCount = Math.max(members.length, 1);
  for (let i = 0; i < memberCount; i++) {
    const angle = (i / memberCount) * Math.PI * 2;
    const pylon = new THREE.Mesh(
      createExtrudedPrism(4, 0.28, 0.55, 0.03, tracker),
      palette.conduit
    );
    pylon.position.set(Math.cos(angle) * 2.55, 0.52, Math.sin(angle) * 2.55);
    pylon.castShadow = true;
    foundationGroup.add(pylon);
  }

  const foundationProxy = createProxyHitMesh(
    3.1,
    1.55,
    0.78,
    {
      kind: 'foundation',
      projectId: project.id,
      title: project.title,
      subtitle: `Proposal v${project.proposalVersion} · ${project.domain}`,
      status: project.proposalStatus,
      teamName: project.team?.name ?? 'Team',
      supervisorName: project.supervisor?.name ?? 'Unassigned',
    },
    tracker
  );
  foundationGroup.add(foundationProxy);
  clickables.push(foundationProxy);
  tower.add(foundationGroup);

  // Central structural spine extending through all exploded milestone tiers
  const milestones: ProjectMilestone[] = project.milestones;
  const maxTowerHeight = 2.5 + milestones.length * 1.4 + 2.4;
  const spine = new THREE.Mesh(
    trackGeo(tracker, new THREE.CylinderGeometry(0.24, 0.3, maxTowerHeight, 24)),
    palette.spine
  );
  spine.position.y = 0.8 + maxTowerHeight / 2;
  spine.castShadow = true;
  tower.add(spine);

  // Dual vertical workflow conduit tubes flanking the central spine
  [-1.95, 1.95].forEach((xOffset) => {
    const curve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(xOffset, 0.85, 0),
      new THREE.Vector3(xOffset * 0.92, maxTowerHeight * 0.5, 0),
      new THREE.Vector3(xOffset * 0.72, maxTowerHeight - 0.6, 0),
    ]);
    const tube = new THREE.Mesh(
      trackGeo(tracker, new THREE.TubeGeometry(curve, 32, 0.06, 8, false)),
      palette.conduit
    );
    tube.castShadow = true;
    tower.add(tube);
  });

  // Explodable Milestone Tiers (each built as a 4-part architectural slab assembly)
  const tierStartY = 1.75;
  const tierSpacing = 0.88;

  milestones.forEach((m, idx) => {
    const tierGroup = new THREE.Group();
    const baseY = tierStartY + idx * tierSpacing;
    tierGroup.position.y = baseY;

    const statusKey = m.isOverdue ? 'overdue' : m.status;
    const statusMat =
      palette.statusMaterials[statusKey] ?? palette.statusMaterials.pending;

    const radius = Math.max(1.2, 2.05 - idx * 0.07);

    // Part 1: Chamfered milestone platform
    const slab = new THREE.Mesh(
      createExtrudedPrism(6, radius, 0.42, 0.05, tracker),
      palette.deck
    );
    slab.castShadow = true;
    slab.receiveShadow = true;
    tierGroup.add(slab);

    // Part 2: Status-coded recessed core collar
    const statusCore = new THREE.Mesh(
      createExtrudedPrism(6, radius * 0.78, 0.22, 0.03, tracker),
      statusMat
    );
    statusCore.position.y = 0.44;
    statusCore.castShadow = true;
    tierGroup.add(statusCore);

    // Part 3: Brushed metallic perimeter band
    const band = new THREE.Mesh(
      trackGeo(tracker, new THREE.TorusGeometry(radius * 1.02, 0.045, 10, 32)),
      palette.metalTrim
    );
    band.rotation.x = Math.PI / 2;
    band.position.y = 0.26;
    tierGroup.add(band);

    // Part 4: Optical glass enclosure ring around completed or submitted tiers
    const glassRing = new THREE.Mesh(
      trackGeo(
        tracker,
        new THREE.CylinderGeometry(radius * 0.96, radius * 0.96, 0.34, 24)
      ),
      palette.glassShell
    );
    glassRing.position.y = 0.42;
    glassRing.renderOrder = 2;
    tierGroup.add(glassRing);

    const proxy = createProxyHitMesh(
      radius * 1.08,
      0.78,
      0.38,
      {
        kind: 'milestone',
        projectId: project.id,
        milestoneId: m.id,
        title: `${m.orderIndex}. ${m.name}`,
        subtitle: m.description,
        status: m.isOverdue ? 'overdue' : m.status,
        dueDate: m.dueDate,
        docCount: m.documents.length,
        isOverdue: m.isOverdue,
      },
      tracker
    );
    tierGroup.add(proxy);
    clickables.push(proxy);

    tower.add(tierGroup);
    explodables.push({
      group: tierGroup,
      baseY,
      explodeDeltaY: (idx + 1) * 0.58,
    });
  });

  // Crown Tier: Viva & Weighted Evaluation Pavilion
  const crownGroup = new THREE.Group();
  const crownBaseY = tierStartY + milestones.length * tierSpacing + 0.25;
  crownGroup.position.y = crownBaseY;

  const crownStatus = project.evaluation
    ? 'completed'
    : project.viva
    ? 'submitted'
    : 'pending';
  const crownMat =
    palette.statusMaterials[crownStatus] ?? palette.statusMaterials.pending;

  const crownDeck = new THREE.Mesh(
    createLatheCollar(0.35, 1.45, 0.35, 32, tracker),
    palette.metalTrim
  );
  crownDeck.castShadow = true;
  crownGroup.add(crownDeck);

  const crownBeacon = new THREE.Mesh(
    createExtrudedPrism(8, 0.88, 0.62, 0.05, tracker),
    crownMat
  );
  crownBeacon.position.y = 0.36;
  crownBeacon.castShadow = true;
  crownGroup.add(crownBeacon);

  const crownHalo = new THREE.Mesh(
    trackGeo(tracker, new THREE.TorusGeometry(1.58, 0.055, 12, 48)),
    palette.metalTrim
  );
  crownHalo.rotation.x = Math.PI / 2;
  crownHalo.position.y = 0.62;
  crownGroup.add(crownHalo);

  const crownGlass = new THREE.Mesh(
    trackGeo(tracker, new THREE.CylinderGeometry(1.15, 1.35, 0.85, 24)),
    palette.glassShell
  );
  crownGlass.position.y = 0.72;
  crownGlass.renderOrder = 2;
  crownGroup.add(crownGlass);

  const crownProxy = createProxyHitMesh(
    1.65,
    1.25,
    0.6,
    {
      kind: 'viva_eval',
      projectId: project.id,
      title: 'Viva & Weighted Evaluation',
      subtitle: project.evaluation
        ? `Evaluated by ${project.evaluation.evaluatorName}`
        : project.viva
        ? `Scheduled at ${project.viva.room}`
        : 'Unlocks when all core milestones complete',
      status: crownStatus,
      vivaRoom: project.viva?.room ?? null,
      scoreText: project.evaluation
        ? `${project.evaluation.totalWeightedScore.toFixed(1)}%`
        : 'Pending',
    },
    tracker
  );
  crownGroup.add(crownProxy);
  clickables.push(crownProxy);

  tower.add(crownGroup);
  explodables.push({
    group: crownGroup,
    baseY: crownBaseY,
    explodeDeltaY: (milestones.length + 1.5) * 0.58,
  });

  return {
    root,
    clickables,
    explodables,
    disposeExtras: () => {},
  };
}
