import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import {
  RotateCcw,
  Grid,
  Box,
  Maximize2,
  Clock,
  Weight,
  Eye,
} from 'lucide-react';
import { DraftingToolConfig, GeneratedDraftingData } from '../types/drafting';
import { formatMeasurement } from '../utils/units';

interface DraftingViewport3DProps {
  config: DraftingToolConfig;
  modelData: GeneratedDraftingData | null;
  isLoading: boolean;
  onUpdateConfig: (partial: Partial<DraftingToolConfig>) => void;
}

export const DraftingViewport3D: React.FC<DraftingViewport3DProps> = ({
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
  const gridHelperRef = useRef<THREE.GridHelper | null>(null);

  const bodyMeshRef = useRef<THREE.Mesh | null>(null);
  const marksMeshRef = useRef<THREE.Mesh | null>(null);
  const textMeshRef = useRef<THREE.Mesh | null>(null);

  const [wireframe, setWireframe] = useState(false);
  const [autoRotate, setAutoRotate] = useState(false);
  const [showGrid, setShowGrid] = useState(true);
  const [topView, setTopView] = useState(false);

  const autoRotateRef = useRef(autoRotate);
  autoRotateRef.current = autoRotate;
  const showGridRef = useRef(showGrid);
  showGridRef.current = showGrid;

  useEffect(() => {
    if (!containerRef.current) return;
    const container = containerRef.current;
    const width = container.clientWidth || 800;
    const height = container.clientHeight || 600;

    // Detect software WebGL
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
    scene.background = new THREE.Color('#0a0b10');
    sceneRef.current = scene;

    const camera = new THREE.PerspectiveCamera(42, width / height, 1, 2500);
    camera.position.set(0, -140, 165);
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
    controls.maxDistance = 800;
    controls.minDistance = 25;
    controls.target.set(0, 0, 0);
    controlsRef.current = controls;

    // 3-Point Studio Lighting + Cool Hemisphere Fill
    const hemiLight = new THREE.HemisphereLight(0xdbeafe, 0x1e293b, 0.85);
    scene.add(hemiLight);

    const keyLight = new THREE.DirectionalLight(0xfff7e6, 2.2);
    keyLight.position.set(90, -110, 160);
    keyLight.castShadow = !isSoftwareGl;
    keyLight.shadow.mapSize.width = 2048;
    keyLight.shadow.mapSize.height = 2048;
    keyLight.shadow.camera.left = -160;
    keyLight.shadow.camera.right = 160;
    keyLight.shadow.camera.top = 160;
    keyLight.shadow.camera.bottom = -160;
    keyLight.shadow.bias = -0.0004;
    keyLight.shadow.normalBias = 0.02;
    scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight(0x34d399, 0.9);
    rimLight.position.set(-100, 90, 80);
    scene.add(rimLight);

    // Bed Grid (240x240mm standard print bed reference)
    const gridHelper = new THREE.GridHelper(240, 24, 0x10b981, 0x1e293b);
    gridHelper.rotation.x = Math.PI / 2;
    gridHelper.position.z = -0.08;
    scene.add(gridHelper);
    gridHelperRef.current = gridHelper;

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

    const animate = () => {
      if (controlsRef.current) {
        controlsRef.current.autoRotate = !isSoftwareGl && autoRotateRef.current;
        controlsRef.current.autoRotateSpeed = 1.6;
        controlsRef.current.update();
      }
      if (gridHelperRef.current) {
        gridHelperRef.current.visible = showGridRef.current;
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
      renderer.domElement.removeEventListener('webglcontextlost', handleContextLost);
      envTex.dispose();
      renderer.dispose();
    };
  }, []);

  // Update Meshes when modelData or colors/wireframe change
  useEffect(() => {
    const scene = sceneRef.current;
    if (!scene || !modelData) return;

    const cleanupMesh = (ref: React.MutableRefObject<THREE.Mesh | null>) => {
      if (ref.current) {
        scene.remove(ref.current);
        ref.current.geometry.dispose();
        (ref.current.material as THREE.Material).dispose();
        ref.current = null;
      }
    };

    cleanupMesh(bodyMeshRef);
    cleanupMesh(marksMeshRef);
    cleanupMesh(textMeshRef);

    // Matte/Satin PLA finish for Body, crisp contrasting PLA for Marks/Text
    const bodyMaterial = new THREE.MeshStandardMaterial({
      color: new THREE.Color(config.bodyColor),
      roughness: 0.42,
      metalness: 0.08,
      wireframe,
    });

    const marksMaterial = new THREE.MeshStandardMaterial({
      color: new THREE.Color(config.marksColor),
      roughness: 0.28,
      metalness: 0.14,
      wireframe,
    });

    const textColorVal = config.syncTextColorWithMarks
      ? config.marksColor
      : config.textColor || '#FFFFFF';
    const textMaterial = new THREE.MeshStandardMaterial({
      color: new THREE.Color(textColorVal),
      roughness: 0.28,
      metalness: 0.14,
      wireframe,
    });

    const bodyMesh = new THREE.Mesh(modelData.bodyGeometry, bodyMaterial);
    bodyMesh.castShadow = true;
    bodyMesh.receiveShadow = true;
    bodyMeshRef.current = bodyMesh;
    scene.add(bodyMesh);

    if (modelData.marksGeometry) {
      const marksMesh = new THREE.Mesh(modelData.marksGeometry, marksMaterial);
      marksMesh.castShadow = true;
      marksMesh.receiveShadow = true;
      marksMeshRef.current = marksMesh;
      scene.add(marksMesh);
    }

    if (modelData.textGeometry) {
      const textMesh = new THREE.Mesh(modelData.textGeometry, textMaterial);
      textMesh.castShadow = true;
      textMesh.receiveShadow = true;
      textMeshRef.current = textMesh;
      scene.add(textMesh);
    }
  }, [
    modelData,
    config.bodyColor,
    config.marksColor,
    config.textColor,
    config.syncTextColorWithMarks,
    wireframe,
  ]);

  const setPerspectiveView = () => {
    if (!cameraRef.current || !controlsRef.current) return;
    setTopView(false);
    const span = modelData ? Math.max(modelData.dimensions.x, modelData.dimensions.y) : 160;
    const dist = Math.max(120, span * 0.95);
    cameraRef.current.position.set(0, -dist * 0.78, dist * 0.9);
    controlsRef.current.target.set(0, 0, 0);
    controlsRef.current.update();
  };

  const toggleTopView = () => {
    if (!cameraRef.current || !controlsRef.current) return;
    if (topView) {
      setPerspectiveView();
      return;
    }
    setTopView(true);
    const span = modelData ? Math.max(modelData.dimensions.x, modelData.dimensions.y) : 160;
    const dist = Math.max(140, span * 1.15);
    cameraRef.current.position.set(0, -0.01, dist);
    controlsRef.current.target.set(0, 0, 0);
    controlsRef.current.update();
  };

  const toolLabel =
    config.toolType === 'ruler'
      ? 'Régua Stencil 3D'
      : config.toolType === 'protractor'
      ? `Transferidor ${config.protractorSpan}°`
      : config.setSquareType === '45_45_90'
      ? 'Esquadro 45°'
      : 'Esquadro 30°/60°';

  return (
    <div className="relative flex-1 h-full bg-neutral-950 overflow-hidden select-none">
      <div ref={containerRef} className="w-full h-full cursor-grab active:cursor-grabbing" />

      {/* Top Left: Dimensions & Unit Toggle */}
      <div className="absolute top-3 left-3 z-10 flex items-center gap-2">
        <div className="bg-neutral-900/95 border border-neutral-800 rounded-xl px-3 py-1.5 shadow-xl flex items-center gap-3">
          <span className="text-[11px] font-semibold text-emerald-400 whitespace-nowrap">
            {toolLabel}
          </span>

          {modelData && (
            <span className="font-mono tabular-nums text-xs font-bold text-neutral-200 whitespace-nowrap">
              X {formatMeasurement(modelData.dimensions.x, config.unit)} · Y{' '}
              {formatMeasurement(modelData.dimensions.y, config.unit)} · Z{' '}
              {formatMeasurement(modelData.dimensions.z, config.unit)}
            </span>
          )}

          <div className="flex items-center bg-neutral-950 rounded-lg p-0.5 border border-neutral-800 ml-1">
            <button
              type="button"
              onClick={() => onUpdateConfig({ unit: 'mm' })}
              className={`px-1.5 py-0.5 text-[10px] font-mono rounded transition-all cursor-pointer ${
                config.unit === 'mm'
                  ? 'bg-emerald-500 text-neutral-950 font-bold shadow-sm'
                  : 'text-neutral-400 hover:text-neutral-200'
              }`}
            >
              mm
            </button>
            <button
              type="button"
              onClick={() => onUpdateConfig({ unit: 'in' })}
              className={`px-1.5 py-0.5 text-[10px] font-mono rounded transition-all cursor-pointer ${
                config.unit === 'in'
                  ? 'bg-emerald-500 text-neutral-950 font-bold shadow-sm'
                  : 'text-neutral-400 hover:text-neutral-200'
              }`}
            >
              pol
            </button>
          </div>
        </div>

        {modelData && (
          <div className="hidden lg:flex items-center gap-3 bg-neutral-900/90 border border-neutral-800 rounded-xl px-3 py-1.5 text-[11px] text-neutral-400 font-mono tabular-nums">
            <span className="flex items-center gap-1">
              <Weight className="w-3.5 h-3.5 text-neutral-500" />
              <strong className="text-neutral-200">{modelData.dimensions.estimatedWeightGrams}g</strong>
            </span>
            <span className="flex items-center gap-1">
              <Clock className="w-3.5 h-3.5 text-neutral-500" />
              <strong className="text-neutral-200">~{modelData.dimensions.estimatedPrintTimeMinutes} min</strong>
            </span>
          </div>
        )}
      </div>

      {/* Top Right: Viewport Controls */}
      <div className="absolute top-3 right-3 z-10 flex items-center gap-1.5 bg-neutral-900/95 border border-neutral-800 rounded-xl p-1 shadow-xl">
        <button
          type="button"
          onClick={toggleTopView}
          title="Alternar Vista Superior (2D) para conferir escala e stencils"
          className={`px-2 py-1.5 rounded-lg text-[11px] font-bold flex items-center gap-1 transition-colors cursor-pointer whitespace-nowrap ${
            topView
              ? 'bg-emerald-500 text-neutral-950'
              : 'text-neutral-300 hover:text-white hover:bg-neutral-800'
          }`}
        >
          <Eye className="w-3.5 h-3.5" />
          <span className="hidden sm:inline">{topView ? 'Vista 2D' : 'Topo'}</span>
        </button>
        <button
          type="button"
          onClick={() => setWireframe(!wireframe)}
          title="Modo Wireframe"
          className={`p-1.5 rounded-lg transition-colors cursor-pointer ${
            wireframe
              ? 'bg-emerald-500 text-neutral-950 font-bold'
              : 'text-neutral-400 hover:text-white hover:bg-neutral-800'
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
              ? 'bg-emerald-500 text-neutral-950 font-bold'
              : 'text-neutral-400 hover:text-white hover:bg-neutral-800'
          }`}
        >
          <RotateCcw className="w-4 h-4" />
        </button>
        <button
          type="button"
          onClick={() => setShowGrid(!showGrid)}
          title="Grade da Mesa de Impressão (240x240mm)"
          className={`p-1.5 rounded-lg transition-colors cursor-pointer ${
            showGrid
              ? 'bg-neutral-800 text-neutral-200'
              : 'text-neutral-500 hover:text-white hover:bg-neutral-800'
          }`}
        >
          <Grid className="w-4 h-4" />
        </button>
        <div className="w-[1px] h-4 bg-neutral-800 mx-0.5" />
        <button
          type="button"
          onClick={setPerspectiveView}
          title="Resetar Câmera 3D"
          className="p-1.5 rounded-lg text-neutral-400 hover:text-white hover:bg-neutral-800 transition-colors cursor-pointer"
        >
          <Maximize2 className="w-4 h-4" />
        </button>
      </div>

      {/* Loading Overlay */}
      {isLoading && (
        <div className="absolute inset-0 bg-neutral-950/60 flex items-center justify-center z-20">
          <div className="flex items-center gap-2.5 px-4 py-2 rounded-xl bg-neutral-900 border border-neutral-800 text-neutral-200 shadow-2xl">
            <span className="w-4 h-4 border-2 border-emerald-400 border-t-transparent rounded-full animate-spin" />
            <span className="text-xs font-semibold">Gerando Geometria 3D...</span>
          </div>
        </div>
      )}
    </div>
  );
};
