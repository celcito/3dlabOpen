import { useCallback, useEffect, useMemo, useState } from 'react';
import { Canvas } from '@react-three/fiber';
import { Center, Grid, OrbitControls } from '@react-three/drei';
import * as THREE from 'three';
import type { Font } from 'three/examples/jsm/loaders/FontLoader.js';
import { Download, KeyRound, Link as LinkIcon, Loader2, Type, Waves } from 'lucide-react';
import type { Model3DDimensions } from '../types/flexiName';
import type { FlexiNameConfig } from '../types/flexiName';
import {
  generateFlexiNameModel,
  loadFlexiNameFont,
  makeBarGeometry,
  planFlexiLinks,
  type FlexiLinkPlan,
} from '../lib/flexiName/geometry';
import { barHeightMm, linkTabMm } from '../lib/flexiName/layout';
import { exportToBinarySTL, downloadBlob } from '../lib/pencilTopper/stlExporter';
import { toastExportError } from '@/lib/toast';

const DEFAULT_CONFIG: FlexiNameConfig = {
  text: 'Nome',
  letterHeight: 18,
  bodyThickness: 4,
  jointGap: 0.5,
  pinDiameter: 3.2,
  loopEnabled: true,
  loopHoleDiameter: 5,
  loopWallThickness: 2,
  baseColor: '#632CE5',
};

export default function FlexiNameKeychain() {
  const [config, setConfig] = useState<FlexiNameConfig>(DEFAULT_CONFIG);
  const [font, setFont] = useState<Font | null>(null);
  const [dimensions, setDimensions] = useState<Model3DDimensions | null>(null);
  const [exporting, setExporting] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    let alive = true;
    loadFlexiNameFont()
      .then((loaded) => alive && setFont(loaded))
      .catch(() => alive && setError('Não foi possível carregar a fonte das letras.'));
    return () => {
      alive = false;
    };
  }, []);

  const update = useCallback((patch: Partial<FlexiNameConfig>) => {
    setConfig((current) => ({ ...current, ...patch }));
  }, []);

  const handleExport = useCallback(async () => {
    if (exporting) return;
    setExporting(true);
    setError('');
    await new Promise<void>((resolve) => requestAnimationFrame(() => setTimeout(resolve, 0)));
    try {
      const model = await generateFlexiNameModel(config);
      setDimensions(model.dimensions);
      const buffer = exportToBinarySTL(model.links.map((link) => link.geometry));
      const safe = config.text.replace(/[^a-zA-Z0-9]/g, '') || 'Nome';
      downloadBlob(new Blob([buffer], { type: 'model/stl' }), `Chaveiro_Flexi_${safe}.stl`);
    } catch (err) {
      console.error('Erro ao exportar o chaveiro flexi:', err);
      setError(err instanceof Error ? err.message : 'Falha ao gerar o modelo.');
      toastExportError();
    } finally {
      setExporting(false);
    }
  }, [config, exporting]);

  return (
    <div className="flex-1 flex flex-col md:flex-row overflow-hidden bg-[var(--workbench-viewport)]">
      <div className="workbench-viewport flex-1 relative">
        <div className="absolute inset-0">
          <Canvas shadows dpr={[1, 2]} camera={{ position: [0, 60, 110], fov: 40 }}>
            <color attach="background" args={['#F3F4EE']} />
            <ambientLight intensity={0.6} />
            <directionalLight position={[40, 80, 60]} intensity={1.1} castShadow />
            <pointLight position={[-40, 40, -30]} intensity={0.4} />
            <OrbitControls makeDefault enableDamping dampingFactor={0.08} />
            <Grid
              infiniteGrid
              fadeDistance={220}
              cellColor="#D6D3E0"
              sectionColor="#B9B3C9"
              cellSize={5}
              sectionSize={25}
              position={[0, -0.1, 0]}
            />
            {font ? <Scene config={config} font={font} /> : null}
          </Canvas>
        </div>

        <div className="absolute top-6 left-6 pointer-events-none">
          <div className="bg-white/80 backdrop-blur-md border border-[var(--surface-container-high)] p-4 rounded-xl space-y-1">
            <div className="flex items-center gap-2">
              <div className="w-2 h-2 rounded-full bg-[#632CE5] animate-pulse" />
              <span className="text-[10px] font-black text-[var(--workbench-text)] uppercase tracking-widest">
                Nome articulado
              </span>
            </div>
            <div className="text-[16px] font-black text-[var(--workbench-text)] uppercase tracking-tighter">
              {config.text.trim() ? config.text.trim().slice(0, 14) : 'Sem letras'}
            </div>
          </div>
        </div>

        {font === null && !error && (
          <div className="absolute inset-0 flex items-center justify-center gap-2 text-[10px] font-black uppercase tracking-widest text-zinc-500">
            <Loader2 className="w-4 h-4 animate-spin" /> A carregar letras
          </div>
        )}
      </div>

      <aside className="w-full md:w-[400px] h-full bg-[var(--workbench-panel)] border-l border-[var(--surface-container-high)] overflow-y-auto p-6 space-y-8 scrollbar-hide shrink-0">
        <header>
          <div className="flex items-center gap-3 mb-2">
            <div className="w-10 h-10 rounded-xl bg-[#632CE5]/10 border border-[#632CE5]/20 flex items-center justify-center">
              <KeyRound className="w-6 h-6 text-[#632CE5]" />
            </div>
            <h1 className="text-xl font-black uppercase tracking-tighter text-[var(--workbench-text)]">
              Chaveiro Flexi
            </h1>
          </div>
          <p className="text-[10px] text-zinc-500 font-bold uppercase tracking-widest">
            Cada letra é um bloco articulado do nome.
          </p>
        </header>

        <section className="space-y-4">
          <h3 className="text-[11px] uppercase tracking-[0.2em] text-zinc-400 font-black flex items-center gap-2">
            <Type className="w-3.5 h-3.5 text-[#632CE5]" /> Nome
          </h3>
          <input
            type="text"
            value={config.text}
            onChange={(event) => update({ text: event.target.value })}
            maxLength={14}
            placeholder="Nome"
            className="w-full px-3 py-2 rounded-lg border border-[var(--surface-container-high)] bg-white text-sm font-bold text-[var(--workbench-text)] outline-none focus:border-[#632CE5]"
          />
          <p className="text-[9px] text-zinc-500 leading-snug">
            Os espaços são ignorados: cada letra é uma peça e as peças ficam ligadas em cadeia.
          </p>
        </section>

        <section className="space-y-5 pt-4 border-t border-[var(--surface-container-high)]">
          <h3 className="text-[11px] uppercase tracking-[0.2em] text-zinc-400 font-black flex items-center gap-2">
            <Waves className="w-3.5 h-3.5 text-[#632CE5]" /> Dimensões (mm)
          </h3>
          <RangeRow label="Altura da letra" unit="mm" min={10} max={30} step={1}
            value={config.letterHeight} onChange={(value) => update({ letterHeight: value })} />
          <RangeRow label="Espessura" unit="mm" min={2} max={6} step={0.2}
            value={config.bodyThickness} onChange={(value) => update({ bodyThickness: value })} />
        </section>

        <section className="space-y-5 pt-4 border-t border-[var(--surface-container-high)]">
          <h3 className="text-[11px] uppercase tracking-[0.2em] text-zinc-400 font-black flex items-center gap-2">
            <LinkIcon className="w-3.5 h-3.5 text-[#632CE5]" /> Dobradiças
          </h3>
          <RangeRow label="Folga entre letras" unit="mm" min={0.2} max={1.2} step={0.05}
            value={config.jointGap} onChange={(value) => update({ jointGap: value })} />
          <RangeRow label="Diâmetro do pino" unit="mm" min={2} max={5} step={0.1}
            value={config.pinDiameter} onChange={(value) => update({ pinDiameter: value })} />
          <p className="text-[9px] text-zinc-500 leading-snug">
            O pino fica na letra da esquerda e o encaixe na da direita, com folga para rodar
            depois de imprimir.
          </p>
        </section>

        <section className="space-y-5 pt-4 border-t border-[var(--surface-container-high)]">
          <div className="flex items-center justify-between">
            <h3 className="text-[11px] uppercase tracking-[0.2em] text-zinc-400 font-black">Argola</h3>
            <button
              type="button"
              onClick={() => update({ loopEnabled: !config.loopEnabled })}
              className={`w-10 h-5 rounded-full transition-colors relative ${config.loopEnabled ? 'bg-[#632CE5]' : 'bg-zinc-300'}`}
              aria-label="Ligar ou desligar a argola"
            >
              <span
                className={`absolute top-0.5 w-4 h-4 rounded-full bg-white transition-all ${config.loopEnabled ? 'left-[22px]' : 'left-0.5'}`}
              />
            </button>
          </div>
          {config.loopEnabled && (
            <>
              <RangeRow label="Diâmetro do furo" unit="mm" min={3} max={6} step={0.5}
                value={config.loopHoleDiameter} onChange={(value) => update({ loopHoleDiameter: value })} />
              <RangeRow label="Parede da argola" unit="mm" min={1.5} max={4} step={0.1}
                value={config.loopWallThickness} onChange={(value) => update({ loopWallThickness: value })} />
            </>
          )}
        </section>

        <section className="pt-4 border-t border-[var(--surface-container-high)] space-y-3">
          <div className="flex items-center justify-between">
            <span className="text-[9px] uppercase font-bold text-zinc-600">Cor</span>
            <input
              type="color"
              value={config.baseColor}
              onChange={(event) => update({ baseColor: event.target.value })}
              className="w-10 h-7 rounded border border-[var(--surface-container-high)] bg-transparent"
              aria-label="Cor do chaveiro"
            />
          </div>
          {dimensions && (
            <div className="grid grid-cols-2 gap-2 text-[10px] font-mono font-bold text-[#632CE5]">
              <span>{dimensions.dimX} × {dimensions.dimY} × {dimensions.dimZ} mm</span>
              <span>{dimensions.weightGrams} g</span>
            </div>
          )}
          {error && <p className="text-[10px] font-bold text-red-600">{error}</p>}
          <button
            type="button"
            onClick={handleExport}
            disabled={exporting}
            className="btn-primary w-full disabled:opacity-60"
          >
            {exporting ? <Loader2 className="w-4 h-4 animate-spin" /> : <Download className="w-4 h-4" />}
            {exporting ? 'A gerar…' : 'Download STL'}
          </button>
        </section>
      </aside>
    </div>
  );
}

function RangeRow({
  label,
  unit,
  min,
  max,
  step,
  value,
  onChange,
}: {
  label: string;
  unit: string;
  min: number;
  max: number;
  step: number;
  value: number;
  onChange: (value: number) => void;
}) {
  return (
    <div className="space-y-3">
      <div className="flex justify-between">
        <label className="text-[9px] uppercase font-bold text-zinc-600">{label}</label>
        <span className="text-[10px] font-mono text-[#632CE5]">
          {value}
          {unit}
        </span>
      </div>
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(event) => onChange(parseFloat(event.target.value))}
        className="w-full accent-[#632CE5] h-1.5 bg-[var(--workbench-viewport)] rounded-lg appearance-none cursor-pointer"
      />
    </div>
  );
}

function Scene({ config, font }: { config: FlexiNameConfig; font: Font }) {
  const links = useMemo(() => planFlexiLinks(config, font), [config, font]);
  const barH = barHeightMm(config.pinDiameter);
  const tab = linkTabMm(config.pinDiameter);
  const thickness = config.bodyThickness;
  const loopHoleR = config.loopHoleDiameter / 2;

  const color = useMemo(() => new THREE.Color(config.baseColor), [config.baseColor]);

  return (
    <Center top>
      <group>
        {links.map((link: FlexiLinkPlan, index: number) => (
          <group key={`${link.char}-${index}`}>
            <mesh geometry={link.letter} castShadow receiveShadow>
              <meshStandardMaterial color={color} roughness={0.4} metalness={0.15} />
            </mesh>
            <mesh geometry={makeBarGeometry(link, barH, thickness)} castShadow receiveShadow>
              <meshStandardMaterial color={color} roughness={0.4} metalness={0.15} />
            </mesh>
          </group>
        ))}

        {links.slice(0, -1).map((link, index) => {
          const next = links[index + 1];
          const jointX = link.x + link.barWidth + config.jointGap / 2;
          const pinLength = Math.max(1, next.x - (link.x + link.barWidth) + tab * 1.6);
          return (
            <mesh
              key={`pino-${index}`}
              position={[jointX, barH / 2, thickness / 2]}
              rotation={[0, 0, Math.PI / 2]}
              castShadow
            >
              <cylinderGeometry args={[config.pinDiameter / 2, config.pinDiameter / 2, pinLength, 20]} />
              <meshStandardMaterial color="#F4F4F5" roughness={0.3} />
            </mesh>
          );
        })}

        {config.loopEnabled && links.length > 0 && (
          <mesh
            position={[
              links[0].x + 1.4 - (loopHoleR + config.loopWallThickness),
              Math.max(barH / 2, loopHoleR + config.loopWallThickness),
              thickness / 2,
            ]}
            castShadow
          >
            <torusGeometry
              args={[loopHoleR + config.loopWallThickness / 2, config.loopWallThickness / 2, 12, 40]}
            />
            <meshStandardMaterial color={color} roughness={0.4} metalness={0.15} />
          </mesh>
        )}
      </group>
    </Center>
  );
}
