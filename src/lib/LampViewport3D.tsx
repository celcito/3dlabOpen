import React, { useEffect, useMemo, useRef, useState } from 'react';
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
  Lightbulb,
  Layers,
  Eye,
  Sparkles,
} from 'lucide-react';
import { LampConfig, GeneratedLampData } from '../types/lamp';
import { formatMeasurement } from '../utils/units';
import { calculateLampModelVolumeCm3, estimateFilamentConsumption } from '../utils/volumeCalculator';
import {
  computeAnimatedRgbState,
  LAMP_LIGHT_EFFECT_PRESETS,
} from '../utils/lampRgbEffects';

const _liveRgbColor = new THREE.Color();

interface LampViewport3DProps {
  config: LampConfig;
  modelData: GeneratedLampData | null;
  isLoading: boolean;
  filamentDensity?: number;
  infillPercent?: number;
  onUpdateConfig: (partial: Partial<LampConfig>) => void;
}

export const LampViewport3D: React.FC<LampViewport3DProps> = ({
  config,
  modelData,
  isLoading,
  filamentDensity = 1.24,
  infillPercent = 20,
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

  // Scene dynamic refs
  const housingMeshRef = useRef<THREE.Mesh | null>(null);
  const baseMeshRef = useRef<THREE.Mesh | null>(null);
  const diffuserMeshRef = useRef<THREE.Mesh | null>(null);
  const bulbMeshRef = useRef<THREE.Mesh | null>(null);
  const pointLightRef = useRef<THREE.PointLight | null>(null);
  const studioKeyLightRef = useRef<THREE.DirectionalLight | null>(null);
  const studioHemiLightRef = useRef<THREE.HemisphereLight | null>(null);
  const studioRimLightRef = useRef<THREE.DirectionalLight | null>(null);
  const roomGroupRef = useRef<THREE.Group | null>(null);
  const modelGeometriesRef = useRef<{
    housing: THREE.BufferGeometry | null;
    base: THREE.BufferGeometry | null;
    diffuser: THREE.BufferGeometry | null;
  }>({ housing: null, base: null, diffuser: null });

  // Peso e tempo recalculados com a densidade e o infill ativos no MaterialEstimatorFooter
  const { weightGrams, printTimeMinutes } = useMemo(() => {
    if (!modelData) return { weightGrams: 0, printTimeMinutes: 0 };
    const solidVolumeCm3 = calculateLampModelVolumeCm3(modelData);
    const { weightGrams: grams } = estimateFilamentConsumption(
      solidVolumeCm3,
      filamentDensity,
      infillPercent
    );
    const weight = Math.max(0.1, grams);
    return {
      weightGrams: weight,
      printTimeMinutes: Math.max(25, Math.round(weight * 2.2)),
    };
  }, [modelData, filamentDensity, infillPercent]);

  const [wireframe, setWireframe] = useState(false);
  const [autoRotate, setAutoRotate] = useState(false);
  const [showGrid, setShowGrid] = useState(true);
  // Atraso curto evita que o overlay apareça e suma a cada geração (piscar)
  const [showLoadingOverlay, setShowLoadingOverlay] = useState(false);

  useEffect(() => {
    if (!isLoading) {
      setShowLoadingOverlay(false);
      return;
    }
    const timer = setTimeout(() => setShowLoadingOverlay(true), 200);
    return () => clearTimeout(timer);
  }, [isLoading]);

  const autoRotateRef = useRef(autoRotate);
  autoRotateRef.current = autoRotate;
  const showGridRef = useRef(showGrid);
  showGridRef.current = showGrid;

  const lightConfigRef = useRef({
    lightEnabled: config.lightEnabled,
    lightColor: config.lightColor,
    lightSecondaryColor: config.lightSecondaryColor,
    lightIntensity: config.lightIntensity,
    lightEffect: config.lightEffect,
    lightEffectSpeed: config.lightEffectSpeed,
  });
  lightConfigRef.current = {
    lightEnabled: config.lightEnabled,
    lightColor: config.lightColor,
    lightSecondaryColor: config.lightSecondaryColor,
    lightIntensity: config.lightIntensity,
    lightEffect: config.lightEffect,
    lightEffectSpeed: config.lightEffectSpeed,
  };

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

    // Cena escura proposital: é o "quarto de projeção" onde a sombra do stencil aparece
    const scene = new THREE.Scene();
    scene.background = new THREE.Color('#07080d');
    scene.fog = new THREE.FogExp2('#07080d', 0.00085);
    sceneRef.current = scene;

    const camera = new THREE.PerspectiveCamera(42, width / height, 1, 3000);
    camera.position.set(145, -215, 155);
    camera.up.set(0, 0, 1);
    cameraRef.current = camera;

    const renderer = new THREE.WebGLRenderer({
      antialias: !isSoftwareGl,
      powerPreference: 'high-performance',
    });
    renderer.setSize(width, height);
    renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2));
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.1;
    rendererRef.current = renderer;

    const pmremGenerator = new THREE.PMREMGenerator(renderer);
    const envTex = pmremGenerator.fromScene(new RoomEnvironment(), 0.04).texture;
    scene.environment = envTex;
    pmremGenerator.dispose();

    container.replaceChildren(renderer.domElement);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = !isSoftwareGl;
    controls.dampingFactor = 0.06;
    controls.maxDistance = 900;
    controls.minDistance = 40;
    controls.target.set(0, 0, 55);
    controls.update();
    controlsRef.current = controls;

    // Studio Fill Lighting (dimmed when projection light is active so shadows pop)
    const hemiLight = new THREE.HemisphereLight(0xc7d2fe, 0x0f172a, 0.5);
    scene.add(hemiLight);
    studioHemiLightRef.current = hemiLight;

    const keyLight = new THREE.DirectionalLight(0xf8fafc, 0.9);
    keyLight.position.set(140, -180, 220);
    scene.add(keyLight);
    studioKeyLightRef.current = keyLight;

    const rimLight = new THREE.DirectionalLight(0x8b5cf6, 0.45);
    rimLight.position.set(-140, 110, 120);
    scene.add(rimLight);
    studioRimLightRef.current = rimLight;

    // Internal Lamp PointLight for Real Stencil Shadow Projection
    const pointLight = new THREE.PointLight(0xffb347, 3.2, 650, 0.0);
    pointLight.position.set(0, 0, 55);
    pointLight.castShadow = true;
    pointLight.shadow.mapSize.width = isSoftwareGl ? 512 : 1024;
    pointLight.shadow.mapSize.height = isSoftwareGl ? 512 : 1024;
    pointLight.shadow.camera.near = 6;
    pointLight.shadow.camera.far = 650;
    pointLight.shadow.bias = -0.0018;
    pointLight.shadow.normalBias = 0.08;
    scene.add(pointLight);
    pointLightRef.current = pointLight;

    // Bulb glow mesh inside lamp
    const bulbGeom = new THREE.SphereGeometry(5.5, 18, 18);
    const bulbMat = new THREE.MeshBasicMaterial({ color: 0xffb347 });
    const bulbMesh = new THREE.Mesh(bulbGeom, bulbMat);
    bulbMesh.position.set(0, 0, 55);
    scene.add(bulbMesh);
    bulbMeshRef.current = bulbMesh;

    // Virtual Projection Room (Desk Floor + Back & Left Matte Projection Walls)
    const roomGroup = new THREE.Group();
    const wallMat = new THREE.MeshStandardMaterial({
      color: 0x262936,
      roughness: 0.92,
      metalness: 0.02,
    });
    const floorMat = new THREE.MeshStandardMaterial({
      color: 0x161922,
      roughness: 0.85,
      metalness: 0.05,
    });

    const floorMesh = new THREE.Mesh(new THREE.PlaneGeometry(540, 540), floorMat);
    floorMesh.position.set(0, 0, -0.25);
    floorMesh.receiveShadow = true;
    roomGroup.add(floorMesh);

    const backWall = new THREE.Mesh(new THREE.PlaneGeometry(540, 280), wallMat);
    backWall.position.set(0, 175, 139.75);
    backWall.rotation.x = Math.PI / 2;
    backWall.receiveShadow = true;
    roomGroup.add(backWall);

    const leftWall = new THREE.Mesh(new THREE.PlaneGeometry(540, 280), wallMat);
    leftWall.position.set(-175, 0, 139.75);
    leftWall.rotation.y = Math.PI / 2;
    leftWall.rotation.x = Math.PI / 2;
    leftWall.receiveShadow = true;
    roomGroup.add(leftWall);

    // Ceiling receiver for top-cap svg_cutout projections.
    // Faces downward (rotation.x = PI) so front-face culling keeps it invisible from above.
    const ceiling = new THREE.Mesh(new THREE.PlaneGeometry(540, 540), wallMat);
    ceiling.position.set(0, 0, 279.75);
    ceiling.rotation.x = Math.PI;
    ceiling.receiveShadow = true;
    roomGroup.add(ceiling);

    scene.add(roomGroup);
    roomGroupRef.current = roomGroup;

    // Print Bed Reference Grid (240x240mm)
    const gridHelper = new THREE.GridHelper(240, 24, 0x8b5cf6, 0x1e293b);
    gridHelper.rotation.x = Math.PI / 2;
    gridHelper.position.z = -0.1;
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

    let lastFrameMs = performance.now();
    let rgbPhaseSec = 0;

    const animate = () => {
      const nowMs = performance.now();
      const dt = Math.min(0.1, Math.max(0, (nowMs - lastFrameMs) * 0.001));
      lastFrameMs = nowMs;

      if (controlsRef.current) {
        controlsRef.current.autoRotate = !isSoftwareGl && autoRotateRef.current;
        controlsRef.current.autoRotateSpeed = 1.4;
        controlsRef.current.update();
      }
      if (gridHelperRef.current) {
        gridHelperRef.current.visible = showGridRef.current;
      }

      const lc = lightConfigRef.current;
      if (lc.lightEnabled) {
        rgbPhaseSec += dt * lc.lightEffectSpeed;
        const { intensityMultiplier } = computeAnimatedRgbState(
          lc.lightEffect,
          rgbPhaseSec,
          lc.lightColor,
          lc.lightSecondaryColor,
          _liveRgbColor
        );

        if (pointLightRef.current) {
          pointLightRef.current.color.copy(_liveRgbColor);
          pointLightRef.current.intensity = 3.2 * lc.lightIntensity * intensityMultiplier;
        }
        if (bulbMeshRef.current) {
          (bulbMeshRef.current.material as THREE.MeshBasicMaterial).color.copy(_liveRgbColor);
        }
        if (diffuserMeshRef.current) {
          const diffMat = diffuserMeshRef.current.material as THREE.MeshStandardMaterial;
          diffMat.emissive.copy(_liveRgbColor);
          diffMat.emissiveIntensity = 0.55 * lc.lightIntensity * intensityMultiplier;
        }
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
      controls.dispose();

      // Descarta malhas, geometrias e materiais da luminária
      const disposeMesh = (meshRef: React.MutableRefObject<THREE.Mesh | null>) => {
        const mesh = meshRef.current;
        if (!mesh) return;
        scene.remove(mesh);
        mesh.geometry.dispose();
        const material = mesh.material;
        if (Array.isArray(material)) material.forEach(m => m.dispose());
        else material.dispose();
        meshRef.current = null;
      };
      disposeMesh(housingMeshRef);
      disposeMesh(baseMeshRef);
      disposeMesh(diffuserMeshRef);

      // Descarta geometrias antigas do modelData que não estejam mais ligadas a uma malha
      const previousGeometries = modelGeometriesRef.current;
      previousGeometries.housing?.dispose();
      previousGeometries.base?.dispose();
      previousGeometries.diffuser?.dispose();
      modelGeometriesRef.current = { housing: null, base: null, diffuser: null };

      bulbGeom.dispose();
      bulbMat.dispose();
      floorMesh.geometry.dispose();
      backWall.geometry.dispose();
      leftWall.geometry.dispose();
      ceiling.geometry.dispose();
      gridHelper.geometry.dispose();
      (gridHelper.material as THREE.Material).dispose();
      wallMat.dispose();
      floorMat.dispose();
      envTex.dispose();
      renderer.forceContextLoss();
      renderer.dispose();
    };
  }, []);

  // Update lamp meshes & lighting state
  useEffect(() => {
    const scene = sceneRef.current;
    if (!scene) return;

    const cleanupMesh = (ref: React.MutableRefObject<THREE.Mesh | null>) => {
      if (ref.current) {
        scene.remove(ref.current);
        ref.current.geometry.dispose();
        const material = ref.current.material;
        if (Array.isArray(material)) material.forEach(m => m.dispose());
        else material.dispose();
        ref.current = null;
      }
    };

    cleanupMesh(housingMeshRef);
    cleanupMesh(baseMeshRef);
    cleanupMesh(diffuserMeshRef);

    // Descarta as geometrias do modelData anterior antes de guardar a nova geração
    const previousGeometries = modelGeometriesRef.current;
    if (previousGeometries.housing && previousGeometries.housing !== modelData?.housingGeometry) {
      previousGeometries.housing.dispose();
    }
    if (previousGeometries.base && previousGeometries.base !== modelData?.baseGeometry) {
      previousGeometries.base.dispose();
    }
    if (previousGeometries.diffuser && previousGeometries.diffuser !== modelData?.diffuserGeometry) {
      previousGeometries.diffuser.dispose();
    }
    modelGeometriesRef.current = {
      housing: modelData?.housingGeometry ?? null,
      base: modelData?.baseGeometry ?? null,
      diffuser: modelData?.diffuserGeometry ?? null,
    };

    if (!modelData) return;

    // Housing (matte/satin light-blocking filament)
    const housingMat = new THREE.MeshStandardMaterial({
      color: new THREE.Color(config.housingColor),
      roughness: 0.55,
      metalness: 0.08,
      wireframe,
      shadowSide: THREE.DoubleSide,
    });
    const housingMesh = new THREE.Mesh(modelData.housingGeometry, housingMat);
    housingMesh.castShadow = true;
    housingMesh.receiveShadow = true;
    housingMeshRef.current = housingMesh;
    scene.add(housingMesh);

    // Optional LED Base
    if (modelData.baseGeometry) {
      const baseMat = new THREE.MeshStandardMaterial({
        color: new THREE.Color(config.baseColor),
        roughness: 0.45,
        metalness: 0.1,
        wireframe,
      });
      const baseMesh = new THREE.Mesh(modelData.baseGeometry, baseMat);
      baseMesh.castShadow = true;
      baseMesh.receiveShadow = true;
      baseMeshRef.current = baseMesh;
      scene.add(baseMesh);
    }

    // Optional Internal White Diffuser (glows softly when light is ON, does not block shadow projection)
    if (modelData.diffuserGeometry) {
      const diffuserMat = new THREE.MeshStandardMaterial({
        color: new THREE.Color(config.diffuserColor),
        roughness: 0.65,
        metalness: 0.0,
        transparent: true,
        opacity: config.lightEnabled ? 0.68 : 0.9,
        emissive: new THREE.Color(config.lightEnabled ? config.lightColor : '#000000'),
        emissiveIntensity: config.lightEnabled ? 0.55 * config.lightIntensity : 0,
        wireframe,
      });
      const diffuserMesh = new THREE.Mesh(modelData.diffuserGeometry, diffuserMat);
      diffuserMesh.castShadow = false;
      diffuserMesh.receiveShadow = false;
      diffuserMeshRef.current = diffuserMesh;
      scene.add(diffuserMesh);
    }

    // Update PointLight & Bulb Height inside housing
    const lightCenterZ =
      (config.baseEnabled && config.baseLayout === 'assembled' ? config.baseHeight : 0) +
      config.lampHeight * 0.46;

    if (pointLightRef.current) {
      pointLightRef.current.position.set(0, 0, lightCenterZ);
      pointLightRef.current.color.set(config.lightColor);
      pointLightRef.current.intensity = config.lightEnabled ? 3.2 * config.lightIntensity : 0;
      pointLightRef.current.visible = config.lightEnabled;
    }

    if (bulbMeshRef.current) {
      bulbMeshRef.current.position.set(0, 0, lightCenterZ);
      (bulbMeshRef.current.material as THREE.MeshBasicMaterial).color.set(config.lightColor);
      bulbMeshRef.current.visible = config.lightEnabled;
    }

    if (roomGroupRef.current) {
      roomGroupRef.current.visible = config.roomBackdropEnabled;
    }

    // Adjust studio ambient light: moody dark studio when projection light is ON, brighter inspection light when OFF
    if (studioKeyLightRef.current && studioHemiLightRef.current && studioRimLightRef.current) {
      if (config.lightEnabled) {
        studioHemiLightRef.current.intensity = 0.28;
        studioKeyLightRef.current.intensity = 0.45;
        studioRimLightRef.current.intensity = 0.3;
      } else {
        studioHemiLightRef.current.intensity = 0.95;
        studioKeyLightRef.current.intensity = 1.9;
        studioRimLightRef.current.intensity = 0.75;
      }
    }
  }, [
    modelData,
    config.housingColor,
    config.baseColor,
    config.diffuserColor,
    config.lightEnabled,
    config.lightColor,
    config.lightIntensity,
    config.roomBackdropEnabled,
    config.baseEnabled,
    config.baseLayout,
    config.baseHeight,
    config.lampHeight,
    wireframe,
  ]);

  const resetCamera = () => {
    if (!cameraRef.current || !controlsRef.current) return;
    const h = config.lampHeight;
    const dist = Math.max(190, Math.max(config.lampWidth, h) * 1.65);
    cameraRef.current.position.set(dist * 0.65, -dist * 0.95, h * 0.95);
    controlsRef.current.target.set(0, 0, h * 0.48);
    controlsRef.current.update();
  };

  const focusFrontProjection = () => {
    if (!cameraRef.current || !controlsRef.current) return;
    const h = config.lampHeight;
    cameraRef.current.position.set(0, -Math.max(210, h * 1.8), h * 0.7);
    controlsRef.current.target.set(0, 0, h * 0.48);
    controlsRef.current.update();
  };

  return (
    <div className="relative flex-1 h-full bg-[var(--workbench-viewport)] overflow-hidden select-none">
      <div ref={containerRef} className="w-full h-full cursor-grab active:cursor-grabbing" />

      {/* Top Left: Dimensions & Unit Switcher */}
      <div className="absolute top-3 left-3 z-10 flex items-center gap-2">
        <div className="bg-[var(--workbench-panel)]/95 backdrop-blur-md border border-[var(--surface-container-high)] rounded-xl px-3 py-1.5 shadow-xl flex items-center gap-3">
          <span className="text-[11px] font-bold text-[#632CE5] whitespace-nowrap">
            Luminária de Sombras
          </span>

          {modelData && (
            <span className="font-mono tabular-nums text-xs font-bold text-[var(--workbench-text)] whitespace-nowrap">
              X {formatMeasurement(modelData.dimensions.width, config.unit)} · Y{' '}
              {formatMeasurement(modelData.dimensions.depth, config.unit)} · Z{' '}
              {formatMeasurement(modelData.dimensions.height, config.unit)}
            </span>
          )}

          <div className="flex items-center bg-[var(--surface-container-high)]/60 rounded-lg p-0.5 ml-1">
            <button
              type="button"
              onClick={() => onUpdateConfig({ unit: 'mm' })}
              aria-label="Usar milímetros"
              aria-pressed={config.unit === 'mm'}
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
              aria-label="Usar polegadas"
              aria-pressed={config.unit === 'in'}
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
              <strong className="text-[var(--workbench-text)]">{weightGrams}g</strong>
            </span>
            <span className="flex items-center gap-1">
              <Clock className="w-3.5 h-3.5 text-zinc-400" />
              <strong className="text-[var(--workbench-text)]">~{printTimeMinutes} min</strong>
            </span>
          </div>
        )}
      </div>

      {/* Top Right: Interactive Lamp & Camera Controls */}
      <div className="absolute top-3 right-3 z-10 flex items-center gap-1.5 bg-[var(--workbench-panel)]/95 backdrop-blur-md border border-[var(--surface-container-high)] rounded-xl p-1 shadow-xl">
        <button
          type="button"
          onClick={() => onUpdateConfig({ lightEnabled: !config.lightEnabled })}
          title="Acender / Apagar LED interno para testar projeção de sombra"
          aria-label="Acender ou apagar LED interno"
          aria-pressed={config.lightEnabled}
          className={`px-2.5 py-1.5 rounded-lg text-[11px] font-bold flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap ${
            config.lightEnabled
              ? 'bg-amber-400 text-zinc-900 shadow-sm'
              : 'text-[var(--on-surface-variant)] hover:text-[var(--workbench-text)] hover:bg-[var(--surface-container-high)]'
          }`}
        >
          <Lightbulb className="w-3.5 h-3.5" />
          <span>{config.lightEnabled ? 'Luz Acesa' : 'Luz Apagada'}</span>
        </button>

        {(() => {
          const activeEffect =
            LAMP_LIGHT_EFFECT_PRESETS.find(p => p.id === config.lightEffect) ??
            LAMP_LIGHT_EFFECT_PRESETS[0];
          const cycleNextEffect = () => {
            const idx = LAMP_LIGHT_EFFECT_PRESETS.findIndex(p => p.id === config.lightEffect);
            const next = LAMP_LIGHT_EFFECT_PRESETS[(idx + 1) % LAMP_LIGHT_EFFECT_PRESETS.length];
            onUpdateConfig({ lightEffect: next.id, lightEnabled: true });
          };
          return (
            <button
              type="button"
              onClick={cycleNextEffect}
              title={`Efeito RGB atual: ${activeEffect.label} — clique para alternar animação`}
              aria-label={`Alterar efeito RGB (atual: ${activeEffect.label})`}
              className={`px-2.5 py-1.5 rounded-lg text-[11px] font-bold flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap ${
                config.lightEffect !== 'static' && config.lightEnabled
                  ? 'bg-[#632CE5]/10 text-[var(--workbench-text)] border border-[#632CE5]'
                  : 'text-[var(--on-surface-variant)] hover:text-[var(--workbench-text)] hover:bg-[var(--surface-container-high)]'
              }`}
            >
              <span
                className="w-3 h-3 rounded-sm border border-black/10 shrink-0"
                style={{ background: activeEffect.swatchBackground }}
                aria-hidden="true"
              />
              <Sparkles className="w-3 h-3 text-[#632CE5] hidden md:inline" />
              <span className="hidden sm:inline">{activeEffect.shortLabel}</span>
            </button>
          );
        })()}

        <button
          type="button"
          onClick={() =>
            onUpdateConfig({
              baseLayout: config.baseLayout === 'assembled' ? 'print_bed' : 'assembled',
            })
          }
          title="Alternar entre luminária montada ou peças separadas na mesa"
          aria-label="Alternar layout entre montada e peças na mesa"
          aria-pressed={config.baseLayout === 'print_bed'}
          className={`px-2 py-1.5 rounded-lg text-[11px] font-bold flex items-center gap-1 transition-colors cursor-pointer whitespace-nowrap ${
            config.baseLayout === 'print_bed'
              ? 'bg-[#632CE5] text-white'
              : 'text-[var(--on-surface-variant)] hover:text-[var(--workbench-text)] hover:bg-[var(--surface-container-high)]'
          }`}
        >
          <Layers className="w-3.5 h-3.5" />
          <span className="hidden sm:inline">
            {config.baseLayout === 'print_bed' ? 'Na Mesa' : 'Montada'}
          </span>
        </button>

        <button
          type="button"
          onClick={focusFrontProjection}
          title="Focar face frontal"
          aria-label="Focar face frontal"
          className="p-1.5 rounded-lg text-[var(--on-surface-variant)] hover:text-[var(--workbench-text)] hover:bg-[var(--surface-container-high)] transition-colors cursor-pointer"
        >
          <Eye className="w-4 h-4" />
        </button>

        <button
          type="button"
          onClick={() => setWireframe(!wireframe)}
          title="Modo Wireframe"
          aria-label="Alternar modo wireframe"
          aria-pressed={wireframe}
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
          aria-label="Alternar auto rotação 360 graus"
          aria-pressed={autoRotate}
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
          title="Grade da Mesa (240x240mm)"
          aria-label="Alternar grade da mesa"
          aria-pressed={showGrid}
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
          onClick={resetCamera}
          title="Resetar Câmera 3D"
          aria-label="Resetar câmera 3D"
          className="p-1.5 rounded-lg text-[var(--on-surface-variant)] hover:text-[var(--workbench-text)] hover:bg-[var(--surface-container-high)] transition-colors cursor-pointer"
        >
          <Maximize2 className="w-4 h-4" />
        </button>
      </div>

      {/* Bottom Helpful Projection Info Strip (subtle, unobtrusive) */}
      {modelData && (
        <div className="absolute bottom-3 left-3 z-10 hidden sm:flex items-center gap-2 bg-[var(--workbench-panel)]/90 backdrop-blur-md border border-[var(--surface-container-high)] rounded-xl px-3 py-1.5 text-[11px] text-[var(--on-surface-variant)]">
          <span>
            Painel útil: <strong className="font-mono text-[var(--workbench-text)]">{modelData.dimensions.panelWidth} × {modelData.dimensions.panelHeight} mm</strong>
          </span>
          <span aria-hidden="true">·</span>
          <span>
            Faces vazadas: <strong className="font-mono text-[#632CE5]">{modelData.dimensions.activePanelCount}/{modelData.dimensions.sideCount}</strong>
          </span>
          {modelData.dimensions.floatingIslandsBridged > 0 && (
            <>
              <span aria-hidden="true">·</span>
              <span>
                Pontes de apoio: <strong className="font-mono text-emerald-600">{modelData.dimensions.floatingIslandsBridged}</strong>
              </span>
            </>
          )}
        </div>
      )}

      {/* Loading Overlay: sempre montado com transição de opacidade para não piscar */}
      <div
        role="status"
        aria-live="polite"
        aria-hidden={!showLoadingOverlay}
        className={`absolute inset-0 bg-[var(--workbench-viewport)]/70 flex items-center justify-center z-20 transition-opacity duration-150 ${showLoadingOverlay ? 'opacity-100' : 'opacity-0 pointer-events-none'}`}
      >
        <div className="flex items-center gap-2.5 px-4 py-2 rounded-xl bg-[var(--workbench-panel)] border border-[var(--surface-container-high)] text-[var(--workbench-text)] shadow-2xl">
          <span
            aria-hidden="true"
            className="w-4 h-4 border-2 border-[#632CE5] border-t-transparent rounded-full animate-spin"
          />
          <span className="text-xs font-semibold">Gerando Luminária 3D...</span>
        </div>
      </div>
    </div>
  );
};
