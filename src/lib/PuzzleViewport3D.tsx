import React, { useEffect, useRef, useState, useCallback } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { FontLoader } from 'three/examples/jsm/loaders/FontLoader.js';
import type { Font } from 'three/examples/jsm/loaders/FontLoader.js';
import confetti from 'canvas-confetti';
import {
  RotateCcw,
  Grid,
  Box,
  Maximize2,
  Clock,
  Weight,
  Shuffle,
  CheckCircle2,
  Gamepad2,
  Eye,
  Compass,
  RotateCw,
  Layers,
  Ruler,
} from 'lucide-react';
import { SlidingPuzzleConfig, GeneratedPuzzleData, PuzzleViewMode } from '../types/puzzle';
import { formatMeasurement } from '../utils/units';
import { buildDimensionsOverlay } from '../components/dimensionsOverlay';
import { ViewportDimensions } from '../components/ViewportDimensions';
import {
  createShuffledBoard,
  createSolvedBoard,
  isBoardSolved,
} from '../utils/puzzleColorUtils';

interface PuzzleViewport3DProps {
  config: SlidingPuzzleConfig;
  modelData: GeneratedPuzzleData | null;
  isLoading: boolean;
  isExporting?: boolean;
  onUpdateConfig: (partial: Partial<SlidingPuzzleConfig>) => void;
}

const _camTargetGoal = new THREE.Vector3();
const _camPosGoal = new THREE.Vector3();
const _raycaster = new THREE.Raycaster();
const _pointerNdc = new THREE.Vector2();

export const PuzzleViewport3D: React.FC<PuzzleViewport3DProps> = ({
  config,
  modelData,
  isLoading,
  isExporting = false,
  onUpdateConfig,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const sceneRef = useRef<THREE.Scene | null>(null);
  const cameraRef = useRef<THREE.PerspectiveCamera | null>(null);
  const rendererRef = useRef<THREE.WebGLRenderer | null>(null);
  const controlsRef = useRef<OrbitControls | null>(null);
  const animFrameRef = useRef<number | null>(null);
  const gridHelperRef = useRef<THREE.GridHelper | null>(null);
  const isSoftwareGlRef = useRef<boolean>(false);
  // Durante o export o render fica pausado: sem isso o loop de desenho
  // sufoca a thread principal e o .3MF leva minutos para sair
  const isExportingRef = useRef<boolean>(false);

  const frameMeshRef = useRef<THREE.Mesh | null>(null);
  const tilesGroupRef = useRef<THREE.Group | null>(null);
  const tileGroupsMapRef = useRef<Map<number, THREE.Group>>(new Map());
  const tileTargetPosRef = useRef<Map<number, { x: number; y: number }>>(new Map());
  const camTransitionActiveRef = useRef(false);

  const [wireframe, setWireframe] = useState(false);
  const [xrayRails, setXrayRails] = useState(false);
  const [autoRotate, setAutoRotate] = useState(false);
  const [showGrid, setShowGrid] = useState(true);
  const [showDimensions, setShowDimensions] = useState(true);
  const [dimFont, setDimFont] = useState<Font | null>(null);
  const dimensionsGroupRef = useRef<THREE.Group | null>(null);

  // Interactive Play mode state
  const [board, setBoard] = useState<number[]>([]);
  const [moveCount, setMoveCount] = useState(0);
  const [isSolved, setIsSolved] = useState(false);

  const autoRotateRef = useRef(autoRotate);
  autoRotateRef.current = autoRotate;
  const showGridRef = useRef(showGrid);
  showGridRef.current = showGrid;
  const viewModeRef = useRef<PuzzleViewMode>(config.viewMode);
  viewModeRef.current = config.viewMode;
  const modelDataRef = useRef<GeneratedPuzzleData | null>(modelData);
  modelDataRef.current = modelData;
  const boardRef = useRef<number[]>(board);
  boardRef.current = board;
  const gridSizeRef = useRef(config.gridSize);
  gridSizeRef.current = config.gridSize;
  const tileOriginZRef = useRef(modelData?.tileOriginZ ?? config.baseThicknessMm);
  tileOriginZRef.current = modelData?.tileOriginZ ?? config.baseThicknessMm;

  const getSlotWorldXY = useCallback(
    (slotIndex: number, data: GeneratedPuzzleData, gridSize: number) => {
      const row = Math.floor(slotIndex / gridSize);
      const col = slotIndex % gridSize;
      return {
        x: data.wellMinX + (col + 0.5) * data.tileStepMm,
        y: data.wellMinY + (gridSize - 1 - row + 0.5) * data.tileStepMm,
      };
    },
    []
  );

  useEffect(() => {
    isExportingRef.current = isExporting;
  }, [isExporting]);

  // Reset board whenever grid size or empty corner changes
  useEffect(() => {
    if (!modelData) return;
    const initialBoard =
      config.viewMode === 'play'
        ? createShuffledBoard(config.gridSize, modelData.emptySolvedIndex)
        : createSolvedBoard(config.gridSize, modelData.emptySolvedIndex);
    setBoard(initialBoard);
    setMoveCount(0);
    setIsSolved(false);
  }, [config.gridSize, modelData?.emptySolvedIndex]);

  // Smoothly trigger camera preset when switching between 3D View / Front / Play
  const triggerViewCamera = useCallback(
    (mode: PuzzleViewMode) => {
      const size = config.puzzleSizeMm;
      const distTop = Math.max(175, size * 1.68);
      if (mode === 'front' || mode === 'play') {
        _camTargetGoal.set(0, 0, config.baseThicknessMm + config.tileThicknessMm * 0.5);
        _camPosGoal.set(0, -0.01, distTop);
        camTransitionActiveRef.current = true;
        setAutoRotate(false);
      } else {
        _camTargetGoal.set(0, 0, config.tileThicknessMm * 0.4);
        _camPosGoal.set(size * 0.72, -size * 1.18, size * 1.02);
        camTransitionActiveRef.current = true;
      }
    },
    [config.puzzleSizeMm, config.baseThicknessMm, config.tileThicknessMm]
  );

  // Update board & camera when viewMode changes
  useEffect(() => {
    if (!modelData) return;
    triggerViewCamera(config.viewMode);
    if (config.viewMode === 'play') {
      const solved = isBoardSolved(boardRef.current, modelData.emptySolvedIndex);
      if (boardRef.current.length !== config.gridSize * config.gridSize || solved) {
        setBoard(createShuffledBoard(config.gridSize, modelData.emptySolvedIndex));
        setMoveCount(0);
        setIsSolved(false);
      }
    } else {
      setBoard(createSolvedBoard(config.gridSize, modelData.emptySolvedIndex));
      setMoveCount(0);
      setIsSolved(false);
    }
  }, [config.viewMode]);

  // Handle click/tap to slide a tile in Play mode
  const handleSlideTileAtSlot = useCallback((solvedTileIndex: number) => {
    const data = modelDataRef.current;
    if (!data || viewModeRef.current !== 'play') return;
    const gSize = gridSizeRef.current;
    const current = [...boardRef.current];
    const tileSlot = current.indexOf(solvedTileIndex);
    const emptySlot = current.indexOf(-1);
    if (tileSlot === -1 || emptySlot === -1) return;

    const tr = Math.floor(tileSlot / gSize);
    const tc = tileSlot % gSize;
    const er = Math.floor(emptySlot / gSize);
    const ec = emptySlot % gSize;
    const isAdjacent = Math.abs(tr - er) + Math.abs(tc - ec) === 1;
    if (!isAdjacent) return;

    current[emptySlot] = solvedTileIndex;
    current[tileSlot] = -1;
    setBoard(current);
    setMoveCount(prev => prev + 1);

    if (isBoardSolved(current, data.emptySolvedIndex)) {
      setIsSolved(true);
      confetti({
        particleCount: 110,
        spread: 85,
        origin: { y: 0.65 },
      });
    }
  }, []);

  const handleShuffle = () => {
    if (!modelData) return;
    setBoard(createShuffledBoard(config.gridSize, modelData.emptySolvedIndex));
    setMoveCount(0);
    setIsSolved(false);
  };

  const handleSolveReset = () => {
    if (!modelData) return;
    setBoard(createSolvedBoard(config.gridSize, modelData.emptySolvedIndex));
    setMoveCount(0);
    setIsSolved(true);
  };

  // Sync tile target XY coordinates whenever board updates
  useEffect(() => {
    if (!modelData || board.length === 0) return;
    const map = tileTargetPosRef.current;
    board.forEach((solvedIdx, slotIdx) => {
      if (solvedIdx < 0) return;
      const xy = getSlotWorldXY(slotIdx, modelData, config.gridSize);
      map.set(solvedIdx, xy);
      // If group was just created at (0,0,0), snap immediately when not in play mode
      const grp = tileGroupsMapRef.current.get(solvedIdx);
      if (grp && config.viewMode !== 'play') {
        grp.position.set(xy.x, xy.y, modelData.tileOriginZ);
      }
    });
  }, [board, modelData, config.gridSize, config.viewMode, getSlotWorldXY]);

  // Initialize Three.js WebGL scene once
  useEffect(() => {
    if (!containerRef.current) return;
    const container = containerRef.current;
    const width = container.clientWidth || 800;
    const height = container.clientHeight || 600;

    const isSoftwareGl = (() => {
      const gl = document.createElement('canvas').getContext('webgl2');
      if (!gl) return true;
      const ext = gl.getExtension('WEBGL_debug_renderer_info');
      const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
      const gpu = String(gl.getParameter(param));
      gl.getExtension('WEBGL_lose_context')?.loseContext();
      return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
    })();
    isSoftwareGlRef.current = isSoftwareGl;

    const scene = new THREE.Scene();
    scene.background = new THREE.Color('#0c0d12');
    scene.fog = new THREE.FogExp2('#0c0d12', 0.0009);
    sceneRef.current = scene;

    const camera = new THREE.PerspectiveCamera(40, width / height, 1, 2500);
    camera.position.set(95, -155, 138);
    camera.up.set(0, 0, 1);
    cameraRef.current = camera;

    const renderer = new THREE.WebGLRenderer({
      antialias: !isSoftwareGl,
      powerPreference: 'high-performance',
    });
    renderer.setSize(width, height);
    renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2));
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.shadowMap.enabled = !isSoftwareGl;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.08;
    rendererRef.current = renderer;

    const pmremGenerator = new THREE.PMREMGenerator(renderer);
    const envTex = pmremGenerator.fromScene(new RoomEnvironment(), 0.04).texture;
    scene.environment = envTex;
    pmremGenerator.dispose();

    container.replaceChildren(renderer.domElement);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = !isSoftwareGl;
    controls.dampingFactor = 0.07;
    controls.maxDistance = 700;
    controls.minDistance = 45;
    controls.target.set(0, 0, 4);
    controls.update();
    controlsRef.current = controls;

    const handleControlStart = () => {
      camTransitionActiveRef.current = false;
    };
    controls.addEventListener('start', handleControlStart);

    // Three-point studio lighting (warm key + cool hemisphere + subtle rim)
    const hemiLight = new THREE.HemisphereLight(0xe0f2fe, 0x1e293b, 0.85);
    scene.add(hemiLight);

    const keyLight = new THREE.DirectionalLight(0xfff7ed, 1.55);
    keyLight.position.set(110, -130, 210);
    keyLight.castShadow = !isSoftwareGl;
    keyLight.shadow.mapSize.width = 1024;
    keyLight.shadow.mapSize.height = 1024;
    keyLight.shadow.camera.near = 20;
    keyLight.shadow.camera.far = 520;
    const sd = 140;
    keyLight.shadow.camera.left = -sd;
    keyLight.shadow.camera.right = sd;
    keyLight.shadow.camera.top = sd;
    keyLight.shadow.camera.bottom = -sd;
    keyLight.shadow.bias = -0.0005;
    keyLight.shadow.normalBias = 0.04;
    scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight(0x93c5fd, 0.55);
    rimLight.position.set(-130, 120, 120);
    scene.add(rimLight);

    // Print bed reference grid (240x240mm)
    const gridHelper = new THREE.GridHelper(240, 24, 0x632CE5, 0x1e293b);
    gridHelper.rotation.x = Math.PI / 2;
    gridHelper.position.z = -0.15;
    scene.add(gridHelper);
    gridHelperRef.current = gridHelper;

    // Ground contact shadow receiver
    const floorMat = new THREE.MeshStandardMaterial({
      color: 0x0f1117,
      roughness: 0.92,
      metalness: 0.02,
      polygonOffset: true,
      polygonOffsetFactor: 1,
      polygonOffsetUnits: 1,
    });
    const floorMesh = new THREE.Mesh(new THREE.PlaneGeometry(520, 520), floorMat);
    floorMesh.position.z = -0.25;
    floorMesh.receiveShadow = true;
    floorMesh.name = 'ground';
    scene.add(floorMesh);

    const tilesGroup = new THREE.Group();
    scene.add(tilesGroup);
    tilesGroupRef.current = tilesGroup;

    // Pointer click raycasting for Play mode tile sliding
    let pointerDownPos = { x: 0, y: 0 };
    const handlePointerDown = (e: PointerEvent) => {
      pointerDownPos = { x: e.clientX, y: e.clientY };
    };
    const handlePointerUp = (e: PointerEvent) => {
      if (viewModeRef.current !== 'play') return;
      const dist = Math.hypot(e.clientX - pointerDownPos.x, e.clientY - pointerDownPos.y);
      if (dist > 8) return; // Ignore orbit drags
      const rect = renderer.domElement.getBoundingClientRect();
      _pointerNdc.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      _pointerNdc.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;

      _raycaster.setFromCamera(_pointerNdc, camera);
      const hits = _raycaster.intersectObjects(tilesGroup.children, true);
      if (hits.length > 0) {
        let obj: THREE.Object3D | null = hits[0].object;
        while (obj && typeof obj.userData.solvedIndex !== 'number') {
          obj = obj.parent;
        }
        if (obj && typeof obj.userData.solvedIndex === 'number') {
          handleSlideTileAtSlot(obj.userData.solvedIndex);
        }
      }
    };
    renderer.domElement.addEventListener('pointerdown', handlePointerDown);
    renderer.domElement.addEventListener('pointerup', handlePointerUp);

    const handleContextLost = (e: Event) => {
      e.preventDefault();
      if (animFrameRef.current) cancelAnimationFrame(animFrameRef.current);
    };
    renderer.domElement.addEventListener('webglcontextlost', handleContextLost);

    let resizeFrameId: number | null = null;
    const resizeObserver = new ResizeObserver(() => {
      if (resizeFrameId !== null) cancelAnimationFrame(resizeFrameId);
      resizeFrameId = requestAnimationFrame(() => {
        if (!containerRef.current || !rendererRef.current || !cameraRef.current) return;
        const w = containerRef.current.clientWidth;
        const h = containerRef.current.clientHeight;
        if (w === 0 || h === 0) return;
        cameraRef.current.aspect = w / h;
        cameraRef.current.updateProjectionMatrix();
        rendererRef.current.setSize(w, h);
      });
    });
    resizeObserver.observe(container);

    const afterDraw = (cb: () => void) => {
      const gl = renderer.getContext() as WebGL2RenderingContext;
      const sync = gl.fenceSync ? gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0) : null;
      if (!sync) {
        animFrameRef.current = window.setTimeout(cb, 80);
        return;
      }
      gl.flush();
      const poll = () => {
        const state = gl.getSyncParameter(sync, gl.SYNC_STATUS);
        if (state === gl.UNSIGNALED) {
          animFrameRef.current = window.setTimeout(poll, 5);
        } else {
          gl.deleteSync(sync);
          animFrameRef.current = window.setTimeout(cb, 80);
        }
      };
      animFrameRef.current = window.setTimeout(poll, 5);
    };

    let lastMs = performance.now();
    const animate = () => {
      if (isExportingRef.current) {
        animFrameRef.current = window.setTimeout(animate, 80);
        return;
      }
      const now = performance.now();
      const dt = Math.min(0.08, Math.max(0.001, (now - lastMs) * 0.001));
      lastMs = now;

      // Smooth damped camera preset transitions
      if (camTransitionActiveRef.current) {
        const lambda = isSoftwareGl ? 30 : 8;
        camera.position.x = THREE.MathUtils.damp(camera.position.x, _camPosGoal.x, lambda, dt);
        camera.position.y = THREE.MathUtils.damp(camera.position.y, _camPosGoal.y, lambda, dt);
        camera.position.z = THREE.MathUtils.damp(camera.position.z, _camPosGoal.z, lambda, dt);
        controls.target.x = THREE.MathUtils.damp(controls.target.x, _camTargetGoal.x, lambda, dt);
        controls.target.y = THREE.MathUtils.damp(controls.target.y, _camTargetGoal.y, lambda, dt);
        controls.target.z = THREE.MathUtils.damp(controls.target.z, _camTargetGoal.z, lambda, dt);
        if (
          camera.position.distanceTo(_camPosGoal) < 0.3 &&
          controls.target.distanceTo(_camTargetGoal) < 0.15
        ) {
          camera.position.copy(_camPosGoal);
          controls.target.copy(_camTargetGoal);
          camTransitionActiveRef.current = false;
        }
      }

      // Smooth sliding tile animations in Play mode
      tileGroupsMapRef.current.forEach((grp, solvedIdx) => {
        const target = tileTargetPosRef.current.get(solvedIdx);
        if (!target) return;
        const lambda = isSoftwareGl ? 40 : 18;
        grp.position.x = THREE.MathUtils.damp(grp.position.x, target.x, lambda, dt);
        grp.position.y = THREE.MathUtils.damp(grp.position.y, target.y, lambda, dt);
        grp.position.z = tileOriginZRef.current;
      });

      controls.enableRotate = viewModeRef.current === '3d';
      controls.autoRotate = !isSoftwareGl && autoRotateRef.current && viewModeRef.current === '3d';
      controls.autoRotateSpeed = 1.2;
      controls.update();

      if (gridHelperRef.current) {
        gridHelperRef.current.visible = showGridRef.current && viewModeRef.current === '3d';
      }

      renderer.render(scene, camera);
      if (isSoftwareGl) {
        afterDraw(animate);
      } else {
        animFrameRef.current = requestAnimationFrame(animate);
      }
    };
    animate();

    return () => {
      if (resizeFrameId !== null) cancelAnimationFrame(resizeFrameId);
      resizeObserver.disconnect();
      if (animFrameRef.current) {
        cancelAnimationFrame(animFrameRef.current);
        clearTimeout(animFrameRef.current);
      }
      controls.removeEventListener('start', handleControlStart);
      renderer.domElement.removeEventListener('pointerdown', handlePointerDown);
      renderer.domElement.removeEventListener('pointerup', handlePointerUp);
      renderer.domElement.removeEventListener('webglcontextlost', handleContextLost);
      floorMesh.geometry.dispose();
      floorMat.dispose();
      envTex.dispose();
      renderer.dispose();
    };
  }, [handleSlideTileAtSlot]);

  // Rebuild meshes in scene when geometry / colors / wireframe change
  useEffect(() => {
    const scene = sceneRef.current;
    const tilesGroup = tilesGroupRef.current;
    if (!scene || !tilesGroup || !modelData) return;

    // Clean old frame material only (geometry lifecycle owned by App.tsx)
    if (frameMeshRef.current) {
      scene.remove(frameMeshRef.current);
      (frameMeshRef.current.material as THREE.Material).dispose();
      frameMeshRef.current = null;
    }

    // Clear old tile groups & materials
    tilesGroup.traverse(obj => {
      if ((obj as THREE.Mesh).isMesh) {
        const mat = (obj as THREE.Mesh).material;
        if (mat instanceof THREE.Material) mat.dispose();
      }
    });
    tilesGroup.clear();
    tileGroupsMapRef.current.clear();

    const frameMat = new THREE.MeshStandardMaterial({
      color: xrayRails ? new THREE.Color('#632CE5') : new THREE.Color(config.baseColor),
      roughness: xrayRails ? 0.38 : 0.48,
      metalness: xrayRails ? 0.12 : 0.06,
      wireframe,
    });
    const frameMesh = new THREE.Mesh(modelData.frameGeometry, frameMat);
    frameMesh.castShadow = true;
    frameMesh.receiveShadow = true;
    const shellMesh = new THREE.Mesh(modelData.shellGeometry, frameMat);
    shellMesh.castShadow = true;
    shellMesh.receiveShadow = true;
    frameMesh.add(shellMesh);
    // Desce a mesa e a grade para baixo do piso da moldura
    modelData.shellGeometry.computeBoundingBox();
    const bedZ = modelData.shellGeometry.boundingBox?.min.z ?? 0;
    const grid = gridHelperRef.current;
    if (grid) {
      grid.position.z = bedZ - 0.15;
      const ground = grid.parent?.getObjectByName('ground');
      if (ground) ground.position.z = bedZ - 0.25;
    }
    frameMeshRef.current = frameMesh;
    scene.add(frameMesh);

    const tileBaseMat = new THREE.MeshStandardMaterial({
      color: new THREE.Color(config.baseColor),
      roughness: 0.42,
      metalness: 0.05,
      wireframe,
      transparent: xrayRails,
      opacity: xrayRails ? 0.24 : 1,
      depthWrite: !xrayRails,
    });

    const colorMats = new Map<string, THREE.MeshStandardMaterial>();
    const getColorMat = (hex: string) => {
      let m = colorMats.get(hex);
      if (!m) {
        m = new THREE.MeshStandardMaterial({
          color: new THREE.Color(hex),
          roughness: 0.34,
          metalness: 0.03,
          wireframe,
          transparent: xrayRails,
          opacity: xrayRails ? 0.22 : 1,
          depthWrite: !xrayRails,
        });
        colorMats.set(hex, m);
      }
      return m;
    };

    const currentBoard =
      boardRef.current.length === config.gridSize * config.gridSize
        ? boardRef.current
        : createSolvedBoard(config.gridSize, modelData.emptySolvedIndex);

    for (const tile of modelData.tiles) {
      const grp = new THREE.Group();
      grp.userData.solvedIndex = tile.solvedIndex;

      const bodyMesh = new THREE.Mesh(tile.baseGeometry, tileBaseMat);
      bodyMesh.userData.solvedIndex = tile.solvedIndex;
      bodyMesh.castShadow = true;
      bodyMesh.receiveShadow = true;
      grp.add(bodyMesh);

      for (const cp of tile.colorParts) {
        const colorMesh = new THREE.Mesh(cp.geometry, getColorMat(cp.colorHex));
        colorMesh.userData.solvedIndex = tile.solvedIndex;
        colorMesh.castShadow = false;
        colorMesh.receiveShadow = true;
        grp.add(colorMesh);
      }

      const slotIdx = currentBoard.indexOf(tile.solvedIndex);
      const xy = getSlotWorldXY(
        slotIdx >= 0 ? slotIdx : tile.solvedIndex,
        modelData,
        config.gridSize
      );
      grp.position.set(xy.x, xy.y, modelData.tileOriginZ);
      tileTargetPosRef.current.set(tile.solvedIndex, xy);

      tilesGroup.add(grp);
      tileGroupsMapRef.current.set(tile.solvedIndex, grp);
    }

    return () => {
      // Materials cloned/created inside this effect are cleaned up on next rebuild
      frameMat.dispose();
      tileBaseMat.dispose();
      colorMats.forEach(m => m.dispose());
    };
  }, [modelData, config.baseColor, config.gridSize, wireframe, xrayRails, getSlotWorldXY]);

  // Fonte dos rótulos de medida (carregada uma única vez)
  useEffect(() => {
    let cancelled = false;
    new FontLoader().load('/roboto-three.json', (f) => {
      if (!cancelled) setDimFont(f);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  // Barras e rótulos de medida junto à peça (estilo Chaveiro)
  useEffect(() => {
    const scene = sceneRef.current;
    if (!scene) return;

    const previous = dimensionsGroupRef.current;
    if (previous) {
      scene.remove(previous);
      previous.traverse((obj) => {
        if (obj instanceof THREE.Mesh) {
          obj.geometry.dispose();
          const mat = obj.material;
          if (Array.isArray(mat)) {
            mat.forEach((m) => m.dispose());
          } else {
            mat.dispose();
          }
        }
      });
      dimensionsGroupRef.current = null;
    }

    const dims = modelData?.dimensions;
    if (!showDimensions || !dimFont || config.viewMode !== '3d') return;
    if (!(dims && dims.outerWidth > 0 && dims.outerDepth > 0 && dims.totalHeight > 0)) return;

    // Cena Z-up: X=largura, Y=profundidade, Z=altura. O overlay espera
    // dimX→X, dimY→Z (altura) e dimZ→Y (profundidade), com Y 0-based e Z centrado.
    const group = buildDimensionsOverlay(dims.outerWidth, dims.totalHeight, dims.outerDepth, dimFont);
    group.position.set(0, -dims.outerDepth / 2, dims.totalHeight / 2);
    scene.add(group);
    dimensionsGroupRef.current = group;
  }, [showDimensions, dimFont, modelData, config.viewMode]);

  return (
    <div className="relative flex-1 h-full bg-[var(--workbench-viewport)] overflow-hidden select-none">
      <div
        ref={containerRef}
        className={`w-full h-full ${
          config.viewMode === 'play' ? 'cursor-pointer' : 'cursor-grab active:cursor-grabbing'
        }`}
      />

      {/* Top Left: Dimensions & Unit Switcher */}
      <div className="absolute top-3 left-3 z-10 flex items-center gap-2">
        <div className="bg-[var(--workbench-panel)]/95 backdrop-blur-md border border-[var(--surface-container-high)] rounded-xl px-3 py-1.5 shadow-xl flex items-center gap-3">
          <span className="text-[11px] font-semibold text-[#632CE5] whitespace-nowrap">
            Puzzle {config.gridSize}×{config.gridSize}
          </span>

          {modelData && (
            <span className="font-mono tabular-nums text-xs font-bold text-[var(--workbench-text)] whitespace-nowrap">
              {formatMeasurement(modelData.dimensions.outerWidth, config.unit)} ×{' '}
              {formatMeasurement(modelData.dimensions.outerDepth, config.unit)} ×{' '}
              {formatMeasurement(modelData.dimensions.totalHeight, config.unit)}
            </span>
          )}

          <div className="flex items-center bg-[var(--workbench-viewport)] rounded-lg p-0.5 border border-[var(--surface-container-high)]">
            <button
              type="button"
              onClick={() => onUpdateConfig({ unit: 'mm' })}
              className={`px-1.5 py-0.5 text-[10px] font-mono rounded transition-all cursor-pointer ${
                config.unit === 'mm'
                  ? 'bg-[#632CE5] text-white font-bold'
                  : 'text-[var(--on-surface-variant)] hover:text-[var(--workbench-text)]'
              }`}
            >
              mm
            </button>
            <button
              type="button"
              onClick={() => onUpdateConfig({ unit: 'in' })}
              className={`px-1.5 py-0.5 text-[10px] font-mono rounded transition-all cursor-pointer ${
                config.unit === 'in'
                  ? 'bg-[#632CE5] text-white font-bold'
                  : 'text-[var(--on-surface-variant)] hover:text-[var(--workbench-text)]'
              }`}
            >
              pol
            </button>
          </div>
        </div>

        {modelData && (
          <div className="hidden xl:flex items-center gap-3 bg-[var(--workbench-panel)]/90 backdrop-blur-md border border-[var(--surface-container-high)] rounded-xl px-3 py-1.5 text-[11px] text-[var(--on-surface-variant)] font-mono tabular-nums">
            <span className="flex items-center gap-1">
              <Weight className="w-3.5 h-3.5 text-zinc-500" />
              <strong className="text-[var(--workbench-text)]">{modelData.dimensions.estimatedWeightGrams}g</strong>
            </span>
            <span className="flex items-center gap-1">
              <Clock className="w-3.5 h-3.5 text-zinc-500" />
              <strong className="text-[var(--workbench-text)]">
                ~{modelData.dimensions.estimatedPrintTimeMinutes} min
              </strong>
            </span>
          </div>
        )}
      </div>

      {/* Top Right: 3D View / Front / Play Mode Switcher + Viewport Utilities */}
      <div className="absolute top-3 right-3 z-10 flex items-center gap-1.5 bg-[var(--workbench-panel)]/95 backdrop-blur-md border border-[var(--surface-container-high)] rounded-xl p-1 shadow-xl">
        <div className="flex items-center bg-[var(--workbench-viewport)] rounded-lg p-0.5 border border-[var(--surface-container-high)]">
          {[
            { id: '3d' as const, label: '3D View', Icon: Compass },
            { id: 'front' as const, label: 'Front', Icon: Eye },
            { id: 'play' as const, label: 'Play', Icon: Gamepad2 },
          ].map(({ id, label, Icon }) => (
            <button
              key={id}
              type="button"
              onClick={() => onUpdateConfig({ viewMode: id })}
              className={`px-2.5 py-1 rounded-md text-[11px] font-bold flex items-center gap-1 transition-colors cursor-pointer whitespace-nowrap ${
                config.viewMode === id
                  ? 'bg-[#632CE5] text-white shadow-sm'
                  : 'text-[var(--on-surface-variant)] hover:text-[var(--workbench-text)]'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              <span>{label}</span>
            </button>
          ))}
        </div>

        <button
          type="button"
          onClick={() => setXrayRails(!xrayRails)}
          title="Raio-X dos Trilhos Anti-Queda (deixa peças translúcidas)"
          className={`px-2 py-1 rounded-lg text-[10.5px] font-bold flex items-center gap-1 transition-colors cursor-pointer whitespace-nowrap ${
            xrayRails
              ? 'bg-[#632CE5] text-white'
              : 'text-[var(--on-surface-variant)] hover:text-[var(--workbench-text)] hover:bg-[var(--surface-container-high)]'
          }`}
        >
          <Layers className="w-3.5 h-3.5" />
          <span className="hidden sm:inline">Trilhos</span>
        </button>

        <button
          type="button"
          onClick={() => setWireframe(!wireframe)}
          title="Modo Wireframe"
          className={`p-1.5 rounded-lg transition-colors cursor-pointer ${
            wireframe
              ? 'bg-[#632CE5] text-white'
              : 'text-[var(--on-surface-variant)] hover:text-[var(--workbench-text)] hover:bg-[var(--surface-container-high)]'
          }`}
        >
          <Box className="w-4 h-4" />
        </button>

        <button
          type="button"
          onClick={() => setAutoRotate(!autoRotate)}
          disabled={config.viewMode !== '3d'}
          title="Auto Rotação 360°"
          className={`p-1.5 rounded-lg transition-colors cursor-pointer disabled:opacity-40 ${
            autoRotate && config.viewMode === '3d'
              ? 'bg-[#632CE5] text-white'
              : 'text-[var(--on-surface-variant)] hover:text-[var(--workbench-text)] hover:bg-[var(--surface-container-high)]'
          }`}
        >
          <RotateCcw className="w-4 h-4" />
        </button>

        <button
          type="button"
          onClick={() => setShowGrid(!showGrid)}
          title="Grade da Mesa (240x240mm)"
          className={`p-1.5 rounded-lg transition-colors cursor-pointer ${
            showGrid
              ? 'bg-[var(--surface-container-high)] text-[var(--workbench-text)]'
              : 'text-zinc-500 hover:text-[var(--workbench-text)] hover:bg-[var(--surface-container-high)]'
          }`}
        >
          <Grid className="w-4 h-4" />
        </button>

        <button
          type="button"
          onClick={() => setShowDimensions(!showDimensions)}
          title="Dimensões"
          className={`p-1.5 rounded-lg transition-colors cursor-pointer ${
            showDimensions
              ? 'bg-[#632CE5] text-white'
              : 'text-zinc-500 hover:text-[var(--workbench-text)] hover:bg-[var(--surface-container-high)]'
          }`}
        >
          <Ruler className="w-4 h-4" />
        </button>

        <button
          type="button"
          onClick={() => triggerViewCamera(config.viewMode)}
          title="Centralizar Câmera"
          className="p-1.5 rounded-lg text-[var(--on-surface-variant)] hover:text-[var(--workbench-text)] hover:bg-[var(--surface-container-high)] transition-colors cursor-pointer"
        >
          <Maximize2 className="w-4 h-4" />
        </button>
      </div>

      {/* Bottom Interactive Play Bar (only visible in Play mode) */}
      {config.viewMode === 'play' && (
        <div className="absolute bottom-3 left-1/2 -translate-x-1/2 z-10 flex items-center gap-2 bg-[var(--workbench-panel)]/95 backdrop-blur-md border border-[var(--surface-container-high)] rounded-xl px-3 py-2 shadow-2xl">
          {isSolved ? (
            <span className="flex items-center gap-1.5 text-xs font-bold text-emerald-600 whitespace-nowrap">
              <CheckCircle2 className="w-4 h-4" />
              Resolvido em {moveCount} movimentos!
            </span>
          ) : (
            <span className="text-xs text-[var(--on-surface-variant)] whitespace-nowrap">
              Clique numa peça vizinha ao espaço vazio ·{' '}
              <strong className="font-mono tabular-nums text-[#632CE5]">{moveCount}</strong> mov.
            </span>
          )}

          <div className="w-[1px] h-4 bg-[var(--workbench-line)] mx-1" />

          <button
            type="button"
            onClick={handleShuffle}
            className="px-2.5 py-1 rounded-lg bg-[#632CE5] hover:bg-[#5420C9] text-white font-bold text-[11px] flex items-center gap-1 cursor-pointer whitespace-nowrap"
          >
            <Shuffle className="w-3.5 h-3.5" />
            Embaralhar
          </button>

          <button
            type="button"
            onClick={handleSolveReset}
            className="px-2.5 py-1 rounded-lg bg-white hover:bg-[var(--surface-container-high)] text-[var(--workbench-text)] border border-[var(--workbench-line)] font-bold text-[11px] flex items-center gap-1 cursor-pointer whitespace-nowrap"
          >
            <RotateCw className="w-3.5 h-3.5" />
            Resolver
          </button>
        </div>
      )}

      {/* Bottom Left Specs Strip (hidden in Play mode to keep center uncluttered) */}
      {modelData && config.viewMode !== 'play' && (
        <div className="absolute bottom-3 left-3 z-10 hidden sm:flex items-center gap-2 bg-[var(--workbench-panel)]/90 backdrop-blur-md border border-[var(--surface-container-high)] rounded-xl px-3 py-1.5 text-[11px] text-[var(--on-surface-variant)]">
          <span>
            Peça:{' '}
            <strong className="font-mono tabular-nums text-[var(--workbench-text)]">
              {modelData.dimensions.tileSize} mm
            </strong>
          </span>
          <span aria-hidden="true">·</span>
          <span>
            Folga:{' '}
            <strong className="font-mono tabular-nums text-[#632CE5]">
              {config.clearanceMm.toFixed(2)} mm
            </strong>
          </span>
          <span aria-hidden="true">·</span>
          <span>
            Filamentos ativos:{' '}
            <strong className="font-mono tabular-nums text-[var(--workbench-text)]">
              {modelData.colorMeshParts.length}
            </strong>
          </span>
        </div>
      )}

      {/* Bottom Right: Dimensions Card (estilo Chaveiro) */}
      {modelData && config.viewMode !== 'play' && (
        <div className="absolute bottom-3 right-3 z-10 hidden sm:block">
          <ViewportDimensions
            dimX={modelData.dimensions.outerWidth}
            dimY={modelData.dimensions.totalHeight}
            dimZ={modelData.dimensions.outerDepth}
          />
        </div>
      )}

      {/* Loading Overlay */}
      {isLoading && (
        <div className="absolute inset-0 bg-[var(--workbench-viewport)]/70 flex items-center justify-center z-20">
          <div className="flex items-center gap-2.5 px-4 py-2 rounded-xl bg-[var(--workbench-panel)] border border-[var(--surface-container-high)] text-[var(--workbench-text)] shadow-2xl">
            <span className="w-4 h-4 border-2 border-[#632CE5] border-t-transparent rounded-full animate-spin" />
            <span className="text-xs font-semibold">Gerando Puzzle 3D...</span>
          </div>
        </div>
      )}
    </div>
  );
};
