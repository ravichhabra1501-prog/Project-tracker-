import { useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { RectAreaLightUniformsLib } from 'three/addons/lights/RectAreaLightUniformsLib.js';
import {
  ArrowUpRight,
  Box,
  ChevronDown,
  ChevronUp,
  Layers,
  X,
} from 'lucide-react';
import type { ProjectDetail } from '../types/splms.ts';
import { StatusLabel } from './StatusLabel.tsx';
import { createMaterialPalette, type FinishPreset } from './three/materials.ts';
import {
  buildPortfolioScene,
  buildProjectTowerScene,
  type ExplodableNode,
  type Selected3DEntity,
} from './three/models.ts';
import { disposeTracked, type DisposableTracker } from './three/textures.ts';

type CameraPreset = 'hero' | 'iso' | 'top' | 'low';
type ViewMode = 'portfolio' | 'tower';

interface Project3DExplorerProps {
  projects: ProjectDetail[];
  initialProjectId?: number | null;
  onSelectProject: (projectId: number) => void;
}

const _camDest = new THREE.Vector3();
const _lookDest = new THREE.Vector3();

function detectSoftwareWebGL(): { supported: boolean; isSoftwareGl: boolean } {
  try {
    const probeCanvas = document.createElement('canvas');
    const gl = probeCanvas.getContext('webgl2');
    if (!gl) {
      return { supported: false, isSoftwareGl: true };
    }
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param) ?? '');
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    const isSoftwareGl =
      /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
    return { supported: true, isSoftwareGl };
  } catch {
    return { supported: false, isSoftwareGl: true };
  }
}

function getCameraPresetVectors(
  preset: CameraPreset,
  mode: ViewMode
): { pos: [number, number, number]; target: [number, number, number] } {
  if (mode === 'portfolio') {
    switch (preset) {
      case 'iso':
        return { pos: [14, 12, 14], target: [0, 2.0, 0] };
      case 'top':
        return { pos: [0, 22, 0.01], target: [0, 0, 0] };
      case 'low':
        return { pos: [13, 3.2, 11], target: [0, 2.8, 0] };
      case 'hero':
      default:
        return { pos: [12.5, 9.2, 15.5], target: [0, 2.1, 0] };
    }
  }

  switch (preset) {
    case 'iso':
      return { pos: [9.5, 9.5, 9.5], target: [0, 4.6, 0] };
    case 'top':
      return { pos: [0, 18.5, 0.01], target: [0, 4.0, 0] };
    case 'low':
      return { pos: [8.8, 2.2, 9.2], target: [0, 4.8, 0] };
    case 'hero':
    default:
      return { pos: [9.5, 6.8, 12.2], target: [0, 4.5, 0] };
  }
}

export function Project3DExplorer({
  projects,
  initialProjectId = null,
  onSelectProject,
}: Project3DExplorerProps) {
  const canvasMountRef = useRef<HTMLDivElement | null>(null);

  const [viewMode, setViewMode] = useState<ViewMode>(
    initialProjectId ? 'tower' : 'portfolio'
  );
  const [focusedProjectId, setFocusedProjectId] = useState<number | null>(
    initialProjectId ?? projects[0]?.id ?? null
  );
  const [explodeRatio, setExplodeRatio] = useState<number>(
    initialProjectId ? 0.35 : 0
  );
  const [finish, setFinish] = useState<FinishPreset>('slate');
  const [cameraPreset, setCameraPreset] = useState<CameraPreset>('hero');
  const [dockCollapsed, setDockCollapsed] = useState(false);

  const [hoveredEntity, setHoveredEntity] = useState<Selected3DEntity | null>(
    null
  );
  const [selectedEntity, setSelectedEntity] =
    useState<Selected3DEntity | null>(null);
  const [webglStatus, setWebglStatus] = useState<
    'ready' | 'lost' | 'unsupported'
  >('ready');

  const focusedProject = useMemo(() => {
    if (projects.length === 0) return null;
    return (
      projects.find((p) => p.id === focusedProjectId) ?? projects[0] ?? null
    );
  }, [projects, focusedProjectId]);

  useEffect(() => {
    if (initialProjectId) {
      setFocusedProjectId(initialProjectId);
      setViewMode('tower');
      setExplodeRatio(0.35);
    }
  }, [initialProjectId]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'SELECT' ||
          target.tagName === 'TEXTAREA')
      ) {
        return;
      }
      if (e.key === 'h' || e.key === 'H') {
        setDockCollapsed((prev) => !prev);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  // Mutable refs bridging React state cleanly to the persistent WebGL runtime
  const stateRef = useRef({
    targetExplode: explodeRatio,
    currentExplode: explodeRatio,
    cameraAnimating: false,
    camTargetPos: new THREE.Vector3(12.5, 9.2, 15.5),
    camTargetLook: new THREE.Vector3(0, 2.1, 0),
    clickables: [] as THREE.Object3D[],
    explodables: [] as ExplodableNode[],
    requestRender: () => {},
    rebuildScene: () => {},
  });

  const latestPropsRef = useRef({
    projects,
    focusedProject,
    viewMode,
    finish,
  });
  latestPropsRef.current = {
    projects,
    focusedProject,
    viewMode,
    finish,
  };

  // Initialize Three.js WebGLRenderer, studio lighting, OrbitControls, and raycaster ONCE
  useEffect(() => {
    const mountEl = canvasMountRef.current;
    if (!mountEl) return;

    const probe = detectSoftwareWebGL();
    if (!probe.supported) {
      setWebglStatus('unsupported');
      return;
    }

    const { isSoftwareGl } = probe;
    const reducedMotion = window.matchMedia(
      '(prefers-reduced-motion: reduce)'
    ).matches;

    const renderer = new THREE.WebGLRenderer({
      antialias: !isSoftwareGl,
      powerPreference: 'high-performance',
    });
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.08;
    renderer.setPixelRatio(
      isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2)
    );
    renderer.shadowMap.enabled = !isSoftwareGl;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    const width = Math.max(mountEl.clientWidth, 320);
    const height = Math.max(mountEl.clientHeight, 320);
    renderer.setSize(width, height);
    renderer.domElement.style.display = 'block';
    renderer.domElement.style.width = '100%';
    renderer.domElement.style.height = '100%';
    mountEl.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0xf1f5f9);
    scene.fog = new THREE.FogExp2(0xf1f5f9, 0.012);

    const pmremGenerator = new THREE.PMREMGenerator(renderer);
    const roomEnv = new RoomEnvironment();
    const envTarget = pmremGenerator.fromScene(roomEnv, 0.04);
    scene.environment = envTarget.texture;
    roomEnv.dispose();
    pmremGenerator.dispose();

    const camera = new THREE.PerspectiveCamera(42, width / height, 0.2, 160);
    const initialVecs = getCameraPresetVectors(
      latestPropsRef.current.viewMode === 'tower' ? 'hero' : 'hero',
      latestPropsRef.current.viewMode
    );
    camera.position.set(...initialVecs.pos);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.target.set(...initialVecs.target);
    controls.enableDamping = !isSoftwareGl && !reducedMotion;
    controls.dampingFactor = 0.06;
    controls.autoRotate = false;
    controls.minDistance = 4.5;
    controls.maxDistance = 36;
    controls.maxPolarAngle = Math.PI * 0.485;
    controls.update();

    // 3-Point Studio Lighting Rig
    const hemiLight = new THREE.HemisphereLight(0xdbeafe, 0x1e293b, 0.75);
    scene.add(hemiLight);

    const keyLight = new THREE.DirectionalLight(0xfff4e6, 2.2);
    keyLight.position.set(11, 18, 12);
    keyLight.castShadow = !isSoftwareGl;
    keyLight.shadow.mapSize.width = 2048;
    keyLight.shadow.mapSize.height = 2048;
    keyLight.shadow.camera.near = 2;
    keyLight.shadow.camera.far = 48;
    const d = 16;
    keyLight.shadow.camera.left = -d;
    keyLight.shadow.camera.right = d;
    keyLight.shadow.camera.top = d;
    keyLight.shadow.camera.bottom = -d;
    keyLight.shadow.bias = -0.0005;
    keyLight.shadow.normalBias = 0.02;
    scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight(0x93c5fd, 1.15);
    rimLight.position.set(-12, 10, -14);
    scene.add(rimLight);

    let areaLight: THREE.RectAreaLight | null = null;
    if (!isSoftwareGl) {
      RectAreaLightUniformsLib.init();
      areaLight = new THREE.RectAreaLight(0xffffff, 2.4, 14, 14);
      areaLight.position.set(0, 16, 4);
      areaLight.lookAt(0, 2, 0);
      scene.add(areaLight);
    }

    const tracker: DisposableTracker = {
      geometries: [],
      materials: [],
      textures: [],
    };
    let activeGroup: THREE.Group | null = null;
    const maxAnisotropy = renderer.capabilities.getMaxAnisotropy();

    const rebuildScene = () => {
      if (activeGroup) {
        scene.remove(activeGroup);
        activeGroup = null;
      }
      disposeTracked(tracker);

      const {
        projects: currProjects,
        focusedProject: currFocused,
        viewMode: currMode,
        finish: currFinish,
      } = latestPropsRef.current;

      const palette = createMaterialPalette(currFinish, isSoftwareGl, tracker);
      const built =
        currMode === 'tower' && currFocused
          ? buildProjectTowerScene(currFocused, palette, maxAnisotropy, tracker)
          : buildPortfolioScene(currProjects, palette, maxAnisotropy, tracker);

      activeGroup = built.root;
      stateRef.current.clickables = built.clickables;
      stateRef.current.explodables = built.explodables;
      for (const item of built.explodables) {
        item.group.position.y =
          item.baseY + item.explodeDeltaY * stateRef.current.currentExplode;
      }
      scene.add(activeGroup);

      if (!isSoftwareGl) {
        renderer.compile(scene, camera);
      }
    };
    stateRef.current.rebuildScene = rebuildScene;

    // Coalesced On-Demand Renderer + Software-WebGL Pacing
    let frameId = 0;
    let disposed = false;
    let renderBusy = false;
    let renderDirty = false;
    let lastTickTime = performance.now();

    function afterDraw(cb: () => void) {
      const gl = renderer.getContext() as WebGL2RenderingContext;
      const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      gl.flush();
      const poll = () => {
        if (disposed) {
          if (sync) gl.deleteSync(sync);
          return;
        }
        const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
        if (state === gl.UNSIGNALED) {
          frameId = window.setTimeout(poll, 5);
        } else {
          if (sync) gl.deleteSync(sync);
          frameId = window.setTimeout(cb, 80);
        }
      };
      frameId = window.setTimeout(poll, 5);
    }

    function requestRender() {
      if (disposed) return;
      if (renderBusy) {
        renderDirty = true;
        return;
      }
      renderBusy = true;
      frameId = requestAnimationFrame((now) => {
        if (disposed) return;
        renderDirty = false;
        const rawDelta = (now - lastTickTime) / 1000;
        lastTickTime = now;
        const delta = Math.min(Math.max(rawDelta, 0.001), 0.1);

        let needsFollowUpFrame = false;

        // Smooth exploded-view interpolation
        const explodeDiff =
          stateRef.current.targetExplode - stateRef.current.currentExplode;
        if (Math.abs(explodeDiff) > 0.0015) {
          stateRef.current.currentExplode = reducedMotion
            ? stateRef.current.targetExplode
            : THREE.MathUtils.damp(
                stateRef.current.currentExplode,
                stateRef.current.targetExplode,
                8.5,
                delta
              );
          for (const item of stateRef.current.explodables) {
            item.group.position.y =
              item.baseY + item.explodeDeltaY * stateRef.current.currentExplode;
          }
          needsFollowUpFrame = true;
        } else if (stateRef.current.currentExplode !== stateRef.current.targetExplode) {
          stateRef.current.currentExplode = stateRef.current.targetExplode;
          for (const item of stateRef.current.explodables) {
            item.group.position.y =
              item.baseY + item.explodeDeltaY * stateRef.current.currentExplode;
          }
        }

        // Smooth camera preset interpolation (cancelled immediately on user OrbitControls 'start')
        if (stateRef.current.cameraAnimating) {
          if (reducedMotion) {
            camera.position.copy(stateRef.current.camTargetPos);
            controls.target.copy(stateRef.current.camTargetLook);
            stateRef.current.cameraAnimating = false;
          } else {
            _camDest.copy(stateRef.current.camTargetPos);
            _lookDest.copy(stateRef.current.camTargetLook);
            camera.position.x = THREE.MathUtils.damp(
              camera.position.x,
              _camDest.x,
              7,
              delta
            );
            camera.position.y = THREE.MathUtils.damp(
              camera.position.y,
              _camDest.y,
              7,
              delta
            );
            camera.position.z = THREE.MathUtils.damp(
              camera.position.z,
              _camDest.z,
              7,
              delta
            );
            controls.target.x = THREE.MathUtils.damp(
              controls.target.x,
              _lookDest.x,
              7,
              delta
            );
            controls.target.y = THREE.MathUtils.damp(
              controls.target.y,
              _lookDest.y,
              7,
              delta
            );
            controls.target.z = THREE.MathUtils.damp(
              controls.target.z,
              _lookDest.z,
              7,
              delta
            );

            if (
              camera.position.distanceTo(_camDest) < 0.04 &&
              controls.target.distanceTo(_lookDest) < 0.04
            ) {
              camera.position.copy(_camDest);
              controls.target.copy(_lookDest);
              stateRef.current.cameraAnimating = false;
            } else {
              needsFollowUpFrame = true;
            }
          }
        }

        const controlsMoving = controls.update();
        if (controlsMoving && controls.enableDamping) {
          needsFollowUpFrame = true;
        }

        renderer.render(scene, camera);

        const done = () => {
          renderBusy = false;
          if (!disposed && (renderDirty || needsFollowUpFrame)) {
            requestRender();
          }
        };

        if (isSoftwareGl) {
          afterDraw(done);
        } else {
          done();
        }
      });
    }
    stateRef.current.requestRender = requestRender;

    // Initial scene construction + render
    rebuildScene();
    requestRender();

    const handleControlStart = () => {
      stateRef.current.cameraAnimating = false;
    };
    const handleControlChange = () => {
      requestRender();
    };
    controls.addEventListener('start', handleControlStart);
    controls.addEventListener('change', handleControlChange);

    // Raycasting on dedicated proxy layer 1 (throttled pointermove + drag-safe click)
    const raycaster = new THREE.Raycaster();
    raycaster.layers.set(1);
    const pointerNdc = new THREE.Vector2();
    let lastHoverCheck = 0;
    let downX = 0;
    let downY = 0;

    const updateNdc = (clientX: number, clientY: number) => {
      const rect = renderer.domElement.getBoundingClientRect();
      pointerNdc.x = ((clientX - rect.left) / rect.width) * 2 - 1;
      pointerNdc.y = -((clientY - rect.top) / rect.height) * 2 + 1;
    };

    const handlePointerMove = (e: PointerEvent) => {
      const now = performance.now();
      if (now - lastHoverCheck < 45) return;
      lastHoverCheck = now;

      updateNdc(e.clientX, e.clientY);
      raycaster.setFromCamera(pointerNdc, camera);
      const hits = raycaster.intersectObjects(
        stateRef.current.clickables,
        false
      );
      if (hits.length > 0 && hits[0].object.userData.entity) {
        renderer.domElement.style.cursor = 'pointer';
        setHoveredEntity(hits[0].object.userData.entity as Selected3DEntity);
      } else {
        renderer.domElement.style.cursor = 'grab';
        setHoveredEntity(null);
      }
    };

    const handlePointerDown = (e: PointerEvent) => {
      downX = e.clientX;
      downY = e.clientY;
    };

    const handlePointerUp = (e: PointerEvent) => {
      const dist = Math.hypot(e.clientX - downX, e.clientY - downY);
      if (dist > 6) return; // User was orbiting/panning

      updateNdc(e.clientX, e.clientY);
      raycaster.setFromCamera(pointerNdc, camera);
      const hits = raycaster.intersectObjects(
        stateRef.current.clickables,
        false
      );
      if (hits.length > 0 && hits[0].object.userData.entity) {
        setSelectedEntity(hits[0].object.userData.entity as Selected3DEntity);
      } else {
        setSelectedEntity(null);
      }
    };

    renderer.domElement.style.cursor = 'grab';
    renderer.domElement.addEventListener('pointermove', handlePointerMove);
    renderer.domElement.addEventListener('pointerdown', handlePointerDown);
    renderer.domElement.addEventListener('pointerup', handlePointerUp);

    const handleContextLost = (e: Event) => {
      e.preventDefault();
      setWebglStatus('lost');
    };
    const handleContextRestored = () => {
      setWebglStatus('ready');
      rebuildScene();
      requestRender();
    };
    renderer.domElement.addEventListener('webglcontextlost', handleContextLost);
    renderer.domElement.addEventListener(
      'webglcontextrestored',
      handleContextRestored
    );

    const resizeObserver = new ResizeObserver((entries) => {
      const entry = entries[0];
      if (!entry) return;
      const w = Math.max(Math.floor(entry.contentRect.width), 280);
      const h = Math.max(Math.floor(entry.contentRect.height), 280);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
      requestRender();
    });
    resizeObserver.observe(mountEl);

    return () => {
      disposed = true;
      cancelAnimationFrame(frameId);
      clearTimeout(frameId);
      resizeObserver.disconnect();
      controls.removeEventListener('start', handleControlStart);
      controls.removeEventListener('change', handleControlChange);
      controls.dispose();
      renderer.domElement.removeEventListener('pointermove', handlePointerMove);
      renderer.domElement.removeEventListener('pointerdown', handlePointerDown);
      renderer.domElement.removeEventListener('pointerup', handlePointerUp);
      renderer.domElement.removeEventListener(
        'webglcontextlost',
        handleContextLost
      );
      renderer.domElement.removeEventListener(
        'webglcontextrestored',
        handleContextRestored
      );
      if (activeGroup) scene.remove(activeGroup);
      disposeTracked(tracker);
      envTarget.dispose();
      renderer.dispose();
      if (renderer.domElement.parentNode === mountEl) {
        mountEl.removeChild(renderer.domElement);
      }
    };
  }, []);

  // Rebuild 3D geometry/materials when data, viewMode, or finish changes
  useEffect(() => {
    setSelectedEntity(null);
    setHoveredEntity(null);
    stateRef.current.rebuildScene();
    stateRef.current.requestRender();
  }, [projects, focusedProject, viewMode, finish]);

  // Smoothly animate exploded separation slider
  useEffect(() => {
    stateRef.current.targetExplode = explodeRatio;
    stateRef.current.requestRender();
  }, [explodeRatio]);

  // Smoothly animate camera preset changes
  useEffect(() => {
    const vecs = getCameraPresetVectors(cameraPreset, viewMode);
    stateRef.current.camTargetPos.set(...vecs.pos);
    stateRef.current.camTargetLook.set(...vecs.target);
    stateRef.current.cameraAnimating = true;
    stateRef.current.requestRender();
  }, [cameraPreset, viewMode]);

  const activeInspection = selectedEntity ?? hoveredEntity;

  return (
    <div className="relative w-full h-[calc(100vh-8rem)] min-h-[560px] bg-[#F1F5F9] border border-slate-200 rounded-lg overflow-hidden select-none">
      {/* Isolated Empty Canvas Container */}
      <div ref={canvasMountRef} className="w-full h-full" />

      {/* Graceful Static Fallback if WebGL unavailable or lost */}
      {webglStatus !== 'ready' && (
        <div className="absolute inset-0 z-20 flex items-center justify-center bg-[#F1F5F9] p-6">
          <div className="bg-white border border-slate-200 rounded-lg p-6 max-w-md text-center space-y-2">
            <Box className="w-8 h-8 text-[#1E3A8A] mx-auto" />
            <h2 className="font-display text-base font-semibold text-slate-900">
              {webglStatus === 'lost'
                ? '3D Viewport Context Interrupted'
                : '3D WebGL Preview Unavailable'}
            </h2>
            <p className="text-xs text-slate-600">
              {webglStatus === 'lost'
                ? 'Restoring hardware rendering surface for the project architecture.'
                : 'Your browser or device does not expose WebGL2 acceleration. Switch back to Overview or Projects to manage records.'}
            </p>
          </div>
        </div>
      )}

      {/* Minimal Top-Left Context Strip (Zero Viewport Center Occlusion) */}
      <div className="absolute top-4 left-4 right-4 sm:right-auto z-10 pointer-events-none flex flex-col gap-2 sm:max-w-sm max-h-[calc(100%-8rem)] overflow-y-auto">
        <div className="pointer-events-auto bg-white/95 border border-slate-200 rounded-md px-3.5 py-2.5">
          <div className="flex items-center gap-2">
            <Layers className="w-4 h-4 text-[#1E3A8A] shrink-0" />
            <h1 className="font-display text-xs font-bold text-slate-900 whitespace-nowrap">
              {viewMode === 'portfolio'
                ? '3D Portfolio Lifecycle Stage'
                : focusedProject?.title ?? '3D Project Tower'}
            </h1>
          </div>
          <p className="text-[11px] text-slate-500 mt-0.5">
            Drag to orbit · Scroll to zoom · Click any tier or pillar to inspect
          </p>
        </div>

        {/* Selected / Hovered 3D Element Readout */}
        {activeInspection && (
          <div className="pointer-events-auto bg-white/95 border border-slate-200 rounded-md p-3.5 space-y-2">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <p className="text-[11px] font-medium text-slate-500 capitalize">
                  {activeInspection.kind === 'project'
                    ? 'Project Monument'
                    : activeInspection.kind === 'foundation'
                    ? 'Team & Proposal Gate'
                    : activeInspection.kind === 'milestone'
                    ? 'Milestone Tier'
                    : 'Viva & Evaluation'}
                </p>
                <p className="text-xs font-semibold text-slate-900 truncate">
                  {activeInspection.title}
                </p>
              </div>
              {selectedEntity && (
                <button
                  type="button"
                  onClick={() => setSelectedEntity(null)}
                  className="p-1 text-slate-400 hover:text-slate-800 rounded cursor-pointer"
                  aria-label="Clear selection"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>

            <p className="text-[11px] text-slate-600 line-clamp-2">
              {activeInspection.subtitle}
            </p>

            <div className="flex items-center justify-between gap-3 pt-1 border-t border-slate-100">
              <StatusLabel status={activeInspection.status} />

              {activeInspection.kind === 'project' && (
                <span className="font-mono text-[11px] tabular-nums text-slate-700">
                  {activeInspection.completionPercent}% complete
                </span>
              )}
              {activeInspection.kind === 'milestone' && (
                <span className="font-mono text-[11px] tabular-nums text-slate-600">
                  {activeInspection.docCount} file(s) · Due{' '}
                  {new Date(activeInspection.dueDate).toLocaleDateString()}
                </span>
              )}
              {activeInspection.kind === 'foundation' && (
                <span className="text-[11px] text-slate-600 truncate">
                  {activeInspection.teamName}
                </span>
              )}
              {activeInspection.kind === 'viva_eval' && (
                <span className="font-mono text-[11px] tabular-nums text-slate-700">
                  Score: {activeInspection.scoreText}
                </span>
              )}
            </div>

            {selectedEntity && (
              <div className="flex items-center gap-2 pt-1">
                {viewMode === 'portfolio' && (
                  <button
                    type="button"
                    onClick={() => {
                      setFocusedProjectId(selectedEntity.projectId);
                      setViewMode('tower');
                      setExplodeRatio(0.35);
                      setSelectedEntity(null);
                    }}
                    className="flex-1 py-1.5 px-2.5 text-[11px] font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded cursor-pointer whitespace-nowrap"
                  >
                    Inspect 3D Tower
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => onSelectProject(selectedEntity.projectId)}
                  className="flex-1 py-1.5 px-2.5 text-[11px] font-semibold text-white bg-[#1E3A8A] hover:bg-[#1D4ED8] rounded inline-flex items-center justify-center gap-1 cursor-pointer whitespace-nowrap"
                >
                  <span>Open Workspace</span>
                  <ArrowUpRight className="w-3 h-3" />
                </button>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Unified Collapsible Bottom Control Dock (Zero Mid-Screen Obstruction) */}
      <div className="pointer-events-none absolute inset-x-4 bottom-0 z-10 flex justify-center">
        <div
          className="pointer-events-auto flex w-full max-w-[920px] flex-col items-center pb-4 transition-transform duration-300 ease-out"
          style={{
            transform: dockCollapsed
              ? 'translateY(calc(100% - 28px))'
              : 'translateY(0)',
          }}
        >
          <button
            type="button"
            onClick={() => setDockCollapsed((v) => !v)}
            className="relative z-10 -mb-px h-7 px-3 bg-white/95 border border-b-0 border-slate-200 rounded-t-md text-[11px] font-medium text-slate-700 hover:text-slate-900 inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
            title="Toggle controls (H)"
          >
            {dockCollapsed ? (
              <>
                <ChevronUp className="w-3.5 h-3.5" />
                <span>Show Controls</span>
              </>
            ) : (
              <>
                <ChevronDown className="w-3.5 h-3.5" />
                <span>Hide Controls</span>
              </>
            )}
          </button>

          <div className="w-full bg-white/95 border border-slate-200 rounded-lg px-3.5 py-2.5 flex flex-wrap items-center justify-center sm:justify-between gap-x-4 gap-y-2.5 shadow-sm">
          {/* View Mode & Focused Project */}
          <div className="flex items-center gap-2">
            <div className="flex items-center gap-1 p-0.5 bg-slate-100 rounded-md">
              <button
                type="button"
                onClick={() => setViewMode('portfolio')}
                className={`px-2.5 py-1 text-xs font-medium rounded transition-colors cursor-pointer whitespace-nowrap ${
                  viewMode === 'portfolio'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Portfolio
              </button>
              <button
                type="button"
                disabled={projects.length === 0}
                onClick={() => setViewMode('tower')}
                className={`px-2.5 py-1 text-xs font-medium rounded transition-colors cursor-pointer whitespace-nowrap disabled:opacity-50 ${
                  viewMode === 'tower'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Project Tower
              </button>
            </div>

            {viewMode === 'tower' && projects.length > 0 && (
              <select
                value={focusedProject?.id ?? ''}
                onChange={(e) => setFocusedProjectId(Number(e.target.value))}
                aria-label="Select project for 3D tower"
                className="px-2.5 py-1 text-xs bg-white border border-slate-300 rounded-md max-w-[190px] truncate focus:outline-none focus:border-[#1E3A8A]"
              >
                {projects.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.title}
                  </option>
                ))}
              </select>
            )}
          </div>

          {/* Exploded View Slider */}
          <div className="flex items-center gap-2.5">
            <label
              htmlFor="explode-slider"
              className="text-[11px] font-medium text-slate-600 whitespace-nowrap"
            >
              Explode
            </label>
            <input
              id="explode-slider"
              type="range"
              min={0}
              max={1}
              step={0.01}
              value={explodeRatio}
              onChange={(e) => setExplodeRatio(Number(e.target.value))}
              className="w-24 accent-[#1E3A8A] cursor-pointer"
            />
            <span className="font-mono text-[11px] tabular-nums text-slate-700 w-9 text-right">
              {Math.round(explodeRatio * 100)}%
            </span>
          </div>

          {/* Material Finish Selector */}
          <div className="flex items-center gap-1 p-0.5 bg-slate-100 rounded-md">
            {(
              [
                { id: 'slate', label: 'Slate' },
                { id: 'cobalt', label: 'Cobalt' },
                { id: 'brass', label: 'Brass' },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setFinish(opt.id)}
                className={`px-2 py-1 text-[11px] font-medium rounded transition-colors cursor-pointer whitespace-nowrap ${
                  finish === opt.id
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          {/* Camera Presets */}
          <div className="flex items-center gap-1 p-0.5 bg-slate-100 rounded-md">
            {(
              [
                { id: 'hero', label: 'Hero' },
                { id: 'iso', label: 'Iso' },
                { id: 'top', label: 'Plan' },
                { id: 'low', label: 'Low' },
              ] as const
            ).map((cam) => (
              <button
                key={cam.id}
                type="button"
                onClick={() => setCameraPreset(cam.id)}
                className={`px-2 py-1 text-[11px] font-medium rounded transition-colors cursor-pointer whitespace-nowrap ${
                  cameraPreset === cam.id
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {cam.label}
              </button>
            ))}
          </div>
        </div>
        </div>
      </div>
    </div>
  );
}
