import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import {
  RotateCcw,
  Grid,
  Box,
  Maximize2,
  Eye,
  Layers,
  Compass,
  Weight,
  Clock,
} from 'lucide-react';
import type { GeneratedInterlockData, InterlockModelConfig } from '../types/interlock';
import { formatMeasurement } from '../utils/units';

interface InterlockViewport3DProps {
  config: InterlockModelConfig;
  modelData: GeneratedInterlockData | null;
  isLoading: boolean;
  onUpdateConfig: (partial: Partial<InterlockModelConfig>) => void;
}

const PLATE_SPACING = 160;
const SEGMENT_ACTIVE = 'bg-[#632CE5] text-white shadow-sm';
const SEGMENT_IDLE = 'text-zinc-500 hover:text-[var(--workbench-text)]';

export const InterlockViewport3D: React.FC<InterlockViewport3DProps> = ({
  config,
  modelData,
  isLoading,
  onUpdateConfig,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const sceneRef = useRef<THREE.Scene | null>(null);
  const cameraRef = useRef<THREE.PerspectiveCamera | null>(null);
  const rendererRef = useRef<THREE.WebGLRenderer | null>(null);
  const controlsRef = useRef<OrbitControls | null>(null);
  const animFrameRef = useRef<number | null>(null);

  const plate1GroupRef = useRef<THREE.Group | null>(null);
  const plate2GroupRef = useRef<THREE.Group | null>(null);
  const initialMeshRef = useRef<THREE.Mesh | null>(null);
  const nameMeshRef = useRef<THREE.Mesh | null>(null);
  const pocketGuideRef = useRef<THREE.LineSegments | null>(null);

  const [wireframe, setWireframe] = useState(false);
  const [autoRotate, setAutoRotate] = useState(false);
  const [showGrid, setShowGrid] = useState(true);

  const autoRotateRef = useRef(autoRotate);
  autoRotateRef.current = autoRotate;

  // Cria a cena Three.js uma única vez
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

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0xf3f4ee);
    sceneRef.current = scene;

    const camera = new THREE.PerspectiveCamera(42, width / height, 1, 3000);
    camera.position.set(160, -230, 215);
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
    renderer.toneMappingExposure = 1.15;
    rendererRef.current = renderer;

    const pmremGenerator = new THREE.PMREMGenerator(renderer);
    const envTex = pmremGenerator.fromScene(new RoomEnvironment(), 0.04).texture;
    scene.environment = envTex;
    pmremGenerator.dispose();

    container.replaceChildren(renderer.domElement);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = !isSoftwareGl;
    controls.dampingFactor = 0.06;
    controls.maxDistance = 1500;
    controls.minDistance = 30;
    controls.target.set(0, 0, 15);
    controlsRef.current = controls;

    const hemiLight = new THREE.HemisphereLight(0xdbeafe, 0x1e293b, 0.9);
    scene.add(hemiLight);

    const keyLight = new THREE.DirectionalLight(0xfff7e6, 2.2);
    keyLight.position.set(120, -180, 250);
    keyLight.castShadow = !isSoftwareGl;
    keyLight.shadow.mapSize.width = 2048;
    keyLight.shadow.mapSize.height = 2048;
    keyLight.shadow.camera.near = 10;
    keyLight.shadow.camera.far = 900;
    const d = 200;
    keyLight.shadow.camera.left = -d;
    keyLight.shadow.camera.right = d;
    keyLight.shadow.camera.top = d;
    keyLight.shadow.camera.bottom = -d;
    keyLight.shadow.bias = -0.0004;
    keyLight.shadow.normalBias = 0.02;
    scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight(0x60a5fa, 0.8);
    rimLight.position.set(-150, 120, 150);
    scene.add(rimLight);

    // Mesas de impressão (Plate 1 e Plate 2)
    const createPeiBed = (isPlate2: boolean) => {
      const bedGroup = new THREE.Group();
      const bedGeom = new THREE.BoxGeometry(256, 256, 3);
      const bedMat = new THREE.MeshStandardMaterial({
        color: isPlate2 ? '#292524' : '#e7e5e4',
        roughness: 0.85,
        metalness: 0.15,
      });
      const bedMesh = new THREE.Mesh(bedGeom, bedMat);
      bedMesh.position.set(0, 0, -1.5);
      bedMesh.receiveShadow = true;
      bedGroup.add(bedMesh);

      const grid = new THREE.GridHelper(
        256,
        32,
        isPlate2 ? 0xd97706 : 0x94a3b8,
        isPlate2 ? 0x57534e : 0xd1d5db
      );
      grid.rotation.x = Math.PI / 2;
      grid.position.z = 0.05;
      bedGroup.add(grid);
      return bedGroup;
    };

    const plate1Group = new THREE.Group();
    const plate2Group = new THREE.Group();
    plate1Group.add(createPeiBed(false));
    plate2Group.add(createPeiBed(true));
    scene.add(plate1Group);
    scene.add(plate2Group);
    plate1GroupRef.current = plate1Group;
    plate2GroupRef.current = plate2Group;

    const handleContextLost = (e: Event) => {
      e.preventDefault();
      if (animFrameRef.current) cancelAnimationFrame(animFrameRef.current);
    };
    renderer.domElement.addEventListener('webglcontextlost', handleContextLost);

    let resizeFrameId: number | null = null;
    const resizeObserver = new ResizeObserver(entries => {
      if (resizeFrameId !== null) cancelAnimationFrame(resizeFrameId);
      resizeFrameId = requestAnimationFrame(() => {
        for (const entry of entries) {
          const { width: w, height: h } = entry.contentRect;
          if (w > 0 && h > 0 && cameraRef.current && rendererRef.current) {
            const intW = Math.floor(w);
            const intH = Math.floor(h);
            cameraRef.current.aspect = intW / intH;
            cameraRef.current.updateProjectionMatrix();
            rendererRef.current.setSize(intW, intH, false);
          }
        }
      });
    });
    resizeObserver.observe(container);

    const animate = () => {
      animFrameRef.current = requestAnimationFrame(animate);
      if (controlsRef.current) {
        controlsRef.current.autoRotate = autoRotateRef.current;
        controlsRef.current.autoRotateSpeed = 2.0;
        controlsRef.current.update();
      }
      if (rendererRef.current && sceneRef.current && cameraRef.current) {
        rendererRef.current.render(sceneRef.current, cameraRef.current);
      }
    };
    animate();

    return () => {
      if (resizeFrameId !== null) cancelAnimationFrame(resizeFrameId);
      resizeObserver.disconnect();
      if (animFrameRef.current) cancelAnimationFrame(animFrameRef.current);
      renderer.domElement.removeEventListener('webglcontextlost', handleContextLost);
      controls.dispose();
      renderer.dispose();
    };
  }, []);

  // Atualiza malhas conforme os dados, cores e modo de visualização
  useEffect(() => {
    const scene = sceneRef.current;
    if (!scene || !modelData) return;

    const removeMesh = (mesh: THREE.Mesh | null) => {
      if (!mesh) return;
      scene.remove(mesh);
      mesh.geometry.dispose();
      (mesh.material as THREE.Material).dispose();
    };
    removeMesh(initialMeshRef.current);
    removeMesh(nameMeshRef.current);
    initialMeshRef.current = null;
    nameMeshRef.current = null;

    if (pocketGuideRef.current) {
      scene.remove(pocketGuideRef.current);
      pocketGuideRef.current.geometry.dispose();
      (pocketGuideRef.current.material as THREE.Material).dispose();
      pocketGuideRef.current = null;
    }

    const initialMaterial = new THREE.MeshStandardMaterial({
      color: new THREE.Color(config.initialColor),
      roughness: 0.38,
      metalness: 0.08,
      wireframe,
    });
    const nameMaterial = new THREE.MeshStandardMaterial({
      color: new THREE.Color(config.nameColor),
      roughness: 0.32,
      metalness: 0.06,
      wireframe,
    });

    const initialMesh = new THREE.Mesh(modelData.initialGeometry, initialMaterial);
    initialMesh.castShadow = true;
    initialMesh.receiveShadow = true;
    initialMeshRef.current = initialMesh;

    const nameMesh = new THREE.Mesh(modelData.nameGeometry, nameMaterial);
    nameMesh.castShadow = true;
    nameMesh.receiveShadow = true;
    nameMeshRef.current = nameMesh;

    const baseThick = config.initialThickness - config.encaixeDepth;

    if (config.viewMode === 'assembled') {
      if (plate1GroupRef.current) {
        plate1GroupRef.current.position.set(0, 0, 0);
        plate1GroupRef.current.visible = showGrid;
      }
      if (plate2GroupRef.current) plate2GroupRef.current.visible = false;

      initialMesh.position.set(0, 0, 0);
      initialMesh.rotation.set(0, 0, 0);
      nameMesh.position.set(config.posX, config.posY, baseThick);
      nameMesh.rotation.set(0, 0, 0);

      scene.add(initialMesh);
      scene.add(nameMesh);
    } else if (config.viewMode === 'exploded') {
      if (plate1GroupRef.current) {
        plate1GroupRef.current.position.set(0, 0, 0);
        plate1GroupRef.current.visible = showGrid;
      }
      if (plate2GroupRef.current) plate2GroupRef.current.visible = false;

      const explodeZ = baseThick + (config.explodedOffset || 40);
      initialMesh.position.set(0, 0, 0);
      initialMesh.rotation.set(0, 0, 0);
      nameMesh.position.set(config.posX, config.posY, explodeZ);
      nameMesh.rotation.set(0, 0, 0);

      scene.add(initialMesh);
      scene.add(nameMesh);

      const p = modelData.pocketBounds;
      const corners = [
        { x: p.x, y: p.y },
        { x: p.x + p.width, y: p.y },
        { x: p.x + p.width, y: p.y + p.height },
        { x: p.x, y: p.y + p.height },
      ];
      const linePositions: number[] = [];
      for (const c of corners) {
        linePositions.push(c.x, c.y, baseThick);
        linePositions.push(c.x, c.y, explodeZ);
      }
      const guideGeom = new THREE.BufferGeometry();
      guideGeom.setAttribute('position', new THREE.Float32BufferAttribute(linePositions, 3));
      const guideMat = new THREE.LineDashedMaterial({
        color: 0x632ce5,
        dashSize: 3,
        gapSize: 2,
      });
      const guideLines = new THREE.LineSegments(guideGeom, guideMat);
      guideLines.computeLineDistances();
      pocketGuideRef.current = guideLines;
      scene.add(guideLines);
    } else {
      // 2 Plates: Plate 1 à esquerda, Plate 2 à direita
      if (plate1GroupRef.current) {
        plate1GroupRef.current.position.set(-PLATE_SPACING, 0, 0);
        plate1GroupRef.current.visible = showGrid;
      }
      if (plate2GroupRef.current) {
        plate2GroupRef.current.position.set(PLATE_SPACING, 0, 0);
        plate2GroupRef.current.visible = showGrid;
      }

      initialMesh.position.set(-PLATE_SPACING, 0, 0);
      initialMesh.rotation.set(0, 0, 0);

      if (config.invertPeiPlate2) {
        nameMesh.rotation.set(Math.PI, 0, 0);
        nameMesh.position.set(PLATE_SPACING, 0, config.nameThickness);
      } else {
        nameMesh.rotation.set(0, 0, 0);
        nameMesh.position.set(PLATE_SPACING, 0, 0);
      }

      scene.add(initialMesh);
      scene.add(nameMesh);
    }
  }, [modelData, config, wireframe, showGrid]);

  const setCameraView = (type: 'iso' | 'front' | 'top' | 'plate1' | 'plate2') => {
    if (!cameraRef.current || !controlsRef.current) return;
    const camera = cameraRef.current;
    const controls = controlsRef.current;
    switch (type) {
      case 'iso':
        camera.position.set(160, -230, 215);
        controls.target.set(0, 0, 15);
        break;
      case 'front':
        camera.position.set(0, -320, 15);
        controls.target.set(0, 0, 15);
        break;
      case 'top':
        camera.position.set(0, -0.01, 380);
        controls.target.set(0, 0, 0);
        break;
      case 'plate1':
        camera.position.set(-PLATE_SPACING, -240, 200);
        controls.target.set(-PLATE_SPACING, 0, 10);
        break;
      case 'plate2':
        camera.position.set(PLATE_SPACING, -240, 200);
        controls.target.set(PLATE_SPACING, 0, 10);
        break;
    }
    controls.update();
  };

  return (
    <div className="relative flex-1 h-full bg-[var(--workbench-viewport)] overflow-hidden select-none">
      <div ref={containerRef} className="w-full h-full cursor-grab active:cursor-grabbing" />

      {/* Topo esquerdo: título, dimensões e unidade */}
      <div className="absolute top-3 left-3 z-10 flex items-center gap-2">
        <div className="bg-[var(--workbench-panel)]/95 backdrop-blur-md border border-[var(--surface-container-high)] rounded-xl px-3 py-1.5 shadow-xl flex items-center gap-3">
          <span className="text-[11px] font-bold text-[#632CE5] whitespace-nowrap">
            Letra com Nome Intertravado
          </span>

          {modelData && (
            <span className="font-mono tabular-nums text-xs font-bold text-[var(--workbench-text)] whitespace-nowrap">
              X {formatMeasurement(modelData.dimensions.x, config.unit)} · Y{' '}
              {formatMeasurement(modelData.dimensions.y, config.unit)} · Z{' '}
              {formatMeasurement(modelData.dimensions.z, config.unit)}
            </span>
          )}

          <div className="flex items-center bg-[var(--surface-container-high)]/60 rounded-lg p-0.5 ml-1">
            <button
              type="button"
              onClick={() => onUpdateConfig({ unit: 'mm' })}
              className={`px-1.5 py-0.5 text-[10px] font-mono rounded transition-all cursor-pointer ${
                config.unit === 'mm'
                  ? 'bg-[#632CE5] text-white font-bold shadow-sm'
                  : 'text-zinc-500 hover:text-[var(--workbench-text)]'
              }`}
            >
              mm
            </button>
            <button
              type="button"
              onClick={() => onUpdateConfig({ unit: 'in' })}
              className={`px-1.5 py-0.5 text-[10px] font-mono rounded transition-all cursor-pointer ${
                config.unit === 'in'
                  ? 'bg-[#632CE5] text-white font-bold shadow-sm'
                  : 'text-zinc-500 hover:text-[var(--workbench-text)]'
              }`}
            >
              pol
            </button>
          </div>
        </div>

        {modelData && (
          <div className="hidden lg:flex items-center gap-3 bg-[var(--workbench-panel)]/90 backdrop-blur-md border border-[var(--surface-container-high)] rounded-xl px-3 py-1.5 text-[11px] text-[var(--on-surface-variant)] font-mono tabular-nums">
            <span className="flex items-center gap-1">
              <Weight className="w-3.5 h-3.5 text-zinc-400" />
              <strong className="text-[var(--workbench-text)]">
                {modelData.dimensions.estimatedWeightGrams}g
              </strong>
            </span>
            <span className="flex items-center gap-1">
              <Clock className="w-3.5 h-3.5 text-zinc-400" />
              <strong className="text-[var(--workbench-text)]">
                ~{modelData.dimensions.estimatedPrintTimeMinutes} min
              </strong>
            </span>
          </div>
        )}
      </div>

      {/* Modo de visualização */}
      <div className="absolute top-14 left-3 z-10 flex items-center gap-1.5 bg-[var(--workbench-panel)]/95 backdrop-blur-md border border-[var(--surface-container-high)] rounded-xl p-1 shadow-xl">
        <button
          type="button"
          onClick={() => onUpdateConfig({ viewMode: 'assembled' })}
          className={`px-2.5 py-1.5 rounded-lg text-[11px] font-bold flex items-center gap-1 transition-colors cursor-pointer whitespace-nowrap ${
            config.viewMode === 'assembled' ? SEGMENT_ACTIVE : SEGMENT_IDLE
          }`}
        >
          <Box className="w-3.5 h-3.5" />
          Encaixado
        </button>
        <button
          type="button"
          onClick={() => onUpdateConfig({ viewMode: 'exploded' })}
          className={`px-2.5 py-1.5 rounded-lg text-[11px] font-bold flex items-center gap-1 transition-colors cursor-pointer whitespace-nowrap ${
            config.viewMode === 'exploded' ? SEGMENT_ACTIVE : SEGMENT_IDLE
          }`}
        >
          <Layers className="w-3.5 h-3.5" />
          Explodido
        </button>
        <button
          type="button"
          onClick={() => onUpdateConfig({ viewMode: 'plates' })}
          className={`px-2.5 py-1.5 rounded-lg text-[11px] font-bold flex items-center gap-1 transition-colors cursor-pointer whitespace-nowrap ${
            config.viewMode === 'plates' ? SEGMENT_ACTIVE : SEGMENT_IDLE
          }`}
        >
          <Grid className="w-3.5 h-3.5" />
          2 Plates
        </button>
      </div>

      {/* Controles do viewport */}
      <div className="absolute top-3 right-3 z-10 flex items-center gap-1.5 bg-[var(--workbench-panel)]/95 backdrop-blur-md border border-[var(--surface-container-high)] rounded-xl p-1 shadow-xl">
        <button
          type="button"
          onClick={() => setCameraView('front')}
          title="Vista Frontal"
          className="px-2 py-1.5 rounded-lg text-[11px] font-bold text-[var(--on-surface-variant)] hover:text-[var(--workbench-text)] hover:bg-[var(--surface-container-high)] transition-colors cursor-pointer"
        >
          <Eye className="w-3.5 h-3.5" />
        </button>
        <button
          type="button"
          onClick={() => setCameraView('top')}
          title="Vista Superior"
          className="px-2 py-1.5 rounded-lg text-[11px] font-bold text-[var(--on-surface-variant)] hover:text-[var(--workbench-text)] hover:bg-[var(--surface-container-high)] transition-colors cursor-pointer"
        >
          Topo
        </button>
        <button
          type="button"
          onClick={() => setWireframe(!wireframe)}
          title="Modo Wireframe"
          className={`p-1.5 rounded-lg transition-colors cursor-pointer ${
            wireframe
              ? 'bg-[#632CE5] text-white font-bold'
              : 'text-[var(--on-surface-variant)] hover:text-[var(--workbench-text)] hover:bg-[var(--surface-container-high)]'
          }`}
        >
          <Box className="w-4 h-4" />
        </button>
        <button
          type="button"
          onClick={() => setAutoRotate(!autoRotate)}
          title="Auto Rotação 360°"
          className={`p-1.5 rounded-lg transition-colors cursor-pointer ${
            autoRotate
              ? 'bg-[#632CE5] text-white font-bold'
              : 'text-[var(--on-surface-variant)] hover:text-[var(--workbench-text)] hover:bg-[var(--surface-container-high)]'
          }`}
        >
          <RotateCcw className="w-4 h-4" />
        </button>
        <button
          type="button"
          onClick={() => setShowGrid(!showGrid)}
          title="Exibir / Ocultar Mesa PEI"
          className={`p-1.5 rounded-lg transition-colors cursor-pointer ${
            showGrid
              ? 'bg-[#632CE5]/10 text-[#632CE5]'
              : 'text-zinc-500 hover:text-[var(--workbench-text)] hover:bg-[var(--surface-container-high)]'
          }`}
        >
          <Grid className="w-4 h-4" />
        </button>
        <div className="w-[1px] h-4 bg-[var(--surface-container-high)] mx-0.5" />
        <button
          type="button"
          onClick={() => setCameraView('iso')}
          title="Resetar Câmera 3D"
          className="p-1.5 rounded-lg text-[var(--on-surface-variant)] hover:text-[var(--workbench-text)] hover:bg-[var(--surface-container-high)] transition-colors cursor-pointer"
        >
          <Maximize2 className="w-4 h-4" />
        </button>
      </div>

      {/* Barra de distância do encaixe (modo explodido) */}
      {config.viewMode === 'exploded' && (
        <div className="absolute bottom-16 left-3 z-10 w-72 p-3 bg-[var(--workbench-panel)]/95 backdrop-blur-md rounded-xl border border-[var(--surface-container-high)] shadow-xl">
          <div className="flex items-center justify-between text-xs mb-1.5">
            <span className="font-bold text-[var(--workbench-text)] flex items-center gap-1">
              <Layers className="w-3.5 h-3.5 text-[#632CE5]" /> Distância de Encaixe
            </span>
            <span className="font-mono text-[#632CE5] font-bold">
              {formatMeasurement(config.explodedOffset, config.unit)}
            </span>
          </div>
          <input
            type="range"
            min={config.unit === 'in' ? 0.2 : 5}
            max={config.unit === 'in' ? 3.5 : 90}
            step={config.unit === 'in' ? 0.05 : 1}
            value={config.explodedOffset}
            onChange={e => onUpdateConfig({ explodedOffset: Number(e.target.value) })}
            className="w-full accent-[#632CE5] h-1.5 bg-[var(--workbench-viewport)] rounded-lg cursor-pointer"
          />
        </div>
      )}

      {/* Aviso do modo 2 Plates */}
      {config.viewMode === 'plates' && (
        <div className="absolute top-26 left-3 z-10 max-w-xs p-3 bg-[var(--workbench-panel)]/95 backdrop-blur-md rounded-xl border border-amber-500/30 shadow-xl hidden sm:block">
          <p className="text-[11px] font-bold text-amber-700 mb-0.5">
            {config.invertPeiPlate2
              ? 'Impressão Invertida Ativa (Face no PEI)'
              : 'Impressão Normal (Face para Cima)'}
          </p>
          <p className="text-[10px] text-[var(--on-surface-variant)] leading-snug">
            Plate 2 recebe o nome. Com a face no PEI, o acabamento frontal fica na textura da mesa.
          </p>
        </div>
      )}

      {/* Câmeras (parte inferior esquerda) */}
      <div className="absolute bottom-3 left-3 z-10 flex items-center gap-1.5 p-1 bg-[var(--workbench-panel)]/95 backdrop-blur-md rounded-xl border border-[var(--surface-container-high)] shadow-xl">
        <button
          type="button"
          onClick={() => setCameraView('iso')}
          title="Vista Isométrica 3D"
          className="px-2.5 py-1.5 text-[11px] font-bold text-[var(--on-surface-variant)] hover:text-[var(--workbench-text)] rounded-lg hover:bg-[var(--surface-container-high)] transition-colors flex items-center gap-1 cursor-pointer"
        >
          <Compass className="w-3.5 h-3.5" />
          3D
        </button>
        <button
          type="button"
          onClick={() => setCameraView('front')}
          className="px-2.5 py-1.5 text-[11px] font-bold text-[var(--on-surface-variant)] hover:text-[var(--workbench-text)] rounded-lg hover:bg-[var(--surface-container-high)] transition-colors cursor-pointer"
        >
          Frontal
        </button>
        <button
          type="button"
          onClick={() => setCameraView('top')}
          className="px-2.5 py-1.5 text-[11px] font-bold text-[var(--on-surface-variant)] hover:text-[var(--workbench-text)] rounded-lg hover:bg-[var(--surface-container-high)] transition-colors cursor-pointer"
        >
          Topo
        </button>
        {config.viewMode === 'plates' && (
          <>
            <button
              type="button"
              onClick={() => setCameraView('plate1')}
              className="px-2.5 py-1.5 text-[11px] font-bold text-[#632CE5] hover:bg-[#632CE5]/10 rounded-lg transition-colors cursor-pointer"
            >
              Plate 1
            </button>
            <button
              type="button"
              onClick={() => setCameraView('plate2')}
              className="px-2.5 py-1.5 text-[11px] font-bold text-amber-700 hover:bg-amber-500/10 rounded-lg transition-colors cursor-pointer"
            >
              Plate 2
            </button>
          </>
        )}
      </div>

      {/* Overlay de carregamento */}
      {isLoading && (
        <div className="absolute inset-0 bg-[var(--workbench-viewport)]/70 flex items-center justify-center z-20">
          <div className="flex items-center gap-2.5 px-4 py-2 rounded-xl bg-[var(--workbench-panel)] border border-[var(--surface-container-high)] text-[var(--workbench-text)] shadow-2xl">
            <span className="w-4 h-4 border-2 border-[#632CE5] border-t-transparent rounded-full animate-spin" />
            <span className="text-xs font-semibold">Gerando Geometria 3D...</span>
          </div>
        </div>
      )}
    </div>
  );
};
