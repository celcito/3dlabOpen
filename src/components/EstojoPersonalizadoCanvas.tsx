import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import {
  RotateCw,
  Grid,
  Box,
  Compass,
  Type,
  Layers,
  Eye,
  Move,
  Lightbulb,
  Ruler,
} from 'lucide-react';
import { LidMode, PencilCaseProject } from '../types/pencilCase';
import {
  buildPencilCase3DModel,
  PencilCaseBuildResult,
} from '../lib/pencilCase/builder';
import { ensurePencilCaseFonts } from '../lib/pencilCase/contourBuilder';
import {
  computePencilCasePrintMetrics,
  PencilCasePrintMetrics,
} from '../lib/pencilCase/metrics';

export type CaseCameraView = 'iso' | 'top' | 'side' | 'bottom' | 'name';

interface PencilCaseViewer3DProps {
  project: PencilCaseProject;
  cameraView: CaseCameraView;
  setCameraView: (view: CaseCameraView) => void;
  onLidModeChange: (mode: LidMode) => void;
  onDragName: (offsetX: number, offsetY: number) => void;
  onDragIcon: (offsetX: number, offsetY: number) => void;
  onDragDivider: (dividerIndex: number, normalizedPos: number) => void;
  onDimensionsComputed?: (dims: { length: number; width: number }) => void;
}

type DragState =
  | {
      kind: 'name' | 'icon';
      mesh: THREE.Mesh;
      plane: THREE.Plane;
      grabOffsetX: number;
      grabOffsetY: number;
      latestX: number;
      latestY: number;
    }
  | {
      kind: 'divider';
      dividerIndex: number;
      meshes: THREE.Mesh[];
      plane: THREE.Plane;
      startWorldX: number;
      latestNorm: number;
    };

function disposeObjectTree(root: THREE.Object3D) {
  const geos = new Set<THREE.BufferGeometry>();
  const mats = new Set<THREE.Material>();
  root.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (mesh.isMesh) {
      if (mesh.geometry) geos.add(mesh.geometry);
      if (Array.isArray(mesh.material)) {
        mesh.material.forEach((m) => mats.add(m));
      } else if (mesh.material) {
        mats.add(mesh.material);
      }
    }
  });
  geos.forEach((g) => g.dispose());
  mats.forEach((m) => m.dispose());
}

export const EstojoPersonalizadoCanvas: React.FC<PencilCaseViewer3DProps> = ({
  project,
  cameraView,
  setCameraView,
  onLidModeChange,
  onDragName,
  onDragIcon,
  onDragDivider,
  onDimensionsComputed,
}) => {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const sceneRef = useRef<THREE.Scene | null>(null);
  const cameraRef = useRef<THREE.PerspectiveCamera | null>(null);
  const rendererRef = useRef<THREE.WebGLRenderer | null>(null);
  const buildRef = useRef<PencilCaseBuildResult | null>(null);
  const bedMeshRef = useRef<THREE.Mesh | null>(null);
  const ledPointLightRef = useRef<THREE.PointLight | null>(null);
  const dimGroupRef = useRef<THREE.Group | null>(null);
  const dimAnchorsRef = useRef<{
    w: THREE.Vector3;
    d: THREE.Vector3;
    h: THREE.Vector3;
  } | null>(null);
  const labelWRef = useRef<HTMLDivElement | null>(null);
  const labelDRef = useRef<HTMLDivElement | null>(null);
  const labelHRef = useRef<HTMLDivElement | null>(null);
  const showDimensionsRef = useRef<boolean>(true);
  const projectRef = useRef<PencilCaseProject>(project);
  const lidModeRef = useRef<LidMode>(project.lidMode);
  const autoRotateRef = useRef<boolean>(false);
  const wireframeRef = useRef<boolean>(false);

  // Keep latest callbacks in refs for stable pointer listeners
  const callbacksRef = useRef({ onDragName, onDragIcon, onDragDivider });
  useEffect(() => {
    callbacksRef.current = { onDragName, onDragIcon, onDragDivider };
  }, [onDragName, onDragIcon, onDragDivider]);

  useEffect(() => {
    projectRef.current = project;
    lidModeRef.current = project.lidMode;
  }, [project]);

  // Z-up spherical orbit state
  const sphericalRef = useRef({
    radius: 265,
    theta: -Math.PI * 0.34,
    phi: 0.96,
    target: new THREE.Vector3(0, 0, 22),
  });
  const targetSphericalRef = useRef<{
    radius: number;
    theta: number;
    phi: number;
    target: THREE.Vector3;
  } | null>(null);

  const isDraggingOrbitRef = useRef(false);
  const isPanningRef = useRef(false);
  const prevPointerRef = useRef({ x: 0, y: 0 });
  const activeDragRef = useRef<DragState | null>(null);

  const [autoRotate, setAutoRotate] = useState(false);
  const [wireframe, setWireframe] = useState(false);
  const [showDimensions, setShowDimensions] = useState(true);
  const [outerDims, setOuterDims] = useState({
    width: project.dimensions.length,
    depth: project.dimensions.width,
    height: project.dimensions.height + (project.lidMode === 'none' ? 0 : project.dimensions.lidHeight),
  });
  const [hoverLabel, setHoverLabel] = useState<string | null>(null);
  const [activeDragLabel, setActiveDragLabel] = useState<string | null>(null);
  const [liveDims, setLiveDims] = useState({
    length: project.dimensions.length,
    width: project.dimensions.width,
    height: project.dimensions.height,
    lidHeight: project.dimensions.lidHeight,
  });
  const [printMetrics, setPrintMetrics] = useState<PencilCasePrintMetrics | null>(null);

  useEffect(() => {
    autoRotateRef.current = autoRotate;
  }, [autoRotate]);

  useEffect(() => {
    showDimensionsRef.current = showDimensions;
    if (dimGroupRef.current) {
      dimGroupRef.current.visible = showDimensions;
    }
    if (!showDimensions) {
      if (labelWRef.current) labelWRef.current.style.opacity = '0';
      if (labelDRef.current) labelDRef.current.style.opacity = '0';
      if (labelHRef.current) labelHRef.current.style.opacity = '0';
    }
  }, [showDimensions]);

  useEffect(() => {
    wireframeRef.current = wireframe;
    if (buildRef.current) {
      buildRef.current.group.traverse((child) => {
        const mesh = child as THREE.Mesh;
        if (mesh.isMesh && mesh.material) {
          const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
          mats.forEach((m) => {
            if ('wireframe' in m) {
              (m as THREE.MeshStandardMaterial).wireframe = wireframe;
            }
          });
        }
      });
    }
  }, [wireframe]);

  // Apply camera preset transitions
  useEffect(() => {
    const dim = liveDims;
    const aspect = cameraRef.current?.aspect ?? 1;
    const vFov = THREE.MathUtils.degToRad(40);
    const hFov = 2 * Math.atan(Math.tan(vFov / 2) * aspect);
    const fitFov = Math.min(vFov, hFov);
    // Bounding-sphere fit so the whole case stays inside the viewport
    const fitRadius = (sx: number, sy: number, sz: number) =>
      ((0.5 * Math.sqrt(sx * sx + sy * sy + sz * sz)) / Math.sin(fitFov / 2)) * 1.12;

    let spanX = dim.length;
    let spanY = dim.width;
    let spanZ = dim.height + (project.lidMode === 'none' ? 0 : dim.lidHeight);
    if (project.lidMode === 'exploded') {
      spanZ += 28;
    } else if (project.lidMode === 'open') {
      if (project.lidType === 'slide') {
        spanX *= 1.6;
      } else if (project.lidType === 'hinge') {
        spanZ = dim.height + dim.width * 0.95;
      } else {
        spanY *= 1.65;
        spanZ += 12;
      }
    }
    const centerZ = spanZ * 0.5;
    const radius = fitRadius(spanX, spanY, spanZ);

    if (cameraView === 'iso') {
      targetSphericalRef.current = {
        radius,
        theta: -Math.PI * 0.34,
        phi: 0.96,
        target: new THREE.Vector3(0, 0, centerZ),
      };
    } else if (cameraView === 'top') {
      targetSphericalRef.current = {
        radius: fitRadius(spanX, spanY, spanZ * 0.4),
        theta: -Math.PI * 0.5,
        phi: 0.08,
        target: new THREE.Vector3(0, 0, centerZ),
      };
    } else if (cameraView === 'side') {
      targetSphericalRef.current = {
        radius,
        theta: -Math.PI * 0.5,
        phi: Math.PI * 0.48,
        target: new THREE.Vector3(0, 0, centerZ),
      };
    } else if (cameraView === 'bottom') {
      targetSphericalRef.current = {
        radius,
        theta: -Math.PI * 0.42,
        phi: Math.PI * 0.84,
        target: new THREE.Vector3(0, 0, centerZ),
      };
    } else if (cameraView === 'name') {
      const lidBaseZ = project.lidMode === 'exploded' ? dim.height + 28 : dim.height;
      targetSphericalRef.current = {
        radius: fitRadius(dim.length, dim.width, dim.lidHeight + 12) * 0.92,
        theta: -Math.PI * 0.48,
        phi: 0.34,
        target: new THREE.Vector3(0, 0, lidBaseZ + dim.lidHeight * 0.5),
      };
    }
  }, [
    cameraView,
    liveDims.length,
    liveDims.width,
    liveDims.height,
    liveDims.lidHeight,
    project.lidMode,
    project.lidType,
  ]);

  // Setup Three.js scene once
  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const scene = new THREE.Scene();
    scene.background = new THREE.Color('#f3f4ee');
    sceneRef.current = scene;

    const width = Math.max(1, container.clientWidth);
    const height = Math.max(1, container.clientHeight);
    const camera = new THREE.PerspectiveCamera(40, width / height, 1, 2500);
    camera.up.set(0, 0, 1);
    cameraRef.current = camera;

    const renderer = new THREE.WebGLRenderer({
      antialias: true,
      powerPreference: 'high-performance',
    });
    renderer.setSize(width, height);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.05;
    container.appendChild(renderer.domElement);
    rendererRef.current = renderer;

    // Procedural PBR room environment
    const pmrem = new THREE.PMREMGenerator(renderer);
    const roomEnv = new RoomEnvironment();
    const envTarget = pmrem.fromScene(roomEnv, 0.04);
    scene.environment = envTarget.texture;
    roomEnv.dispose();
    pmrem.dispose();

    // Lighting rig
    const hemiLight = new THREE.HemisphereLight('#ffffff', '#e5e7eb', 1.3);
    hemiLight.position.set(0, 0, 260);
    scene.add(hemiLight);

    const keyLight = new THREE.DirectionalLight('#fff7ed', 1.65);
    keyLight.position.set(160, -180, 240);
    keyLight.castShadow = true;
    keyLight.shadow.mapSize.width = 2048;
    keyLight.shadow.mapSize.height = 2048;
    keyLight.shadow.camera.near = 20;
    keyLight.shadow.camera.far = 700;
    const sc = 190;
    keyLight.shadow.camera.left = -sc;
    keyLight.shadow.camera.right = sc;
    keyLight.shadow.camera.top = sc;
    keyLight.shadow.camera.bottom = -sc;
    keyLight.shadow.bias = -0.0005;
    scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight('#38bdf8', 0.5);
    rimLight.position.set(-190, 170, 130);
    scene.add(rimLight);

    // 250x250mm build plate plane on Z = 0
    const bedGeo = new THREE.PlaneGeometry(250, 250);
    const bedMat = new THREE.MeshStandardMaterial({
      color: '#e5e7eb',
      roughness: 0.88,
      metalness: 0.1,
    });
    const bedMesh = new THREE.Mesh(bedGeo, bedMat);
    bedMesh.position.z = -0.15;
    bedMesh.receiveShadow = true;
    scene.add(bedMesh);
    bedMeshRef.current = bedMesh;

    const ledPointLight = new THREE.PointLight('#38bdf8', 0, 120, 1.8);
    ledPointLight.position.set(0, 0, -10);
    scene.add(ledPointLight);
    ledPointLightRef.current = ledPointLight;

    const grid = new THREE.GridHelper(250, 25, '#94a3b8', '#d1d5db');
    grid.rotation.x = Math.PI * 0.5;
    grid.position.z = -0.05;
    scene.add(grid);

    const borderPts = [
      new THREE.Vector3(-125, -125, 0.05),
      new THREE.Vector3(125, -125, 0.05),
      new THREE.Vector3(125, 125, 0.05),
      new THREE.Vector3(-125, 125, 0.05),
      new THREE.Vector3(-125, -125, 0.05),
    ];
    const borderGeo = new THREE.BufferGeometry().setFromPoints(borderPts);
    const borderMat = new THREE.LineBasicMaterial({
      color: '#10b981',
      transparent: true,
      opacity: 0.45,
    });
    const borderLine = new THREE.Line(borderGeo, borderMat);
    scene.add(borderLine);

    const raycaster = new THREE.Raycaster();
    const pointerNDC = new THREE.Vector2();
    const hitPoint = new THREE.Vector3();

    const updateNDC = (e: PointerEvent) => {
      const rect = renderer.domElement.getBoundingClientRect();
      pointerNDC.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      pointerNDC.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
    };

    const getDraggableTargets = (built: PencilCaseBuildResult): THREE.Object3D[] => {
      const targets: THREE.Object3D[] = [];
      if (built.hasLid) {
        targets.push(...built.nameMeshes.filter((m) => m.name === 'NameReliefLid'));
        targets.push(...built.iconMeshes);
      }
      targets.push(...built.dividerMeshes);
      return targets;
    };

    const dom = renderer.domElement;

    const onPointerDown = (e: PointerEvent) => {
      if (e.button === 0 && !e.shiftKey && buildRef.current) {
        updateNDC(e);
        raycaster.setFromCamera(pointerNDC, camera);
        const built = buildRef.current;
        const hits = raycaster.intersectObjects(getDraggableTargets(built), false);

        if (hits.length > 0) {
          const hitObj = hits[0].object as THREE.Mesh;
          const dragKind = hitObj.userData?.dragKind;

          if (dragKind === 'name' || dragKind === 'icon') {
            built.lidGroup.updateMatrixWorld(true);
            const normal = new THREE.Vector3(0, 0, 1)
              .applyQuaternion(built.lidGroup.getWorldQuaternion(new THREE.Quaternion()))
              .normalize();
            const originLocal = new THREE.Vector3(0, 0, built.lidTopLocalZ);
            const originWorld = originLocal.clone().applyMatrix4(built.lidGroup.matrixWorld);
            const plane = new THREE.Plane().setFromNormalAndCoplanarPoint(normal, originWorld);

            if (raycaster.ray.intersectPlane(plane, hitPoint)) {
              const localHit = built.lidGroup.worldToLocal(hitPoint.clone());
              activeDragRef.current = {
                kind: dragKind,
                mesh: hitObj,
                plane,
                grabOffsetX: hitObj.position.x - localHit.x,
                grabOffsetY: hitObj.position.y - localHit.y,
                latestX: hitObj.position.x,
                latestY: hitObj.position.y,
              };
              setActiveDragLabel(dragKind === 'name' ? 'Movendo Nome 3D' : 'Movendo Ícone SVG');
              targetSphericalRef.current = null;
              dom.setPointerCapture(e.pointerId);
              return;
            }
          } else if (dragKind === 'divider') {
            const dividerIndex = Number(hitObj.userData?.dividerIndex ?? 0);
            const plane = new THREE.Plane(new THREE.Vector3(0, 0, 1), -hits[0].point.z);
            const groupMeshes = built.dividerMeshes.filter(
              (m) => m.userData?.dividerIndex === dividerIndex
            );
            const spanX = Math.max(20, built.innerMaxX - built.innerMinX);
            const startNorm = Math.max(
              0.08,
              Math.min(0.92, (hitObj.position.x - built.innerMinX) / spanX)
            );
            activeDragRef.current = {
              kind: 'divider',
              dividerIndex,
              meshes: groupMeshes,
              plane,
              startWorldX: hitObj.position.x,
              latestNorm: startNorm,
            };
            setActiveDragLabel(`Ajustando Divisória ${dividerIndex + 1}`);
            targetSphericalRef.current = null;
            dom.setPointerCapture(e.pointerId);
            return;
          }
        }
      }

      isDraggingOrbitRef.current = true;
      isPanningRef.current = e.button === 2 || e.shiftKey;
      prevPointerRef.current = { x: e.clientX, y: e.clientY };
      targetSphericalRef.current = null;
      dom.setPointerCapture(e.pointerId);
    };

    const onPointerMove = (e: PointerEvent) => {
      const built = buildRef.current;

      // Active 3D drag
      if (activeDragRef.current && built) {
        updateNDC(e);
        raycaster.setFromCamera(pointerNDC, camera);
        const drag = activeDragRef.current;

        if (raycaster.ray.intersectPlane(drag.plane, hitPoint)) {
          if (drag.kind === 'name' || drag.kind === 'icon') {
            const localHit = built.lidGroup.worldToLocal(hitPoint.clone());
            const maxX = Math.max(20, built.actualLength * 0.42);
            const maxY = Math.max(12, built.actualWidth * 0.36);
            let nx = Math.max(-maxX, Math.min(maxX, localHit.x + drag.grabOffsetX));
            let ny = Math.max(-maxY, Math.min(maxY, localHit.y + drag.grabOffsetY));

            // Gentle center snap
            if (Math.abs(nx) < 2.2) nx = 0;
            if (Math.abs(ny) < 2.2) ny = 0;

            drag.mesh.position.x = nx;
            drag.mesh.position.y = ny;
            drag.latestX = nx;
            drag.latestY = ny;
          } else if (drag.kind === 'divider') {
            const spanX = Math.max(20, built.innerMaxX - built.innerMinX);
            const rawNorm = (hitPoint.x - built.innerMinX) / spanX;
            const currentList = projectRef.current.dimensions.dividerPositions;
            const minGapNorm = 16 / spanX;
            const prevBound =
              drag.dividerIndex > 0 ? (currentList[drag.dividerIndex - 1] ?? 0) + minGapNorm : 0.1;
            const nextBound =
              drag.dividerIndex < currentList.length - 1
                ? (currentList[drag.dividerIndex + 1] ?? 1) - minGapNorm
                : 0.9;
            const clampedNorm = Math.max(prevBound, Math.min(nextBound, rawNorm));
            const newX = built.innerMinX + spanX * clampedNorm;
            drag.meshes.forEach((m) => {
              m.position.x = newX;
            });
            drag.latestNorm = Number(clampedNorm.toFixed(3));
          }
        }
        return;
      }

      if (isDraggingOrbitRef.current) {
        const dx = e.clientX - prevPointerRef.current.x;
        const dy = e.clientY - prevPointerRef.current.y;
        prevPointerRef.current = { x: e.clientX, y: e.clientY };
        const s = sphericalRef.current;

        if (isPanningRef.current) {
          const panScale = s.radius * 0.0014;
          const right = new THREE.Vector3(-Math.sin(s.theta), Math.cos(s.theta), 0);
          const up = new THREE.Vector3(0, 0, 1);
          s.target.addScaledVector(right, -dx * panScale);
          s.target.addScaledVector(up, dy * panScale);
        } else {
          s.theta -= dx * 0.008;
          s.phi = Math.max(0.06, Math.min(Math.PI * 0.94, s.phi - dy * 0.008));
        }
        return;
      }

      // Hover cursor detection for draggable items
      if (built) {
        updateNDC(e);
        raycaster.setFromCamera(pointerNDC, camera);
        const hits = raycaster.intersectObjects(getDraggableTargets(built), false);
        if (hits.length > 0) {
          const kind = hits[0].object.userData?.dragKind;
          dom.style.cursor = 'move';
          setHoverLabel(
            kind === 'name'
              ? 'Arrastar Nome'
              : kind === 'icon'
                ? 'Arrastar Ícone'
                : 'Arrastar Divisória'
          );
        } else {
          dom.style.cursor = 'grab';
          setHoverLabel(null);
        }
      }
    };

    const onPointerUp = (e: PointerEvent) => {
      if (activeDragRef.current) {
        const drag = activeDragRef.current;
        if (drag.kind === 'name') {
          callbacksRef.current.onDragName(
            Math.round(drag.latestX),
            Math.round(drag.latestY)
          );
        } else if (drag.kind === 'icon') {
          callbacksRef.current.onDragIcon(
            Math.round(drag.latestX),
            Math.round(drag.latestY)
          );
        } else if (drag.kind === 'divider') {
          callbacksRef.current.onDragDivider(drag.dividerIndex, drag.latestNorm);
        }
        activeDragRef.current = null;
        setActiveDragLabel(null);
      }

      isDraggingOrbitRef.current = false;
      isPanningRef.current = false;
      try {
        dom.releasePointerCapture(e.pointerId);
      } catch {
        // ignore
      }
    };

    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      targetSphericalRef.current = null;
      const s = sphericalRef.current;
      s.radius = Math.max(70, Math.min(720, s.radius * (1 + e.deltaY * 0.0011)));
    };

    const onContextMenu = (e: MouseEvent) => e.preventDefault();

    dom.addEventListener('pointerdown', onPointerDown);
    dom.addEventListener('pointermove', onPointerMove);
    dom.addEventListener('pointerup', onPointerUp);
    dom.addEventListener('pointercancel', onPointerUp);
    dom.addEventListener('wheel', onWheel, { passive: false });
    dom.addEventListener('contextmenu', onContextMenu);

    const resizeObserver = new ResizeObserver((entries) => {
      for (const entry of entries) {
        const nw = Math.max(1, entry.contentRect.width);
        const nh = Math.max(1, entry.contentRect.height);
        camera.aspect = nw / nh;
        camera.updateProjectionMatrix();
        renderer.setSize(nw, nh);
      }
    });
    resizeObserver.observe(container);

    let rafId = 0;
    let lastTime = performance.now();

    const animate = (now: number) => {
      rafId = requestAnimationFrame(animate);
      const dt = Math.min(0.05, (now - lastTime) * 0.001);
      lastTime = now;

      const s = sphericalRef.current;
      if (targetSphericalRef.current) {
        const t = targetSphericalRef.current;
        s.radius = THREE.MathUtils.damp(s.radius, t.radius, 7, dt);
        s.theta = THREE.MathUtils.damp(s.theta, t.theta, 7, dt);
        s.phi = THREE.MathUtils.damp(s.phi, t.phi, 7, dt);
        s.target.x = THREE.MathUtils.damp(s.target.x, t.target.x, 7, dt);
        s.target.y = THREE.MathUtils.damp(s.target.y, t.target.y, 7, dt);
        s.target.z = THREE.MathUtils.damp(s.target.z, t.target.z, 7, dt);
      } else if (
        autoRotateRef.current &&
        !isDraggingOrbitRef.current &&
        !activeDragRef.current
      ) {
        s.theta += dt * 0.42;
      }

      const sinPhi = Math.sin(s.phi);
      camera.position.set(
        s.target.x + s.radius * sinPhi * Math.cos(s.theta),
        s.target.y + s.radius * sinPhi * Math.sin(s.theta),
        s.target.z + s.radius * Math.cos(s.phi)
      );
      camera.lookAt(s.target);
      if (bedMeshRef.current) {
        bedMeshRef.current.visible = camera.position.z >= -0.5;
      }

      // Smoothly animate lid pivot according to lidType & lidMode
      const built = buildRef.current;
      if (built && built.hasLid) {
        const mode = lidModeRef.current;
        const type = built.lidType;
        let goalX = 0;
        let goalY = 0;
        let goalZ = built.lidClosedZ;
        let goalRotX = 0;

        if (type === 'hinge') {
          goalY = built.hingeAxisY;
          goalZ = mode === 'exploded' ? built.lidExplodedZ : built.hingeAxisZ;
          goalRotX = mode === 'open' ? -Math.PI * 0.58 : 0;
        } else if (type === 'slide') {
          goalX = mode === 'open' ? built.actualLength * 0.58 : 0;
          goalY = 0;
          goalZ = mode === 'exploded' ? built.lidExplodedZ : built.lidClosedZ;
          goalRotX = 0;
        } else {
          // snap
          if (mode === 'exploded') {
            goalZ = built.lidExplodedZ;
          } else if (mode === 'open') {
            goalZ = built.lidClosedZ + 8;
            goalY = built.actualWidth * 0.62;
            goalRotX = -Math.PI * 0.36;
          }
        }

        built.lidPivotGroup.position.x = THREE.MathUtils.damp(
          built.lidPivotGroup.position.x,
          goalX,
          8,
          dt
        );
        built.lidPivotGroup.position.y = THREE.MathUtils.damp(
          built.lidPivotGroup.position.y,
          goalY,
          8,
          dt
        );
        built.lidPivotGroup.position.z = THREE.MathUtils.damp(
          built.lidPivotGroup.position.z,
          goalZ,
          8,
          dt
        );
        built.lidPivotGroup.rotation.x = THREE.MathUtils.damp(
          built.lidPivotGroup.rotation.x,
          goalRotX,
          8,
          dt
        );
      }

      renderer.render(scene, camera);

      // Project 3D CAD dimension label positions directly onto DOM (zero React re-renders per frame)
      if (showDimensionsRef.current && dimAnchorsRef.current) {
        const anchors = dimAnchorsRef.current;
        const viewW = renderer.domElement.clientWidth;
        const viewH = renderer.domElement.clientHeight;
        const projectOne = (pos: THREE.Vector3, el: HTMLDivElement | null) => {
          if (!el) return;
          const p = pos.clone().project(camera);
          if (p.z < -1 || p.z > 1) {
            el.style.opacity = '0';
            return;
          }
          // Keep labels inside the viewport instead of clipping at the edges
          const halfW = el.offsetWidth * 0.5;
          const halfH = el.offsetHeight * 0.5;
          const clamp = (v: number, min: number, max: number) => Math.max(min, Math.min(max, v));
          const sx = clamp((p.x * 0.5 + 0.5) * viewW, halfW + 8, Math.max(halfW + 8, viewW - halfW - 8));
          const sy = clamp((-p.y * 0.5 + 0.5) * viewH, halfH + 8, Math.max(halfH + 8, viewH - halfH - 8));
          el.style.transform = `translate(-50%, -50%) translate(${sx.toFixed(1)}px, ${sy.toFixed(1)}px)`;
          el.style.opacity = '1';
        };
        projectOne(anchors.w, labelWRef.current);
        projectOne(anchors.d, labelDRef.current);
        projectOne(anchors.h, labelHRef.current);
      }
    };

    rafId = requestAnimationFrame(animate);

    return () => {
      cancelAnimationFrame(rafId);
      resizeObserver.disconnect();
      dom.removeEventListener('pointerdown', onPointerDown);
      dom.removeEventListener('pointermove', onPointerMove);
      dom.removeEventListener('pointerup', onPointerUp);
      dom.removeEventListener('pointercancel', onPointerUp);
      dom.removeEventListener('wheel', onWheel);
      dom.removeEventListener('contextmenu', onContextMenu);

      if (buildRef.current) {
        scene.remove(buildRef.current.group);
        disposeObjectTree(buildRef.current.group);
        buildRef.current = null;
      }
      if (dimGroupRef.current) {
        scene.remove(dimGroupRef.current);
        dimGroupRef.current.traverse((obj) => {
          const line = obj as THREE.LineSegments;
          if (line.geometry) line.geometry.dispose();
          if (line.material) {
            const mats = Array.isArray(line.material) ? line.material : [line.material];
            mats.forEach((m) => m.dispose());
          }
        });
        dimGroupRef.current = null;
      }

      bedGeo.dispose();
      bedMat.dispose();
      borderGeo.dispose();
      borderMat.dispose();
      envTarget.dispose();
      renderer.dispose();
      if (container.contains(dom)) {
        container.removeChild(dom);
      }
    };
  }, []);

  // Rebuild pencil case geometry whenever project changes
  useEffect(() => {
    const scene = sceneRef.current;
    if (!scene) return;

    let cancelled = false;
    const timer = window.setTimeout(async () => {
      await ensurePencilCaseFonts(project.name);
      if (cancelled) return;
      const prev = buildRef.current;
      const next = buildPencilCase3DModel(project);

      if (wireframeRef.current) {
        next.group.traverse((child) => {
          const mesh = child as THREE.Mesh;
          if (mesh.isMesh && mesh.material) {
            const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
            mats.forEach((m) => {
              if ('wireframe' in m) {
                (m as THREE.MeshStandardMaterial).wireframe = true;
              }
            });
          }
        });
      }

      if (prev && prev.hasLid && next.hasLid && prev.lidType === next.lidType) {
        next.lidPivotGroup.position.copy(prev.lidPivotGroup.position);
        next.lidPivotGroup.rotation.copy(prev.lidPivotGroup.rotation);
      }

      if (prev) {
        scene.remove(prev.group);
        disposeObjectTree(prev.group);
      }

      scene.add(next.group);
      buildRef.current = next;
      next.group.updateMatrixWorld(true);

      // Compute exact outer bounding box (excluding helpers) for viewport dimension lines & labels
      const baseBox = new THREE.Box3();
      next.baseMeshes.forEach((m) => {
        if (m.visible && !m.userData?.isHelper) {
          baseBox.expandByObject(m);
        }
      });
      const minX = baseBox.isEmpty() ? next.bounds.minX : baseBox.min.x;
      const maxX = baseBox.isEmpty() ? next.bounds.maxX : baseBox.max.x;
      const minY = baseBox.isEmpty() ? next.bounds.minY : baseBox.min.y;
      const maxY = baseBox.isEmpty() ? next.bounds.maxY : baseBox.max.y;
      const closedTotalZ = next.hasLid
        ? Math.max(next.baseHeight, next.lidClosedZ + next.lidTopLocalZ)
        : next.baseHeight;

      const measuredW = Math.max(1, Math.round(maxX - minX));
      const measuredD = Math.max(1, Math.round(maxY - minY));
      const measuredH = Math.max(1, Math.round(closedTotalZ));
      setOuterDims({ width: measuredW, depth: measuredD, height: measuredH });

      // Rebuild crisp CAD dimension guide lines
      if (dimGroupRef.current) {
        scene.remove(dimGroupRef.current);
        dimGroupRef.current.traverse((obj) => {
          const line = obj as THREE.LineSegments;
          if (line.geometry) line.geometry.dispose();
          if (line.material) {
            const mats = Array.isArray(line.material) ? line.material : [line.material];
            mats.forEach((m) => m.dispose());
          }
        });
      }

      const dimGroup = new THREE.Group();
      dimGroup.userData.isHelper = true;
      dimGroup.visible = showDimensionsRef.current;

      const makeDimLine = (pts: THREE.Vector3[], color: string) => {
        const geo = new THREE.BufferGeometry().setFromPoints(pts);
        const mat = new THREE.LineBasicMaterial({
          color,
          transparent: true,
          opacity: 0.9,
        });
        const seg = new THREE.LineSegments(geo, mat);
        seg.userData.isHelper = true;
        return seg;
      };

      const pad = 12;
      const tick = 3;
      const lineZ = 0.4;
      const xLineY = minY - pad;
      const yLineX = maxX + pad;
      const zLineX = minX - pad;
      const zLineY = minY - 2;

      // Largura (X) - emerald
      dimGroup.add(
        makeDimLine(
          [
            new THREE.Vector3(minX, xLineY, lineZ),
            new THREE.Vector3(maxX, xLineY, lineZ),
            new THREE.Vector3(minX, minY - 2, lineZ),
            new THREE.Vector3(minX, xLineY - tick, lineZ),
            new THREE.Vector3(maxX, minY - 2, lineZ),
            new THREE.Vector3(maxX, xLineY - tick, lineZ),
          ],
          '#34d399'
        )
      );

      // Profundidade (Y) - amber
      dimGroup.add(
        makeDimLine(
          [
            new THREE.Vector3(yLineX, minY, lineZ),
            new THREE.Vector3(yLineX, maxY, lineZ),
            new THREE.Vector3(maxX + 2, minY, lineZ),
            new THREE.Vector3(yLineX + tick, minY, lineZ),
            new THREE.Vector3(maxX + 2, maxY, lineZ),
            new THREE.Vector3(yLineX + tick, maxY, lineZ),
          ],
          '#fbbf24'
        )
      );

      // Altura (Z) - pink
      dimGroup.add(
        makeDimLine(
          [
            new THREE.Vector3(zLineX, zLineY, 0.1),
            new THREE.Vector3(zLineX, zLineY, closedTotalZ),
            new THREE.Vector3(minX - 2, zLineY, 0.1),
            new THREE.Vector3(zLineX - tick, zLineY, 0.1),
            new THREE.Vector3(minX - 2, zLineY, closedTotalZ),
            new THREE.Vector3(zLineX - tick, zLineY, closedTotalZ),
          ],
          '#f472b6'
        )
      );

      scene.add(dimGroup);
      dimGroupRef.current = dimGroup;
      dimAnchorsRef.current = {
        w: new THREE.Vector3((minX + maxX) * 0.5, xLineY - 2, lineZ),
        d: new THREE.Vector3(yLineX + 2, (minY + maxY) * 0.5, lineZ),
        h: new THREE.Vector3(zLineX - 2, zLineY, closedTotalZ * 0.5),
      };

      const dims = {
        length: Math.round(next.actualLength),
        width: Math.round(next.actualWidth),
        height: Math.round(next.baseHeight),
        lidHeight: Math.round(next.lidHeight),
      };
      setLiveDims(dims);
      const allMeshes = [
        ...next.baseMeshes,
        ...next.dividerMeshes,
        ...(next.hasLid ? next.lidMeshes : []),
        ...next.nameMeshes,
        ...next.iconMeshes,
      ];
      setPrintMetrics(computePencilCasePrintMetrics(allMeshes));
      if (ledPointLightRef.current) {
        const led = project.ledBay;
        if (next.hasLedBay && led?.showPreview && next.ledPreviewCenter) {
          ledPointLightRef.current.color.set(led.previewColor || '#38bdf8');
          ledPointLightRef.current.intensity = 220;
          ledPointLightRef.current.position.set(
            next.ledPreviewCenter.x,
            next.ledPreviewCenter.y,
            -12
          );
        } else {
          ledPointLightRef.current.intensity = 0;
        }
      }
      onDimensionsComputed?.({ length: dims.length, width: dims.width });
    }, 35);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [project]);

  const shapeLabelMap: Record<PencilCaseProject['shapeMode'], string> = {
    rounded_rect: 'Retangular',
    pill: 'Cápsula',
    name_contour: 'Formato do Nome',
    svg_preset: 'SVG Modelo',
    svg_custom: 'SVG Próprio',
  };

  const lidTypeLabelMap: Record<PencilCaseProject['lidType'], string> = {
    snap: 'Encaixe',
    slide: 'Deslizante',
    hinge: 'Dobradiça',
  };

  return (
    <div className="relative w-full h-full bg-[var(--workbench-viewport)] select-none overflow-hidden">
      <div ref={mountRef} className="w-full h-full cursor-grab active:cursor-grabbing" />

      {/* Projected 3D CAD Dimension Labels */}
      <div
        ref={labelWRef}
        style={{ opacity: 0 }}
        className="absolute top-0 left-0 pointer-events-none px-2 py-0.5 rounded-md bg-[var(--workbench-panel)]/95 border border-emerald-500/60 text-[10px] font-mono font-bold text-emerald-700 shadow-lg whitespace-nowrap will-change-transform"
      >
        Largura: {outerDims.width} mm
      </div>
      <div
        ref={labelDRef}
        style={{ opacity: 0 }}
        className="absolute top-0 left-0 pointer-events-none px-2 py-0.5 rounded-md bg-[var(--workbench-panel)]/95 border border-amber-500/60 text-[10px] font-mono font-bold text-amber-700 shadow-lg whitespace-nowrap will-change-transform"
      >
        Profundidade: {outerDims.depth} mm
      </div>
      <div
        ref={labelHRef}
        style={{ opacity: 0 }}
        className="absolute top-0 left-0 pointer-events-none px-2 py-0.5 rounded-md bg-[var(--workbench-panel)]/95 border border-[#632CE5]/50 text-[10px] font-mono font-bold text-[#632CE5] shadow-lg whitespace-nowrap will-change-transform"
      >
        Altura: {outerDims.height} mm
      </div>

      {/* Top-left: Technical live badge */}
      <div className="absolute top-3 left-3 flex flex-col items-start gap-1.5 pointer-events-none">
        <div className="bg-[var(--workbench-panel)]/95 border border-[var(--outline-variant)] rounded-xl px-3 py-1.5 text-[11px] font-semibold text-[var(--workbench-text)] flex items-center gap-2 shadow-lg">
          <span className="w-2 h-2 rounded-full bg-[#632CE5]" />
          <span>{shapeLabelMap[project.shapeMode]}</span>
          <span className="text-[var(--workbench-muted)]">•</span>
          <span className="text-amber-700">{lidTypeLabelMap[project.lidType]}</span>
          {project.ledBay?.enabled && (
            <>
              <span className="text-[var(--workbench-muted)]">•</span>
              <span className="text-sky-700">LED</span>
            </>
          )}
          {project.keychain?.enabled && (
            <>
              <span className="text-[var(--workbench-muted)]">•</span>
              <span className="text-teal-700">Chaveiro</span>
            </>
          )}
          <span className="text-[var(--workbench-muted)]">•</span>
          <span className="font-mono text-[#632CE5]">
            {liveDims.length}×{liveDims.width}×
            {liveDims.height + (project.lidMode === 'none' ? 0 : liveDims.lidHeight)} mm
          </span>
        </div>

        <div className="hidden sm:flex bg-[var(--workbench-panel)]/95 border border-[var(--outline-variant)] rounded-xl px-2.5 py-1.5 text-[10px] font-semibold text-[var(--on-surface-variant)] items-center gap-1.5 shadow-lg">
          <Layers className="w-3 h-3 text-[#632CE5]" />
          <span>{project.dimensions.compartments} comp.</span>
          <span className="text-[var(--workbench-muted)]">|</span>
          <span>Parede {project.dimensions.wallThickness.toFixed(1)}mm</span>
          {printMetrics && (
            <>
              <span className="text-[var(--workbench-muted)]">|</span>
              <span className="font-mono text-cyan-700">
                ~{printMetrics.estimatedGramsPLA}g PLA
              </span>
              <span className="text-[var(--workbench-muted)]">|</span>
              <span className="font-mono text-[var(--workbench-text)]">
                ~{printMetrics.formattedTime}
              </span>
            </>
          )}
        </div>

        {(activeDragLabel || hoverLabel) && (
          <div className="bg-[#632CE5] text-white rounded-xl px-2.5 py-1 text-[10px] font-black flex items-center gap-1 shadow-lg">
            <Move className="w-3 h-3" />
            <span>{activeDragLabel || hoverLabel}</span>
          </div>
        )}
      </div>

      {/* Top-right: Quick lid state buttons */}
      <div className="absolute top-3 right-3 flex items-center bg-[var(--workbench-panel)]/95 border border-[var(--outline-variant)] rounded-xl p-1 gap-1 shadow-lg">
        {(
          [
            { id: 'closed', label: 'Fechada' },
            { id: 'open', label: 'Aberta' },
            { id: 'exploded', label: 'Explodida' },
            { id: 'none', label: 'Sem Tampa' },
          ] as { id: LidMode; label: string }[]
        ).map((item) => (
          <button
            key={item.id}
            onClick={() => onLidModeChange(item.id)}
            className={`px-2 py-1 rounded-lg text-[10px] font-bold transition-colors cursor-pointer ${
              project.lidMode === item.id
                ? 'bg-[#632CE5] text-white'
                : 'text-[var(--workbench-muted)] hover:text-[var(--workbench-text)]'
            }`}
          >
            {item.label}
          </button>
        ))}
      </div>

      {/* Bottom-center: Camera presets */}
      <div className="absolute bottom-3 left-1/2 -translate-x-1/2 flex items-center gap-1.5 bg-[var(--workbench-panel)]/95 border border-[var(--outline-variant)] rounded-xl p-1.5 shadow-xl">
        <button
          onClick={() => setCameraView('iso')}
          className={`px-2.5 py-1.5 rounded-lg text-[11px] font-bold flex items-center gap-1 transition-colors cursor-pointer ${
            cameraView === 'iso'
              ? 'bg-[#632CE5] text-white'
              : 'text-[var(--on-surface-variant)] hover:bg-[var(--surface-container-high)]'
          }`}
          title="Vista Perspectiva"
        >
          <Compass className="w-3.5 h-3.5" />
          <span className="hidden sm:inline">Perspectiva</span>
        </button>

        <button
          onClick={() => setCameraView('top')}
          className={`px-2.5 py-1.5 rounded-lg text-[11px] font-bold flex items-center gap-1 transition-colors cursor-pointer ${
            cameraView === 'top'
              ? 'bg-[#632CE5] text-white'
              : 'text-[var(--on-surface-variant)] hover:bg-[var(--surface-container-high)]'
          }`}
          title="Vista Superior (Eixo Z)"
        >
          <Grid className="w-3.5 h-3.5" />
          <span className="hidden sm:inline">Topo (Z)</span>
        </button>

        <button
          onClick={() => setCameraView('side')}
          className={`px-2.5 py-1.5 rounded-lg text-[11px] font-bold flex items-center gap-1 transition-colors cursor-pointer ${
            cameraView === 'side'
              ? 'bg-[#632CE5] text-white'
              : 'text-[var(--on-surface-variant)] hover:bg-[var(--surface-container-high)]'
          }`}
          title="Vista Lateral"
        >
          <Box className="w-3.5 h-3.5" />
          <span className="hidden sm:inline">Lateral</span>
        </button>

        <button
          onClick={() => setCameraView('bottom')}
          className={`px-2.5 py-1.5 rounded-lg text-[11px] font-bold flex items-center gap-1 transition-colors cursor-pointer ${
            cameraView === 'bottom'
              ? 'bg-[#632CE5] text-white'
              : 'text-[var(--on-surface-variant)] hover:bg-[var(--surface-container-high)]'
          }`}
          title="Vista Inferior (Compartimento LED)"
        >
          <Lightbulb className="w-3.5 h-3.5" />
          <span className="hidden sm:inline">Baixo</span>
        </button>

        <button
          onClick={() => setCameraView('name')}
          className={`px-2.5 py-1.5 rounded-lg text-[11px] font-bold flex items-center gap-1 transition-colors cursor-pointer ${
            cameraView === 'name'
              ? 'bg-[#632CE5] text-white'
              : 'text-[var(--on-surface-variant)] hover:bg-[var(--surface-container-high)]'
          }`}
          title="Foco na Tampa (Arrastar Nome e Ícone)"
        >
          <Type className="w-3.5 h-3.5" />
          <span className="hidden sm:inline">Tampa</span>
        </button>

        <div className="w-px h-5 bg-[var(--surface-container-highest)] mx-0.5" />

        <button
          onClick={() => setShowDimensions((v) => !v)}
          className={`p-1.5 rounded-lg transition-colors cursor-pointer ${
            showDimensions
              ? 'bg-[#632CE5] text-white'
              : 'text-[var(--workbench-muted)] hover:text-[var(--workbench-text)] hover:bg-[var(--surface-container-high)]'
          }`}
          title="Mostrar/Ocultar Medidas (Cotas)"
        >
          <Ruler className="w-3.5 h-3.5" />
        </button>

        <button
          onClick={() => setWireframe((v) => !v)}
          className={`p-1.5 rounded-lg transition-colors cursor-pointer ${
            wireframe
              ? 'bg-[#632CE5] text-white'
              : 'text-[var(--workbench-muted)] hover:text-[var(--workbench-text)] hover:bg-[var(--surface-container-high)]'
          }`}
          title="Alternar Malha Wireframe"
        >
          <Eye className="w-3.5 h-3.5" />
        </button>

        <button
          onClick={() => setAutoRotate((v) => !v)}
          className={`p-1.5 rounded-lg transition-colors cursor-pointer ${
            autoRotate
              ? 'bg-[#632CE5] text-white'
              : 'text-[var(--workbench-muted)] hover:text-[var(--workbench-text)] hover:bg-[var(--surface-container-high)]'
          }`}
          title="Girar Automaticamente"
        >
          <RotateCw className="w-3.5 h-3.5" />
        </button>
      </div>

      {/* Bottom-left: Interactive hint */}
      <div className="hidden md:flex absolute bottom-3 left-3 text-[10px] text-[var(--workbench-muted)] font-medium items-center gap-1.5 pointer-events-none">
        <Move className="w-3 h-3 text-[#632CE5]/70" />
        <span>Arraste Nome, Ícone ou Divisória direto no 3D • Scroll zoom</span>
      </div>
    </div>
  );
};
