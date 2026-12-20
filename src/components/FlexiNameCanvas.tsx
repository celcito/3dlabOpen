import { useEffect, useState } from 'react';
import { Canvas, useThree } from '@react-three/fiber';
import { Grid, OrbitControls, Text } from '@react-three/drei';
import * as THREE from 'three';
import { Loader2, Ruler } from 'lucide-react';
import type { FlexiNameConfig, GeneratedFlexiName, Model3DDimensions } from '../types/flexiName';
import { generateFlexiNameModel } from '../lib/flexiName/geometry';
import { ViewportDimensions } from './ViewportDimensions';

interface FlexiNameCanvasProps {
  config: FlexiNameConfig;
  dimensions: Model3DDimensions;
  onDimensionsChange: (dims: Model3DDimensions) => void;
}

/** Prévia 3D do nome articulado: mesma luz, mesma mesa e mesmas cores do chaveiro. */
export function FlexiNameCanvas({
  config,
  dimensions,
  onDimensionsChange,
}: FlexiNameCanvasProps) {
  const [model, setModel] = useState<GeneratedFlexiName | null>(null);
  const [isGenerating, setIsGenerating] = useState(false);
  const [error, setError] = useState('');
  const [showDimensions, setShowDimensions] = useState(true);

  useEffect(() => {
    let cancelled = false;
    setIsGenerating(true);
    const timeout = setTimeout(async () => {
      try {
        const next = await generateFlexiNameModel(config);
        if (cancelled) {
          disposeModel(next);
          return;
        }
        setModel((previous) => {
          if (previous) disposeModel(previous);
          return next;
        });
        onDimensionsChange(next.dimensions);
        setError('');
      } catch (err) {
        if (cancelled) return;
        console.error('Erro ao gerar o chaveiro flexi:', err);
        setError(err instanceof Error ? err.message : 'Falha ao gerar o modelo.');
      } finally {
        if (!cancelled) setIsGenerating(false);
      }
    }, 40);

    return () => {
      cancelled = true;
      clearTimeout(timeout);
    };
  }, [config, onDimensionsChange]);

  return (
    <div className="relative w-full h-full bg-[var(--workbench-viewport)] overflow-hidden select-none">
      <Canvas
        shadows
        dpr={[1, 2]}
        camera={{ position: [0, 90, 110], fov: 42, near: 0.1, far: 2000 }}
      >
        <color attach="background" args={['#F3F4EE']} />
        <hemisphereLight args={['#ffffff', '#e5e7eb', 1.3]} />
        <directionalLight
          position={[60, 90, 70]}
          intensity={2.2}
          castShadow
          shadow-mapSize-width={2048}
          shadow-mapSize-height={2048}
          shadow-bias={-0.0001}
        />
        <directionalLight position={[-60, 40, -50]} intensity={1.2} color="#fef08a" />
        <Grid
          args={[160, 32]}
          cellColor="#d1d5db"
          sectionColor="#94a3b8"
          position={[0, -0.1, 0]}
          infiniteGrid
          fadeDistance={320}
        />
        <OrbitControls makeDefault enableDamping dampingFactor={0.08} />
        {/* Aquece a fonte do troika no primeiro mount: sem isto o <Text> dos
            rótulos suspende o Suspense da página e esconde a UI depois de pronta. */}
        <Text position={[0, -1000, 0]} fontSize={0.01} color="#000000">
          0
        </Text>
        <CameraFit
          dimX={dimensions.dimX}
          dimY={dimensions.dimY}
          dimZ={dimensions.dimZ}
        />

        {model && (
          <group rotation={[-Math.PI / 2, 0, 0]}>
            {model.links.map((link) => (
              <group key={link.name}>
                <mesh geometry={link.block} castShadow receiveShadow>
                  <meshStandardMaterial color={config.baseColor} roughness={0.35} metalness={0.08} />
                </mesh>
                {link.relief.map((layer) => (
                  <mesh key={layer.name} geometry={layer.geometry} castShadow receiveShadow>
                    <meshStandardMaterial
                      color={layer.color}
                      roughness={0.28}
                      metalness={0.12}
                    />
                  </mesh>
                ))}
              </group>
            ))}
          </group>
        )}
        {model && showDimensions && (
          <DimensionsOverlay
            dimX={dimensions.dimX}
            dimY={dimensions.dimY}
            dimZ={dimensions.dimZ}
          />
        )}
      </Canvas>

      <div className="absolute top-6 left-6 pointer-events-none">
        <div className="bg-white/80 backdrop-blur-md border border-[var(--surface-container-high)] p-4 rounded-xl space-y-1">
          <div className="flex items-center gap-2">
            <div className="w-2 h-2 rounded-full bg-[#632CE5] animate-pulse" />
            <span className="text-[10px] font-black text-[var(--workbench-text)] uppercase tracking-widest">
              Nome articulado
            </span>
          </div>
          <div className="text-[16px] font-black text-[var(--workbench-text)] uppercase tracking-tighter">
            {config.text.replace(/\s+/g, '') || 'Sem letras'}
          </div>
        </div>
      </div>

      <button
        onClick={() => setShowDimensions(!showDimensions)}
        className={`absolute top-6 right-6 z-10 p-2 rounded-lg border backdrop-blur-md transition-colors ${
          showDimensions
            ? 'bg-[#632CE5]/10 text-[#632CE5] border-[#632CE5]/30'
            : 'bg-white/90 text-zinc-400 border-[var(--surface-container-high)] hover:text-zinc-600'
        }`}
        title="Dimensões"
      >
        <Ruler className="w-3.5 h-3.5" />
      </button>

      {isGenerating && (
        <div className="absolute top-6 right-16 flex items-center gap-2 px-3 py-1.5 rounded-full bg-white/90 backdrop-blur-md border border-[var(--surface-container-high)] text-[10px] font-black uppercase tracking-widest text-zinc-500">
          <Loader2 className="w-3.5 h-3.5 animate-spin" /> A recalcular
        </div>
      )}

      {error && !isGenerating && (
        <div className="absolute bottom-6 left-6 px-3 py-2 rounded-xl bg-red-50 border border-red-200 text-[10px] font-bold text-red-600">
          {error}
        </div>
      )}

      <div className="absolute bottom-5 right-5 hidden sm:block">
        <ViewportDimensions dimX={dimensions.dimX} dimY={dimensions.dimY} dimZ={dimensions.dimZ} />
      </div>
    </div>
  );
}

/** Barras e rótulos de medida junto à peça, no mesmo estilo do Cake Topper. */
function DimensionsOverlay({ dimX, dimY, dimZ }: { dimX: number; dimY: number; dimZ: number }) {
  const color = '#632CE5';
  const halfX = dimX / 2;
  const halfY = dimY / 2;
  const fmt = (value: number) => {
    const text = value.toFixed(1);
    return text.endsWith('.0') ? text.slice(0, -2) : text;
  };
  return (
    <group>
      {/* Comprimento (X) — à frente da peça */}
      <mesh position={[0, 0.4, halfY + 3.5]}>
        <boxGeometry args={[dimX, 0.5, 0.5]} />
        <meshBasicMaterial color={color} />
      </mesh>
      <Text
        position={[0, 0.4, halfY + 7.5]}
        rotation={[-Math.PI / 2, 0, 0]}
        fontSize={4}
        color={color}
        anchorX="center"
        anchorY="middle"
      >
        {`${fmt(dimX)} mm`}
      </Text>
      {/* Altura (Y) — à direita da peça */}
      <mesh position={[halfX + 3.5, 0.4, 0]}>
        <boxGeometry args={[0.5, 0.5, dimY]} />
        <meshBasicMaterial color={color} />
      </mesh>
      <group position={[halfX + 7.5, 0.4, 0]} rotation={[0, -Math.PI / 2, 0]}>
        <Text
          rotation={[-Math.PI / 2, 0, 0]}
          fontSize={4}
          color={color}
          anchorX="center"
          anchorY="middle"
        >
          {`${fmt(dimY)} mm`}
        </Text>
      </group>
      {/* Profundidade (Z) — à esquerda da peça; o Z do modelo está em Y de cena */}
      <mesh position={[-halfX - 3.5, dimZ / 2, 0]}>
        <boxGeometry args={[0.5, dimZ, 0.5]} />
        <meshBasicMaterial color={color} />
      </mesh>
      <Text
        position={[-halfX - 7.5, Math.max(dimZ / 2, 7.5), 0.05]}
        rotation={[0, 0, -Math.PI / 2]}
        fontSize={4}
        color={color}
        anchorX="center"
        anchorY="middle"
      >
        {`${fmt(dimZ)} mm`}
      </Text>
    </group>
  );
}

/** Afasta a câmara o suficiente para o nome todo caber no ecrã. */
function CameraFit({ dimX, dimY, dimZ }: { dimX: number; dimY: number; dimZ: number }) {
  const camera = useThree((state) => state.camera);
  const controls = useThree((state) => state.controls) as
    | { target: THREE.Vector3; update: () => void }
    | null;

  useEffect(() => {
    if (!(camera instanceof THREE.PerspectiveCamera)) return;
    const span = Math.max(20, dimX * 1.25, dimY * 1.4);
    const distance = (span / (2 * Math.tan((camera.fov * Math.PI) / 360))) * 1.15;
    camera.position.set(distance * 0.15, distance * 0.85, distance * 0.9);
    camera.near = 0.1;
    camera.far = distance * 12;
    camera.updateProjectionMatrix();
    if (controls) {
      controls.target.set(0, Math.max(2, dimZ / 2), 0);
      controls.update();
    }
  }, [camera, controls, dimX, dimY, dimZ]);

  return null;
}

function disposeModel(model: GeneratedFlexiName): void {
  for (const link of model.links) {
    link.block.dispose();
    for (const layer of link.relief) layer.geometry.dispose();
  }
}
