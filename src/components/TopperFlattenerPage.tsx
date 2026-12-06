import React, { useState, useEffect, useRef, useMemo } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import {
  ArrowLeft,
  Upload,
  Download,
  Layers,
  Sliders,
  Sparkles,
  RotateCw,
  FlipHorizontal2,
  Eye,
  Clock,
  Scale,
  CheckCircle2,
  AlertCircle,
  X,
  FileUp,
  Palette,
  Minimize2,
  Wand2,
  Box,
} from 'lucide-react';
import {
  TopperFlattenConfig,
  TopperSampleKey,
  FlattenedTopperResult,
  ProjectionAxis,
  FlattenMode,
  BackingMode,
  createTopperSampleModel,
  detectBestProjectionAxis,
  generateFlattenedTopper,
} from '../utils/topperFlattener';
import {
  parse3DModelFile,
  exportObjectToSTL,
  exportPartsTo3MF,
  downloadBlob,
  Export3MFPart,
} from '../utils/model3DLoader';

interface TopperFlattenerPageProps {
  onBackToCutters: () => void;
  initialFile?: File | null;
}

const TOPPER_COLORS = [
  { id: 'champagne', name: 'Dourado Champagne', hex: '#f5c451', roughness: 0.38, metalness: 0.14 },
  { id: 'pink', name: 'Rosa Festa', hex: '#f472b6', roughness: 0.42, metalness: 0.06 },
  { id: 'sky', name: 'Azul Celeste', hex: '#38bdf8', roughness: 0.42, metalness: 0.06 },
  { id: 'mint', name: 'Menta Doce', hex: '#6ee7b7', roughness: 0.42, metalness: 0.06 },
  { id: 'white', name: 'Branco Marfim', hex: '#f1f5f9', roughness: 0.44, metalness: 0.04 },
  { id: 'obsidian', name: 'Grafite', hex: '#475569', roughness: 0.42, metalness: 0.12 },
  { id: 'coral', name: 'Coral Vivo', hex: '#fb7185', roughness: 0.42, metalness: 0.06 },
];

const DEFAULT_CONFIG: TopperFlattenConfig = {
  projectionAxis: 'front_pos_z',
  rotationZDeg: 0,
  mirrorX: false,

  scaleMode: 'fit_max_xy',
  targetSizeMm: 95,

  flattenMode: 'proportional',
  targetThicknessMm: 5.0,
  flatBackCutRatio: 0,
  reliefContrast: 1.0,

  backingMode: 'none',
  backingThicknessMm: 1.6,
  backingMarginMm: 3.0,

  pickEnabled: true,
  pickCount: 1,
  pickLengthMm: 55,
  pickWidthMm: 8,
  pickThicknessMm: 2.2,
  pickOffsetXMm: 0,
};

export const TopperFlattenerPage: React.FC<TopperFlattenerPageProps> = ({
  onBackToCutters,
  initialFile,
}) => {
  const [modelName, setModelName] = useState<string>('Coroa_Real_3D');
  const [activeSample, setActiveSample] = useState<TopperSampleKey>('crown');
  const [rawGeometry, setRawGeometry] = useState<THREE.BufferGeometry | null>(null);
  const [isCustomUpload, setIsCustomUpload] = useState<boolean>(false);
  const [uploadedFileInfo, setUploadedFileInfo] = useState<{
    name: string;
    format: string;
    sizeFormatted: string;
    triangles: number;
    origDimensions: { width: number; height: number; depth: number };
  } | null>(null);

  const [config, setConfig] = useState<TopperFlattenConfig>(DEFAULT_CONFIG);
  const [viewMode, setViewMode] = useState<'flattened' | 'compare' | 'original'>('flattened');
  const [wireframeMode, setWireframeMode] = useState<boolean>(false);
  const [reliefColorId, setReliefColorId] = useState<string>('champagne');
  const [baseColorId, setBaseColorId] = useState<string>('white');
  const [isDraggingFile, setIsDraggingFile] = useState<boolean>(false);
  const [isProcessing, setIsProcessing] = useState<boolean>(false);
  const [isExporting, setIsExporting] = useState<boolean>(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [webglError, setWebglError] = useState<boolean>(false);

  // Three.js refs
  const mountRef = useRef<HTMLDivElement | null>(null);
  const sceneRef = useRef<THREE.Scene | null>(null);
  const cameraRef = useRef<THREE.PerspectiveCamera | null>(null);
  const rendererRef = useRef<THREE.WebGLRenderer | null>(null);
  const controlsRef = useRef<OrbitControls | null>(null);
  const contentGroupRef = useRef<THREE.Group | null>(null);
  const resultRef = useRef<FlattenedTopperResult | null>(null);

  // Load initial file or default sample
  useEffect(() => {
    if (initialFile) {
      processUploadedFile(initialFile);
      return;
    }
    const sampleGeo = createTopperSampleModel('crown');
    setRawGeometry(sampleGeo);
  }, [initialFile]);

  // Dispose rawGeometry when replaced
  useEffect(() => {
    return () => {
      if (rawGeometry) rawGeometry.dispose();
    };
  }, [rawGeometry]);

  // Compute flattened topper result whenever rawGeometry or config changes
  const topperResult: FlattenedTopperResult | null = useMemo(() => {
    if (!rawGeometry) return null;
    try {
      const res = generateFlattenedTopper(rawGeometry, config);
      return res;
    } catch (err) {
      console.error('Erro ao achatar modelo 3D:', err);
      return null;
    }
  }, [rawGeometry, config]);

  // Dispose previous computed geometries cleanly
  useEffect(() => {
    const prev = resultRef.current;
    resultRef.current = topperResult;
    return () => {
      if (prev && prev !== topperResult) {
        prev.reliefGeometry.dispose();
        prev.backingGeometry?.dispose();
        prev.pickGeometry?.dispose();
        prev.referenceGeometry.dispose();
      }
    };
  }, [topperResult]);

  // Initialize Three.js viewport with RoomEnvironment and WebGL safety
  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const width = container.clientWidth || 800;
    const height = container.clientHeight || 600;

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: true,
        powerPreference: 'high-performance',
      });
    } catch {
      setWebglError(true);
      return;
    }

    renderer.setSize(width, height);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.08;
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    container.appendChild(renderer.domElement);
    rendererRef.current = renderer;

    const handleContextLost = (e: Event) => {
      e.preventDefault();
      setWebglError(true);
    };
    const handleContextRestored = () => {
      setWebglError(false);
    };
    renderer.domElement.addEventListener('webglcontextlost', handleContextLost);
    renderer.domElement.addEventListener('webglcontextrestored', handleContextRestored);

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x090d16);
    scene.fog = new THREE.FogExp2(0x090d16, 0.0014);
    sceneRef.current = scene;

    // Studio IBL environment
    const pmrem = new THREE.PMREMGenerator(renderer);
    const roomEnv = new RoomEnvironment();
    const envRT = pmrem.fromScene(roomEnv, 0.04);
    scene.environment = envRT.texture;
    roomEnv.dispose();
    pmrem.dispose();

    const camera = new THREE.PerspectiveCamera(42, width / height, 0.5, 1200);
    camera.position.set(0, -145, 135);
    camera.up.set(0, 0, 1);
    cameraRef.current = camera;

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.07;
    controls.target.set(0, -10, 4);
    controlsRef.current = controls;

    // Calibrated three-point studio lights
    const ambient = new THREE.AmbientLight(0xffffff, 0.35);
    scene.add(ambient);

    const keyLight = new THREE.DirectionalLight(0xfff7ed, 1.35);
    keyLight.position.set(85, -90, 150);
    keyLight.castShadow = true;
    keyLight.shadow.mapSize.width = 2048;
    keyLight.shadow.mapSize.height = 2048;
    keyLight.shadow.camera.near = 10;
    keyLight.shadow.camera.far = 450;
    const d = 140;
    keyLight.shadow.camera.left = -d;
    keyLight.shadow.camera.right = d;
    keyLight.shadow.camera.top = d;
    keyLight.shadow.camera.bottom = -d;
    keyLight.shadow.bias = -0.0005;
    scene.add(keyLight);

    const fillLight = new THREE.DirectionalLight(0xdbeafe, 0.55);
    fillLight.position.set(-90, 80, 90);
    scene.add(fillLight);

    const rimLight = new THREE.DirectionalLight(0xfde68a, 0.35);
    rimLight.position.set(0, 110, 55);
    scene.add(rimLight);

    // Virtual PEI Printer Bed (220 x 220 mm)
    const bedGroup = new THREE.Group();
    const bedGeo = new THREE.PlaneGeometry(240, 240);
    const bedMat = new THREE.MeshStandardMaterial({
      color: 0x131926,
      roughness: 0.85,
      metalness: 0.08,
    });
    const bedMesh = new THREE.Mesh(bedGeo, bedMat);
    bedMesh.receiveShadow = true;
    bedMesh.position.z = -0.05;
    bedGroup.add(bedMesh);

    const grid = new THREE.GridHelper(240, 24, 0x38bdf8, 0x1e293b);
    grid.rotation.x = Math.PI / 2;
    grid.position.z = 0.02;
    bedGroup.add(grid);

    scene.add(bedGroup);

    const contentGroup = new THREE.Group();
    scene.add(contentGroup);
    contentGroupRef.current = contentGroup;

    let animId = 0;
    const animate = () => {
      animId = requestAnimationFrame(animate);
      controls.update();
      renderer.render(scene, camera);
    };
    animate();

    const handleResize = () => {
      if (!container) return;
      const w = container.clientWidth || 800;
      const h = container.clientHeight || 600;
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    };
    window.addEventListener('resize', handleResize);

    return () => {
      cancelAnimationFrame(animId);
      window.removeEventListener('resize', handleResize);
      renderer.domElement.removeEventListener('webglcontextlost', handleContextLost);
      renderer.domElement.removeEventListener('webglcontextrestored', handleContextRestored);
      controls.dispose();
      bedGeo.dispose();
      bedMat.dispose();
      envRT.dispose();
      if (renderer.domElement.parentElement) {
        renderer.domElement.parentElement.removeChild(renderer.domElement);
      }
      renderer.dispose();
    };
  }, []);

  // Update 3D Scene meshes when topperResult, viewMode, or colors change
  useEffect(() => {
    const group = contentGroupRef.current;
    if (!group || !topperResult) return;

    // Dispose old meshes' materials in contentGroup
    while (group.children.length > 0) {
      const child = group.children[0];
      child.traverse((obj) => {
        if ((obj as THREE.Mesh).isMesh) {
          const mat = (obj as THREE.Mesh).material;
          if (Array.isArray(mat)) mat.forEach((m) => m.dispose());
          else mat?.dispose();
        }
      });
      group.remove(child);
    }

    const reliefCol = TOPPER_COLORS.find((c) => c.id === reliefColorId) || TOPPER_COLORS[0];
    const baseCol = TOPPER_COLORS.find((c) => c.id === baseColorId) || TOPPER_COLORS[4];

    const reliefMat = new THREE.MeshStandardMaterial({
      color: new THREE.Color(reliefCol.hex),
      roughness: reliefCol.roughness,
      metalness: reliefCol.metalness,
      side: THREE.DoubleSide,
      wireframe: wireframeMode,
    });

    const baseMat = new THREE.MeshStandardMaterial({
      color: new THREE.Color(baseCol.hex),
      roughness: baseCol.roughness,
      metalness: baseCol.metalness,
      side: THREE.DoubleSide,
      wireframe: wireframeMode,
    });

    const origMat = new THREE.MeshStandardMaterial({
      color: new THREE.Color('#94a3b8'),
      roughness: 0.45,
      metalness: 0.12,
      transparent: viewMode === 'compare',
      opacity: viewMode === 'compare' ? 0.65 : 1.0,
      side: THREE.DoubleSide,
      wireframe: wireframeMode,
    });

    const buildFlattenedGroup = (): THREE.Group => {
      const g = new THREE.Group();
      const reliefMesh = new THREE.Mesh(topperResult.reliefGeometry, reliefMat);
      reliefMesh.castShadow = true;
      reliefMesh.receiveShadow = true;
      g.add(reliefMesh);

      if (topperResult.backingGeometry) {
        const backMesh = new THREE.Mesh(topperResult.backingGeometry, baseMat);
        backMesh.castShadow = true;
        backMesh.receiveShadow = true;
        g.add(backMesh);
      }

      if (topperResult.pickGeometry) {
        const pickMesh = new THREE.Mesh(
          topperResult.pickGeometry,
          topperResult.backingGeometry ? baseMat : reliefMat
        );
        pickMesh.castShadow = true;
        pickMesh.receiveShadow = true;
        g.add(pickMesh);
      }
      return g;
    };

    if (viewMode === 'original') {
      const origMesh = new THREE.Mesh(topperResult.referenceGeometry, origMat);
      origMesh.castShadow = true;
      origMesh.receiveShadow = true;
      group.add(origMesh);
    } else if (viewMode === 'compare') {
      const spanX = Math.max(60, topperResult.estimation.totalWidthMm);
      const offset = spanX * 0.65 + 12;

      const origMesh = new THREE.Mesh(topperResult.referenceGeometry, origMat);
      origMesh.position.x = -offset;
      origMesh.castShadow = true;
      origMesh.receiveShadow = true;
      group.add(origMesh);

      const flatGroup = buildFlattenedGroup();
      flatGroup.position.x = offset;
      group.add(flatGroup);
    } else {
      const flatGroup = buildFlattenedGroup();
      group.add(flatGroup);
    }
  }, [topperResult, viewMode, wireframeMode, reliefColorId, baseColorId]);

  // Preset camera views
  const setCameraPreset = (preset: 'iso' | 'top' | 'side') => {
    const cam = cameraRef.current;
    const ctrl = controlsRef.current;
    if (!cam || !ctrl) return;
    ctrl.target.set(0, -10, 4);
    if (preset === 'iso') {
      cam.position.set(0, -145, 135);
    } else if (preset === 'top') {
      cam.position.set(0, -10, 210);
    } else {
      cam.position.set(165, -10, 32);
    }
    ctrl.update();
  };

  // Handle .STL / .3MF / .OBJ file parsing
  const processUploadedFile = async (file: File) => {
    setErrorMsg(null);
    setIsProcessing(true);

    try {
      const parsed = await parse3DModelFile(file);
      const sizeFormatted =
        file.size > 1024 * 1024
          ? `${(file.size / (1024 * 1024)).toFixed(2)} MB`
          : `${(file.size / 1024).toFixed(1)} KB`;

      const bestAxis = detectBestProjectionAxis(parsed.geometry);
      setConfig((p) => ({
        ...p,
        projectionAxis: bestAxis,
        rotationZDeg: 0,
      }));
      setUploadedFileInfo({
        name: file.name,
        format: parsed.format.toUpperCase(),
        sizeFormatted,
        triangles: parsed.faceCount,
        origDimensions: { ...parsed.dimensions },
      });
      setModelName(file.name.replace(/\.[^/.]+$/, ''));
      setIsCustomUpload(true);
      setRawGeometry(parsed.geometry);
    } catch (err: unknown) {
      const msg =
        err instanceof Error
          ? err.message
          : 'Não foi possível ler o arquivo 3D. Verifique se é um .STL, .3MF ou .OBJ válido.';
      setErrorMsg(msg);
    } finally {
      setIsProcessing(false);
    }
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      await processUploadedFile(file);
    }
    e.target.value = '';
  };

  const handleDragOver = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDraggingFile(true);
  };

  const handleDragLeave = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    if (e.currentTarget.contains(e.relatedTarget as Node)) return;
    setIsDraggingFile(false);
  };

  const handleDrop = async (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDraggingFile(false);

    const file = e.dataTransfer.files?.[0];
    if (!file) return;
    const ext = file.name.split('.').pop()?.toLowerCase();
    if (ext === 'stl' || ext === '3mf' || ext === 'obj') {
      await processUploadedFile(file);
    } else {
      setErrorMsg('Formato inválido. Envie um arquivo .STL, .3MF ou .OBJ.');
    }
  };

  const handleSelectSample = (key: TopperSampleKey, label: string) => {
    setErrorMsg(null);
    setActiveSample(key);
    setIsCustomUpload(false);
    setUploadedFileInfo(null);
    setModelName(label);
    setConfig((p) => ({
      ...p,
      projectionAxis: 'front_pos_z',
      rotationZDeg: 0,
    }));
    setRawGeometry(createTopperSampleModel(key));
  };

  // Quick Cake Topper Profiles
  const applyQuickProfile = (profile: 'classic' | 'slim' | 'medallion' | 'silhouette') => {
    if (profile === 'classic') {
      setConfig((p) => ({
        ...p,
        flattenMode: 'proportional',
        targetThicknessMm: 5.0,
        flatBackCutRatio: 0.35,
        reliefContrast: 1.0,
        backingMode: 'contour',
        backingThicknessMm: 1.6,
        backingMarginMm: 3.0,
        pickEnabled: true,
        pickThicknessMm: 2.2,
      }));
    } else if (profile === 'slim') {
      setConfig((p) => ({
        ...p,
        flattenMode: 'proportional',
        targetThicknessMm: 4.8,
        flatBackCutRatio: 0.45,
        reliefContrast: 1.0,
        backingMode: 'none',
        pickEnabled: true,
        pickThicknessMm: 2.4,
      }));
    } else if (profile === 'medallion') {
      setConfig((p) => ({
        ...p,
        flattenMode: 'proportional',
        targetThicknessMm: 4.5,
        flatBackCutRatio: 0.35,
        reliefContrast: 1.0,
        backingMode: 'circle',
        backingThicknessMm: 1.8,
        backingMarginMm: 4.5,
        pickEnabled: true,
        pickThicknessMm: 2.4,
      }));
    } else {
      setConfig((p) => ({
        ...p,
        flattenMode: 'flat_silhouette',
        targetThicknessMm: 2.8,
        backingMode: 'none',
        pickEnabled: true,
        pickThicknessMm: 2.8,
      }));
    }
  };

  // Export STL (single merged binary STL)
  const handleExportSTL = () => {
    if (!topperResult) return;
    setIsExporting(true);
    try {
      const exportGroup = new THREE.Group();
      const mat = new THREE.MeshBasicMaterial();
      exportGroup.add(new THREE.Mesh(topperResult.reliefGeometry, mat));
      if (topperResult.backingGeometry) {
        exportGroup.add(new THREE.Mesh(topperResult.backingGeometry, mat));
      }
      if (topperResult.pickGeometry) {
        exportGroup.add(new THREE.Mesh(topperResult.pickGeometry, mat));
      }
      const blob = exportObjectToSTL(exportGroup, true);
      mat.dispose();
      const safeName = modelName.replace(/[^a-zA-Z0-9_-]/g, '_');
      downloadBlob(blob, `Topo_Bolo_${safeName}_Achatado.stl`);
    } finally {
      setIsExporting(false);
    }
  };

  // Export 3MF (multi-object color-ready for Bambu Studio / PrusaSlicer / Cura)
  const handleExport3MF = async () => {
    if (!topperResult) return;
    setIsExporting(true);
    setErrorMsg(null);
    try {
      const reliefCol = TOPPER_COLORS.find((c) => c.id === reliefColorId) || TOPPER_COLORS[0];
      const baseCol = TOPPER_COLORS.find((c) => c.id === baseColorId) || TOPPER_COLORS[4];

      const parts: Export3MFPart[] = [
        {
          name: `${modelName}_Relevo_Achatado`,
          geometry: topperResult.reliefGeometry,
          colorHex: reliefCol.hex,
        },
      ];

      if (topperResult.backingGeometry) {
        parts.push({
          name: `${modelName}_Base_Contorno`,
          geometry: topperResult.backingGeometry,
          colorHex: baseCol.hex,
        });
      }

      if (topperResult.pickGeometry) {
        parts.push({
          name: `${modelName}_Haste_Bolo`,
          geometry: topperResult.pickGeometry,
          colorHex: topperResult.backingGeometry ? baseCol.hex : reliefCol.hex,
        });
      }

      const blob = await exportPartsTo3MF(parts);
      const safeName = modelName.replace(/[^a-zA-Z0-9_-]/g, '_');
      downloadBlob(blob, `Topo_Bolo_${safeName}_Achatado.3mf`);
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : 'Erro ao exportar .3MF.');
    } finally {
      setIsExporting(false);
    }
  };

  const est = topperResult?.estimation;
  const depthReductionPct =
    est && est.originalDepthMm > 0
      ? Math.max(0, Math.round((1 - est.totalDepthMm / est.originalDepthMm) * 100))
      : 0;

  return (
    <div
      onDragOver={handleDragOver}
      onDragLeave={handleDragLeave}
      onDrop={handleDrop}
      className="flex flex-col h-screen w-full bg-slate-950 text-slate-100 overflow-hidden font-sans relative"
    >
      {/* Drag & Drop Overlay */}
      {isDraggingFile && (
        <div className="absolute inset-4 bg-slate-950/92 z-50 flex flex-col items-center justify-center p-6 border-2 border-dashed border-amber-400 rounded-2xl pointer-events-none shadow-2xl">
          <div className="p-4 rounded-2xl bg-amber-500/15 border border-amber-400/40 mb-3">
            <FileUp className="w-10 h-10 text-amber-300" />
          </div>
          <h3 className="text-lg font-bold text-white mb-1">
            Solte seu arquivo .STL, .3MF ou .OBJ aqui
          </h3>
          <p className="text-xs text-slate-300 text-center max-w-md">
            O modelo 3D será achatado automaticamente para impressão de topo de bolo com fundo plano e haste opcional.
          </p>
        </div>
      )}

      {/* Top Header */}
      <header className="h-14 border-b border-slate-800 bg-slate-900 px-4 lg:px-6 flex items-center justify-between z-20 shrink-0">
        <div className="flex items-center gap-3">
          <button
            onClick={onBackToCutters}
            className="flex items-center gap-1.5 px-3 py-1.5 bg-slate-800 hover:bg-slate-700 text-slate-200 hover:text-white rounded-lg text-xs font-medium transition-colors cursor-pointer border border-slate-700"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Voltar aos Cortadores</span>
          </button>

          <div className="h-5 w-px bg-slate-800 hidden sm:block" />

          <div className="flex items-center gap-2">
            <Minimize2 className="w-4 h-4 text-amber-400" />
            <h1 className="text-sm sm:text-base font-bold tracking-tight text-slate-100">
              Achatar 3D · Topos de Bolo
            </h1>
          </div>
        </div>

        {/* View Switcher */}
        <div className="hidden md:flex items-center p-1 bg-slate-950 border border-slate-800 rounded-lg text-xs">
          <button
            onClick={() => setViewMode('flattened')}
            className={`px-3 py-1 rounded transition-colors cursor-pointer ${
              viewMode === 'flattened'
                ? 'bg-slate-800 text-amber-400 font-semibold'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            Topo Achatado
          </button>
          <button
            onClick={() => setViewMode('compare')}
            className={`px-3 py-1 rounded transition-colors cursor-pointer ${
              viewMode === 'compare'
                ? 'bg-slate-800 text-amber-400 font-semibold'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            Antes vs Depois
          </button>
          <button
            onClick={() => setViewMode('original')}
            className={`px-3 py-1 rounded transition-colors cursor-pointer ${
              viewMode === 'original'
                ? 'bg-slate-800 text-amber-400 font-semibold'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            Modelo Original
          </button>
        </div>

        {/* Export Actions */}
        <div className="flex items-center gap-2">
          <label className="flex items-center gap-1.5 px-3 py-1.5 bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-200 hover:text-amber-300 rounded-lg text-xs font-semibold transition-colors cursor-pointer">
            <Upload className="w-3.5 h-3.5 text-amber-400" />
            <span className="hidden sm:inline">Abrir STL / 3MF</span>
            <span className="sm:hidden">Abrir 3D</span>
            <input
              type="file"
              accept=".stl,.3mf,.obj"
              onChange={handleFileChange}
              className="hidden"
            />
          </label>

          <button
            onClick={handleExport3MF}
            disabled={!topperResult || isExporting}
            className="hidden sm:flex items-center gap-1.5 px-3 py-1.5 bg-slate-800 hover:bg-slate-700 border border-amber-500/40 text-amber-300 hover:text-amber-200 font-semibold text-xs rounded-lg transition-colors cursor-pointer disabled:opacity-50"
            title="Exporta .3MF com Base e Relevo separados para impressão multicolor"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Baixar .3MF</span>
          </button>

          <button
            onClick={handleExportSTL}
            disabled={!topperResult || isExporting}
            className="flex items-center gap-1.5 px-3.5 py-1.5 bg-gradient-to-r from-amber-500 to-amber-600 hover:from-amber-400 hover:to-amber-500 text-slate-950 font-bold text-xs rounded-lg shadow-md transition-all whitespace-nowrap cursor-pointer disabled:opacity-50"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Baixar .STL</span>
          </button>
        </div>
      </header>

      {/* Inline Error Banner */}
      {errorMsg && (
        <div className="bg-rose-950/90 border-b border-rose-500/40 px-4 py-2 flex items-center justify-between text-xs text-rose-200 z-30">
          <div className="flex items-center gap-2">
            <AlertCircle className="w-4 h-4 text-rose-400 shrink-0" />
            <span>{errorMsg}</span>
          </div>
          <button
            onClick={() => setErrorMsg(null)}
            className="p-1 text-rose-300 hover:text-white cursor-pointer"
            aria-label="Fechar aviso"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Main Split Workspace */}
      <div className="flex-1 flex flex-col lg:flex-row overflow-hidden relative">
        {/* Left/Center 3D Viewport */}
        <div className="flex-1 relative h-[48vh] lg:h-full bg-slate-950">
          {webglError ? (
            <div className="w-full h-full flex flex-col items-center justify-center p-6 text-center bg-slate-950">
              <AlertCircle className="w-10 h-10 text-amber-400 mb-3" />
              <h2 className="text-sm font-bold text-slate-100 mb-1">
                Visualizador 3D indisponível neste navegador
              </h2>
              <p className="text-xs text-slate-400 max-w-sm">
                O processamento de geometria continua ativo: você ainda pode ajustar os parâmetros à direita e baixar o arquivo .STL ou .3MF.
              </p>
            </div>
          ) : (
            <div ref={mountRef} className="w-full h-full cursor-grab active:cursor-grabbing" />
          )}

          {isProcessing && (
            <div className="absolute inset-0 bg-slate-950/80 flex flex-col items-center justify-center gap-3 z-20 pointer-events-none">
              <div className="w-8 h-8 border-2 border-amber-400 border-t-transparent rounded-full animate-spin" />
              <p className="text-xs font-medium text-amber-200">
                Processando malha 3D e achatamento...
              </p>
            </div>
          )}

          {/* Top-Left Camera & Upload Controls */}
          <div className="absolute top-3 left-3 flex flex-wrap items-center gap-2 z-10">
            <div className="flex items-center gap-1 bg-slate-900/95 border border-slate-800 rounded-lg p-1 text-[11px] shadow-lg">
              <Eye className="w-3.5 h-3.5 text-slate-400 ml-1 mr-0.5" />
              <button
                onClick={() => setCameraPreset('iso')}
                className="px-2 py-0.5 rounded hover:bg-slate-800 text-slate-200 cursor-pointer"
              >
                Perspectiva
              </button>
              <button
                onClick={() => setCameraPreset('top')}
                className="px-2 py-0.5 rounded hover:bg-slate-800 text-slate-200 cursor-pointer"
              >
                Topo (XY)
              </button>
              <button
                onClick={() => setCameraPreset('side')}
                className="px-2 py-0.5 rounded hover:bg-slate-800 text-slate-200 cursor-pointer"
              >
                Perfil (Espessura)
              </button>
            </div>

            <button
              onClick={() => setWireframeMode((v) => !v)}
              className={`flex items-center gap-1.5 px-2.5 py-1 rounded-lg border text-[11px] shadow-lg transition-colors cursor-pointer ${
                wireframeMode
                  ? 'bg-amber-500/20 border-amber-500 text-amber-300 font-semibold'
                  : 'bg-slate-900/95 border-slate-800 text-slate-300 hover:text-white'
              }`}
              title="Inspecionar triângulos da malha 3D"
            >
              <Box className="w-3.5 h-3.5" />
              <span>Malha</span>
            </button>

            {/* Mobile view switcher */}
            <div className="flex md:hidden items-center bg-slate-900/95 border border-slate-800 rounded-lg p-1 text-[11px]">
              <button
                onClick={() => setViewMode('flattened')}
                className={`px-2 py-0.5 rounded ${viewMode === 'flattened' ? 'bg-slate-800 text-amber-400 font-semibold' : 'text-slate-400'}`}
              >
                Achatado
              </button>
              <button
                onClick={() => setViewMode('compare')}
                className={`px-2 py-0.5 rounded ${viewMode === 'compare' ? 'bg-slate-800 text-amber-400 font-semibold' : 'text-slate-400'}`}
              >
                Comparar
              </button>
            </div>
          </div>

          {/* Bottom-Left Compact Telemetry Readout (unboxed clean tabular numbers) */}
          {est && (
            <div className="absolute bottom-3 left-3 right-3 sm:right-auto bg-slate-950/90 border border-slate-800 rounded-xl px-3.5 py-2.5 z-10 shadow-xl flex flex-wrap items-center gap-x-5 gap-y-1.5 text-xs">
              <div>
                <span className="text-[10px] uppercase tracking-wider text-slate-400 block">
                  Original (Z)
                </span>
                <span className="font-mono tabular-nums text-slate-300 font-medium">
                  {est.originalDepthMm} mm
                </span>
              </div>
              <div className="text-slate-600">→</div>
              <div>
                <span className="text-[10px] uppercase tracking-wider text-amber-400 block">
                  Topo Final (X × Y × Z)
                </span>
                <span className="font-mono tabular-nums text-white font-bold">
                  {est.totalWidthMm} × {est.totalHeightMm} × {est.totalDepthMm} mm
                </span>
              </div>
              {depthReductionPct > 0 && (
                <div className="text-emerald-400 font-mono tabular-nums text-[11px] font-semibold">
                  -{depthReductionPct}% espessura
                </div>
              )}
              {est.swapHeightMm !== null && (
                <div className="border-l border-slate-800 pl-4">
                  <span className="text-[10px] uppercase tracking-wider text-cyan-400 block">
                    Troca de Cor (Z)
                  </span>
                  <span className="font-mono tabular-nums text-cyan-300 font-semibold">
                    {est.swapHeightMm} mm
                  </span>
                </div>
              )}
            </div>
          )}

          {/* Bottom-Right Print Estimates */}
          {est && (
            <div className="absolute bottom-3 right-3 hidden xl:flex items-center gap-3 px-3 py-2 bg-slate-950/90 border border-slate-800 rounded-xl text-[11px] text-slate-300 font-mono tabular-nums shadow-xl z-10">
              <span className="flex items-center gap-1.5">
                <Scale className="w-3.5 h-3.5 text-amber-400" />
                {est.weightGrams}g ({est.filamentMeters}m)
              </span>
              <span className="text-slate-700">|</span>
              <span className="flex items-center gap-1.5">
                <Clock className="w-3.5 h-3.5 text-cyan-400" />
                ~{est.printTimeMinutes} min
              </span>
            </div>
          )}
        </div>

        {/* Right Controls Sidebar */}
        <aside className="w-full lg:w-[410px] bg-slate-900 border-t lg:border-t-0 lg:border-l border-slate-800 flex flex-col h-[52vh] lg:h-full z-10 shrink-0">
          <div className="px-4 py-3 border-b border-slate-800 flex items-center justify-between">
            <div>
              <h2 className="text-sm font-bold text-slate-100 flex items-center gap-1.5">
                <Sliders className="w-4 h-4 text-amber-400" />
                <span>Configurar Topo Achatado</span>
              </h2>
              <p className="text-[11px] text-slate-400">
                Suba .STL ou .3MF e achate para impressão plana na mesa
              </p>
            </div>
          </div>

          <div className="flex-1 overflow-y-auto p-4 space-y-4 text-xs">
            {/* 1. Upload .STL / .3MF */}
            <div className="space-y-2">
              {isCustomUpload && uploadedFileInfo ? (
                <div className="p-3 bg-slate-950 border border-amber-500/40 rounded-xl space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 min-w-0">
                      <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                      <div className="min-w-0">
                        <p className="font-bold text-slate-100 truncate">{uploadedFileInfo.name}</p>
                        <p className="text-[10px] text-amber-300 font-mono tabular-nums">
                          {uploadedFileInfo.format} · {uploadedFileInfo.sizeFormatted} ·{' '}
                          {uploadedFileInfo.triangles.toLocaleString()} faces
                        </p>
                      </div>
                    </div>
                    <label className="px-2.5 py-1 bg-slate-800 hover:bg-slate-700 text-amber-300 rounded text-[11px] font-medium border border-slate-700 cursor-pointer shrink-0">
                      Trocar
                      <input
                        type="file"
                        accept=".stl,.3mf,.obj"
                        onChange={handleFileChange}
                        className="hidden"
                      />
                    </label>
                  </div>
                </div>
              ) : (
                <label className="group block p-3.5 bg-slate-950 border-2 border-dashed border-amber-500/40 hover:border-amber-400 rounded-xl cursor-pointer transition-colors">
                  <div className="flex items-center gap-3">
                    <div className="p-2.5 rounded-lg bg-amber-500/15 text-amber-400 shrink-0">
                      <Upload className="w-5 h-5" />
                    </div>
                    <div>
                      <p className="font-bold text-slate-100">
                        Enviar arquivo <span className="text-amber-400 font-mono">.STL</span> ou{' '}
                        <span className="text-amber-400 font-mono">.3MF</span>
                      </p>
                      <p className="text-[11px] text-slate-400 mt-0.5">
                        Ou arraste seu modelo 3D para achatar na hora
                      </p>
                    </div>
                  </div>
                  <input
                    type="file"
                    accept=".stl,.3mf,.obj"
                    onChange={handleFileChange}
                    className="hidden"
                  />
                </label>
              )}

              {/* Built-in 3D Samples */}
              <div className="flex items-center gap-1.5 overflow-x-auto scrollbar-none pb-0.5">
                <span className="text-[10px] text-slate-400 shrink-0">Exemplos 3D:</span>
                {(
                  [
                    { key: 'crown', label: 'Coroa' },
                    { key: 'bear', label: 'Ursinho' },
                    { key: 'star', label: 'Estrela' },
                    { key: 'heart', label: 'Coração' },
                    { key: 'trophy', label: 'Troféu' },
                  ] as const
                ).map((s) => (
                  <button
                    key={s.key}
                    onClick={() => handleSelectSample(s.key, s.label)}
                    className={`px-2.5 py-1 rounded-md border text-[11px] shrink-0 cursor-pointer transition-colors ${
                      !isCustomUpload && activeSample === s.key
                        ? 'bg-amber-500/15 border-amber-500 text-amber-300 font-semibold'
                        : 'bg-slate-950 border-slate-800 text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    {s.label}
                  </button>
                ))}
              </div>
            </div>

            {/* 2. Quick Profiles */}
            <div className="space-y-1.5">
              <label className="font-semibold text-slate-200 flex items-center gap-1.5">
                <Wand2 className="w-3.5 h-3.5 text-amber-400" />
                <span>Perfis Rápidos de Topo de Bolo:</span>
              </label>
              <div className="grid grid-cols-2 gap-1.5">
                <button
                  onClick={() => applyQuickProfile('classic')}
                  className="p-2 rounded-lg border border-slate-800 bg-slate-950 hover:border-amber-500/50 text-left cursor-pointer transition-colors"
                >
                  <div className="font-semibold text-slate-100">Contorno + Palito</div>
                  <div className="text-[10px] text-slate-400">Placa 2 cores super resistente</div>
                </button>
                <button
                  onClick={() => applyQuickProfile('slim')}
                  className="p-2 rounded-lg border border-slate-800 bg-slate-950 hover:border-amber-500/50 text-left cursor-pointer transition-colors"
                >
                  <div className="font-semibold text-slate-100">Relevo Puro Fino</div>
                  <div className="text-[10px] text-slate-400">Sem placa de fundo, verso liso</div>
                </button>
                <button
                  onClick={() => applyQuickProfile('medallion')}
                  className="p-2 rounded-lg border border-slate-800 bg-slate-950 hover:border-amber-500/50 text-left cursor-pointer transition-colors"
                >
                  <div className="font-semibold text-slate-100">Medalhão Redondo</div>
                  <div className="text-[10px] text-slate-400">Disco de apoio para festas</div>
                </button>
                <button
                  onClick={() => applyQuickProfile('silhouette')}
                  className="p-2 rounded-lg border border-slate-800 bg-slate-950 hover:border-amber-500/50 text-left cursor-pointer transition-colors"
                >
                  <div className="font-semibold text-slate-100">Silhueta 100% Plana</div>
                  <div className="text-[10px] text-slate-400">Recorte liso sem relevo</div>
                </button>
              </div>
            </div>

            {/* 3. Orientation & Scale */}
            <div className="p-3 bg-slate-950 border border-slate-800 rounded-xl space-y-3">
              <div className="flex items-center justify-between">
                <span className="font-semibold text-slate-200">Face Frontal (Lado para Cima)</span>
                <div className="flex items-center gap-1">
                  <button
                    onClick={() =>
                      setConfig((p) => ({ ...p, rotationZDeg: (p.rotationZDeg + 90) % 360 }))
                    }
                    className="px-2 py-1 rounded bg-slate-900 hover:bg-slate-800 border border-slate-800 text-[11px] text-slate-300 flex items-center gap-1 cursor-pointer"
                    title="Girar 90 graus no plano da mesa"
                  >
                    <RotateCw className="w-3 h-3 text-amber-400" />
                    <span>{config.rotationZDeg}°</span>
                  </button>
                  <button
                    onClick={() => setConfig((p) => ({ ...p, mirrorX: !p.mirrorX }))}
                    className={`p-1.5 rounded border cursor-pointer ${
                      config.mirrorX
                        ? 'bg-amber-500/20 border-amber-500 text-amber-300'
                        : 'bg-slate-900 border-slate-800 text-slate-400 hover:text-slate-200'
                    }`}
                    title="Espelhar horizontalmente"
                  >
                    <FlipHorizontal2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-3 gap-1.5">
                {(
                  [
                    { id: 'standing_neg_y', label: 'De Pé (-Y)' },
                    { id: 'standing_pos_y', label: 'De Pé (+Y)' },
                    { id: 'front_pos_z', label: 'Frente (+Z)' },
                    { id: 'back_neg_z', label: 'Costas (-Z)' },
                    { id: 'right_pos_x', label: 'Direita (+X)' },
                    { id: 'left_neg_x', label: 'Esquerda (-X)' },
                  ] as Array<{ id: ProjectionAxis; label: string }>
                ).map((ax) => (
                  <button
                    key={ax.id}
                    onClick={() => setConfig((p) => ({ ...p, projectionAxis: ax.id }))}
                    className={`py-1 px-2 rounded border text-[11px] cursor-pointer transition-colors ${
                      config.projectionAxis === ax.id
                        ? 'bg-amber-500/20 border-amber-500 text-amber-300 font-semibold'
                        : 'bg-slate-900 border-slate-800 text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    {ax.label}
                  </button>
                ))}
              </div>

              {/* Target Size XY */}
              <div>
                <div className="flex items-center justify-between mb-1">
                  <span className="text-slate-300">Tamanho do Topo (Largura/Altura máx.)</span>
                  <span className="font-mono tabular-nums text-amber-400 font-bold">
                    {config.scaleMode === 'original_xy' ? '1:1 CAD' : `${config.targetSizeMm} mm`}
                  </span>
                </div>
                <input
                  type="range"
                  min="40"
                  max="180"
                  step="5"
                  value={config.targetSizeMm}
                  onChange={(e) =>
                    setConfig((p) => ({
                      ...p,
                      scaleMode: 'fit_max_xy',
                      targetSizeMm: Number(e.target.value),
                    }))
                  }
                  className="w-full accent-amber-500 cursor-pointer"
                />
                <div className="flex items-center justify-between gap-1 pt-1">
                  {[60, 80, 95, 120, 150].map((sz) => (
                    <button
                      key={sz}
                      onClick={() =>
                        setConfig((p) => ({ ...p, scaleMode: 'fit_max_xy', targetSizeMm: sz }))
                      }
                      className={`flex-1 py-0.5 rounded text-[10px] font-mono cursor-pointer ${
                        config.scaleMode !== 'original_xy' && config.targetSizeMm === sz
                          ? 'bg-amber-500 text-slate-950 font-bold'
                          : 'bg-slate-900 text-slate-400 hover:text-slate-200'
                      }`}
                    >
                      {sz}mm
                    </button>
                  ))}
                  <button
                    onClick={() => setConfig((p) => ({ ...p, scaleMode: 'original_xy' }))}
                    className={`px-2 py-0.5 rounded text-[10px] font-mono cursor-pointer ${
                      config.scaleMode === 'original_xy'
                        ? 'bg-amber-500 text-slate-950 font-bold'
                        : 'bg-slate-900 text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    1:1
                  </button>
                </div>
              </div>
            </div>

            {/* 4. Flattening Strategy & Thickness */}
            <div className="p-3 bg-slate-950 border border-slate-800 rounded-xl space-y-3">
              <div className="font-semibold text-amber-300 flex items-center gap-1.5">
                <Layers className="w-3.5 h-3.5" />
                <span>Modo e Espessura do Achatamento</span>
              </div>

              <div className="grid grid-cols-3 gap-1.5">
                {(
                  [
                    { id: 'proportional', label: 'Fiel à Malha' },
                    { id: 'bas_relief', label: 'Alto-Relevo 2.5D' },
                    { id: 'flat_silhouette', label: 'Silhueta Plana' },
                  ] as Array<{ id: FlattenMode; label: string }>
                ).map((m) => (
                  <button
                    key={m.id}
                    onClick={() => setConfig((p) => ({ ...p, flattenMode: m.id }))}
                    className={`py-1.5 px-1.5 rounded-lg border text-[11px] leading-tight cursor-pointer transition-colors ${
                      config.flattenMode === m.id
                        ? 'bg-amber-500/20 border-amber-500 text-amber-200 font-semibold'
                        : 'bg-slate-900 border-slate-800 text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    {m.label}
                  </button>
                ))}
              </div>
              <p className="text-[10px] text-slate-400 leading-snug">
                {config.flattenMode === 'proportional'
                  ? 'Mantém 100% dos triângulos e detalhes originais do STL/3MF sem pixelização, com opção de corte plano traseiro.'
                  : config.flattenMode === 'bas_relief'
                    ? 'Projeção 2.5D em alta resolução com verso 100% fechado e sem suportes.'
                    : 'Recorte plano uniforme a partir do contorno da peça.'}
              </p>

              <div>
                <div className="flex items-center justify-between mb-1">
                  <span className="text-slate-300">Espessura Final (Z)</span>
                  <span className="font-mono tabular-nums text-amber-400 font-bold">
                    {config.targetThicknessMm.toFixed(1)} mm
                  </span>
                </div>
                <input
                  type="range"
                  min="1.8"
                  max="15.0"
                  step="0.2"
                  value={config.targetThicknessMm}
                  onChange={(e) =>
                    setConfig((p) => ({ ...p, targetThicknessMm: Number(e.target.value) }))
                  }
                  className="w-full accent-amber-500 cursor-pointer"
                />
                <span className="text-[10px] text-slate-500 block">
                  4.0 a 7.0 mm preserva proporções e nitidez com peso leve para o bolo.
                </span>
              </div>

              {config.flattenMode === 'proportional' && (
                <div>
                  <div className="flex items-center justify-between mb-1">
                    <span className="text-slate-300">Corte Plano Traseiro (Verso Liso)</span>
                    <span className="font-mono tabular-nums text-amber-400 font-semibold">
                      {Math.round(config.flatBackCutRatio * 100)}%
                    </span>
                  </div>
                  <input
                    type="range"
                    min="0"
                    max="0.65"
                    step="0.05"
                    value={config.flatBackCutRatio}
                    onChange={(e) =>
                      setConfig((p) => ({ ...p, flatBackCutRatio: Number(e.target.value) }))
                    }
                    className="w-full accent-amber-500 cursor-pointer"
                  />
                  <span className="text-[10px] text-slate-500 block">
                    0% mantém a malha inteira achatada; 35–50% fatia as costas para colar reto na mesa.
                  </span>
                </div>
              )}

              {config.flattenMode !== 'flat_silhouette' && (
                <div>
                  <div className="flex items-center justify-between mb-1">
                    <span className="text-slate-300">Curva de Profundidade</span>
                    <span className="font-mono tabular-nums text-amber-400 font-semibold">
                      {config.reliefContrast.toFixed(2)}×{Math.abs(config.reliefContrast - 1) < 0.03 ? ' (Linear)' : ''}
                    </span>
                  </div>
                  <input
                    type="range"
                    min="0.6"
                    max="1.6"
                    step="0.05"
                    value={config.reliefContrast}
                    onChange={(e) =>
                      setConfig((p) => ({ ...p, reliefContrast: Number(e.target.value) }))
                    }
                    className="w-full accent-amber-500 cursor-pointer"
                  />
                </div>
              )}
            </div>

            {/* 5. Backing Plate (Base de Contorno / 2 Cores) */}
            <div className="p-3 bg-slate-950 border border-slate-800 rounded-xl space-y-3">
              <div className="flex items-center justify-between">
                <span className="font-semibold text-cyan-300 flex items-center gap-1.5">
                  <Sparkles className="w-3.5 h-3.5" />
                  <span>Base / Placa de Apoio (2 Cores)</span>
                </span>
              </div>

              <div className="grid grid-cols-4 gap-1.5">
                {(
                  [
                    { id: 'none', label: 'Sem Base' },
                    { id: 'contour', label: 'Contorno' },
                    { id: 'circle', label: 'Redonda' },
                    { id: 'rounded_rect', label: 'Placa' },
                  ] as Array<{ id: BackingMode; label: string }>
                ).map((b) => (
                  <button
                    key={b.id}
                    onClick={() => setConfig((p) => ({ ...p, backingMode: b.id }))}
                    className={`py-1.5 px-1 rounded-lg border text-[11px] cursor-pointer transition-colors ${
                      config.backingMode === b.id
                        ? 'bg-cyan-500/20 border-cyan-500 text-cyan-200 font-semibold'
                        : 'bg-slate-900 border-slate-800 text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    {b.label}
                  </button>
                ))}
              </div>

              {config.backingMode !== 'none' && (
                <div className="space-y-2.5 pt-1">
                  <div>
                    <div className="flex items-center justify-between mb-1">
                      <span className="text-slate-300">Espessura da Base</span>
                      <span className="font-mono tabular-nums text-cyan-400 font-semibold">
                        {config.backingThicknessMm.toFixed(1)} mm
                      </span>
                    </div>
                    <input
                      type="range"
                      min="1.0"
                      max="3.6"
                      step="0.2"
                      value={config.backingThicknessMm}
                      onChange={(e) =>
                        setConfig((p) => ({ ...p, backingThicknessMm: Number(e.target.value) }))
                      }
                      className="w-full accent-cyan-500 cursor-pointer"
                    />
                  </div>

                  <div>
                    <div className="flex items-center justify-between mb-1">
                      <span className="text-slate-300">Margem / Borda do Contorno</span>
                      <span className="font-mono tabular-nums text-cyan-400 font-semibold">
                        {config.backingMarginMm.toFixed(1)} mm
                      </span>
                    </div>
                    <input
                      type="range"
                      min="1.0"
                      max="9.0"
                      step="0.5"
                      value={config.backingMarginMm}
                      onChange={(e) =>
                        setConfig((p) => ({ ...p, backingMarginMm: Number(e.target.value) }))
                      }
                      className="w-full accent-cyan-500 cursor-pointer"
                    />
                  </div>
                </div>
              )}
            </div>

            {/* 6. Cake Topper Pick / Stick ("Haste / Palito para Bolo") */}
            <div className="p-3 bg-slate-950 border border-slate-800 rounded-xl space-y-3">
              <div className="flex items-center justify-between">
                <div>
                  <span className="font-semibold text-slate-100 block">
                    Haste / Palito para Encaixar no Bolo
                  </span>
                  <span className="text-[10px] text-slate-400">
                    Impresso junto na mesma peça com ponta chanfrada
                  </span>
                </div>
                <input
                  type="checkbox"
                  checked={config.pickEnabled}
                  onChange={(e) => setConfig((p) => ({ ...p, pickEnabled: e.target.checked }))}
                  className="w-4 h-4 accent-amber-500 rounded cursor-pointer"
                />
              </div>

              {config.pickEnabled && (
                <div className="space-y-2.5 pt-1 border-t border-slate-800/80">
                  <div className="flex items-center justify-between">
                    <span className="text-slate-300">Quantidade de Hastes</span>
                    <div className="flex gap-1">
                      {([1, 2] as const).map((cnt) => (
                        <button
                          key={cnt}
                          onClick={() => setConfig((p) => ({ ...p, pickCount: cnt }))}
                          className={`px-3 py-1 rounded border text-[11px] cursor-pointer ${
                            config.pickCount === cnt
                              ? 'bg-amber-500/20 border-amber-500 text-amber-300 font-semibold'
                              : 'bg-slate-900 border-slate-800 text-slate-400'
                          }`}
                        >
                          {cnt === 1 ? '1 Central' : '2 Paralelas'}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div>
                    <div className="flex items-center justify-between mb-1">
                      <span className="text-slate-300">Comprimento do Palito</span>
                      <span className="font-mono tabular-nums text-amber-400 font-semibold">
                        {config.pickLengthMm} mm
                      </span>
                    </div>
                    <input
                      type="range"
                      min="25"
                      max="110"
                      step="5"
                      value={config.pickLengthMm}
                      onChange={(e) =>
                        setConfig((p) => ({ ...p, pickLengthMm: Number(e.target.value) }))
                      }
                      className="w-full accent-amber-500 cursor-pointer"
                    />
                  </div>

                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <div className="flex items-center justify-between mb-1">
                        <span className="text-slate-300">Largura</span>
                        <span className="font-mono tabular-nums text-amber-400">
                          {config.pickWidthMm}mm
                        </span>
                      </div>
                      <input
                        type="range"
                        min="5"
                        max="14"
                        step="1"
                        value={config.pickWidthMm}
                        onChange={(e) =>
                          setConfig((p) => ({ ...p, pickWidthMm: Number(e.target.value) }))
                        }
                        className="w-full accent-amber-500 cursor-pointer"
                      />
                    </div>
                    <div>
                      <div className="flex items-center justify-between mb-1">
                        <span className="text-slate-300">Espessura</span>
                        <span className="font-mono tabular-nums text-amber-400">
                          {config.pickThicknessMm.toFixed(1)}mm
                        </span>
                      </div>
                      <input
                        type="range"
                        min="1.4"
                        max="3.6"
                        step="0.2"
                        value={config.pickThicknessMm}
                        onChange={(e) =>
                          setConfig((p) => ({ ...p, pickThicknessMm: Number(e.target.value) }))
                        }
                        className="w-full accent-amber-500 cursor-pointer"
                      />
                    </div>
                  </div>

                  <div>
                    <div className="flex items-center justify-between mb-1">
                      <span className="text-slate-300">Deslocamento Horizontal (X)</span>
                      <span className="font-mono tabular-nums text-amber-400">
                        {config.pickOffsetXMm > 0 ? `+${config.pickOffsetXMm}` : config.pickOffsetXMm} mm
                      </span>
                    </div>
                    <input
                      type="range"
                      min="-35"
                      max="35"
                      step="1"
                      value={config.pickOffsetXMm}
                      onChange={(e) =>
                        setConfig((p) => ({ ...p, pickOffsetXMm: Number(e.target.value) }))
                      }
                      className="w-full accent-amber-500 cursor-pointer"
                    />
                  </div>
                </div>
              )}
            </div>

            {/* 7. Filament Preview Colors */}
            <div className="p-3 bg-slate-950 border border-slate-800 rounded-xl space-y-2.5">
              <div className="font-semibold text-slate-200 flex items-center gap-1.5">
                <Palette className="w-3.5 h-3.5 text-amber-400" />
                <span>Simulação de Cores de Filamento</span>
              </div>

              <div className="space-y-1.5">
                <span className="text-[11px] text-slate-400 block">Cor do Relevo Superior:</span>
                <div className="flex flex-wrap gap-1.5">
                  {TOPPER_COLORS.map((c) => (
                    <button
                      key={c.id}
                      onClick={() => setReliefColorId(c.id)}
                      title={c.name}
                      className={`w-6 h-6 rounded-full border-2 cursor-pointer transition-transform ${
                        reliefColorId === c.id
                          ? 'border-white scale-110'
                          : 'border-slate-700 hover:scale-105'
                      }`}
                      style={{ backgroundColor: c.hex }}
                    />
                  ))}
                </div>
              </div>

              {config.backingMode !== 'none' && (
                <div className="space-y-1.5 pt-1">
                  <span className="text-[11px] text-slate-400 block">
                    Cor da Base / Haste (Camada 0 até {config.backingThicknessMm.toFixed(1)}mm):
                  </span>
                  <div className="flex flex-wrap gap-1.5">
                    {TOPPER_COLORS.map((c) => (
                      <button
                        key={c.id}
                        onClick={() => setBaseColorId(c.id)}
                        title={c.name}
                        className={`w-6 h-6 rounded-full border-2 cursor-pointer transition-transform ${
                          baseColorId === c.id
                            ? 'border-cyan-400 scale-110'
                            : 'border-slate-700 hover:scale-105'
                        }`}
                        style={{ backgroundColor: c.hex }}
                      />
                    ))}
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* Sticky Export Footer */}
          <div className="p-3.5 border-t border-slate-800 bg-slate-950 flex gap-2">
            <button
              onClick={handleExportSTL}
              disabled={!topperResult || isExporting}
              className="flex-1 py-2.5 bg-gradient-to-r from-amber-500 to-amber-600 hover:from-amber-400 hover:to-amber-500 text-slate-950 font-bold text-xs rounded-xl shadow-lg flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
            >
              <Download className="w-4 h-4" />
              <span>Exportar .STL</span>
            </button>
            <button
              onClick={handleExport3MF}
              disabled={!topperResult || isExporting}
              className="flex-1 py-2.5 bg-slate-800 hover:bg-slate-700 border border-amber-500/40 text-amber-300 font-bold text-xs rounded-xl flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
            >
              <Download className="w-4 h-4" />
              <span>Exportar .3MF</span>
            </button>
          </div>
        </aside>
      </div>
    </div>
  );
};
