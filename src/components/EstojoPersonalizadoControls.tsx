import React, { useMemo, useRef, useState } from 'react';
import {
  Type,
  Shapes,
  Upload,
  RotateCw,
  Ruler,
  Palette,
  Download,
  ChevronDown,
  ChevronUp,
  NotebookPen,
  Square,
  Layers,
  Check,
  AlertCircle,
  AlertTriangle,
  ShieldCheck,
  Star,
  Bookmark,
  AlignCenter,
  Move,
  Wrench,
  Lightbulb,
  Link2,
} from 'lucide-react';
import {
  CaseFontStyle,
  CaseShapeMode,
  CornerStyle,
  KeychainMountHeight,
  KeychainPosY,
  KeychainSide,
  KeychainStyle,
  LedBayPosition,
  LedBayShape,
  LidMode,
  LidType,
  NameFinish,
  PencilCaseKeychainSettings,
  PencilCaseLedBaySettings,
  PencilCaseProject,
  SavedPencilCaseEntry,
} from '../types/pencilCase';
import {
  DEFAULT_KEYCHAIN,
  DEFAULT_LED_BAY,
  evenDividerPositions,
  KEYCHAIN_PRESETS,
  LED_BAY_PRESETS,
  PENCIL_CASE_PALETTES,
  PENCIL_CASE_SVG_PRESETS,
} from '../lib/pencilCase/presets';
import { validatePencilCasePrintability } from '../lib/pencilCase/validator';
import {
  deleteSavedPencilCase,
  loadSavedPencilCases,
  upsertSavedPencilCase,
} from '../lib/pencilCase/storage';
import { EstojoPersonalizadoProjectsPanel } from './EstojoPersonalizadoProjectsPanel';
import {
  CaseCameraView,
  EstojoPersonalizadoCanvas,
} from './EstojoPersonalizadoCanvas';

interface PencilCaseStudioProps {
  project: PencilCaseProject;
  setProject: React.Dispatch<React.SetStateAction<PencilCaseProject>>;
  onExportSTL: (part: 'all' | 'base' | 'lid') => void;
  onExport3MF: () => void;
  isExporting: boolean;
}

type SectionKey = 'projects' | 'alerts' | 'name' | 'icon' | 'shape' | 'corners' | 'dims' | 'led' | 'keychain' | 'colors';

const FONT_OPTIONS: { id: CaseFontStyle; label: string; sampleClass: string }[] = [
  { id: 'rounded', label: 'Arredondada', sampleClass: 'font-extrabold tracking-wide' },
  { id: 'bold', label: 'Bold', sampleClass: 'font-black uppercase' },
  { id: 'playful', label: 'Divertida', sampleClass: 'font-bold italic' },
  { id: 'script', label: 'Cursiva', sampleClass: 'font-serif italic font-semibold' },
];

const CORNER_OPTIONS: { id: CornerStyle; label: string; desc: string }[] = [
  { id: 'round', label: 'Arredondada', desc: 'Suave' },
  { id: 'chamfer', label: 'Chanfrada', desc: '45°' },
  { id: 'straight', label: 'Reta', desc: 'Viva' },
  { id: 'scallop', label: 'Ondulada', desc: 'Nuvem' },
];

const SHAPE_OPTIONS: { id: CaseShapeMode; label: string; desc: string }[] = [
  { id: 'name_contour', label: 'Formato do Nome', desc: 'Contorno das letras' },
  { id: 'rounded_rect', label: 'Retangular', desc: 'Ideal slide/dobradiça' },
  { id: 'pill', label: 'Cápsula', desc: 'Ovalado' },
  { id: 'svg_preset', label: 'SVG Infantil', desc: '6 modelos' },
  { id: 'svg_custom', label: 'SVG Próprio', desc: 'Upload .svg' },
];

const LID_TYPE_OPTIONS: { id: LidType; label: string; desc: string }[] = [
  { id: 'snap', label: 'Encaixe', desc: 'Por pressão' },
  { id: 'slide', label: 'Slide', desc: 'Trilho deslizante' },
  { id: 'hinge', label: 'Dobradiça', desc: 'Print-in-place' },
];

const FINISH_OPTIONS: { id: NameFinish; label: string }[] = [
  { id: 'emboss', label: 'Alto-Relevo' },
  { id: 'deboss', label: 'Baixo-Relevo' },
  { id: 'flush', label: 'Nivelado' },
];

export const EstojoPersonalizadoControls: React.FC<PencilCaseStudioProps> = ({
  project,
  setProject,
  onExportSTL,
  onExport3MF,
  isExporting,
}) => {
  const [cameraView, setCameraView] = useState<CaseCameraView>('iso');
  const [savedEntries, setSavedEntries] = useState<SavedPencilCaseEntry[]>(() =>
    loadSavedPencilCases()
  );
  const [computedDims, setComputedDims] = useState({
    length: project.dimensions.length,
    width: project.dimensions.width,
  });
  const [openSections, setOpenSections] = useState<Record<SectionKey, boolean>>({
    projects: false,
    alerts: true,
    name: true,
    icon: true,
    shape: false,
    corners: false,
    dims: false,
    led: false,
    keychain: false,
    colors: false,
  });
  const [svgError, setSvgError] = useState<string | null>(null);
  const [iconError, setIconError] = useState<string | null>(null);
  const [localNotice, setLocalNotice] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const iconInputRef = useRef<HTMLInputElement | null>(null);

  const alerts = useMemo(
    () =>
      validatePencilCasePrintability(
        project,
        computedDims.length,
        computedDims.width
      ),
    [project, computedDims.length, computedDims.width]
  );

  const hasError = alerts.some((a) => a.severity === 'error');
  const hasWarn = alerts.some((a) => a.severity === 'warn');

  const flashNotice = (msg: string) => {
    setLocalNotice(msg);
    window.setTimeout(() => setLocalNotice(null), 2600);
  };

  const toggleSection = (key: SectionKey) => {
    setOpenSections((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const ledBay = project.ledBay ?? DEFAULT_LED_BAY;

  const updateLedBay = (patch: Partial<PencilCaseLedBaySettings>) => {
    setProject((prev) => ({
      ...prev,
      ledBay: {
        ...DEFAULT_LED_BAY,
        ...(prev.ledBay || {}),
        ...patch,
      },
    }));
  };

  const keychain = project.keychain ?? DEFAULT_KEYCHAIN;

  const updateKeychain = (patch: Partial<PencilCaseKeychainSettings>) => {
    setProject((prev) => ({
      ...prev,
      keychain: {
        ...DEFAULT_KEYCHAIN,
        ...(prev.keychain || {}),
        ...patch,
      },
    }));
  };

  const updateName = <K extends keyof PencilCaseProject['name']>(
    key: K,
    val: PencilCaseProject['name'][K]
  ) => {
    setProject((prev) => ({ ...prev, name: { ...prev.name, [key]: val } }));
  };

  const updateLidIcon = <K extends keyof PencilCaseProject['lidIcon']>(
    key: K,
    val: PencilCaseProject['lidIcon'][K]
  ) => {
    setProject((prev) => ({ ...prev, lidIcon: { ...prev.lidIcon, [key]: val } }));
  };

  const updateDims = <K extends keyof PencilCaseProject['dimensions']>(
    key: K,
    val: PencilCaseProject['dimensions'][K]
  ) => {
    setProject((prev) => ({
      ...prev,
      dimensions: { ...prev.dimensions, [key]: val },
    }));
  };

  const updateColors = <K extends keyof PencilCaseProject['colors']>(
    key: K,
    val: PencilCaseProject['colors'][K]
  ) => {
    setProject((prev) => ({ ...prev, colors: { ...prev.colors, [key]: val } }));
  };

  const updateSvg = <K extends keyof PencilCaseProject['svg']>(
    key: K,
    val: PencilCaseProject['svg'][K]
  ) => {
    setProject((prev) => ({ ...prev, svg: { ...prev.svg, [key]: val } }));
  };

  const setCompartments = (n: 1 | 2 | 3 | 4) => {
    setProject((prev) => ({
      ...prev,
      dimensions: {
        ...prev.dimensions,
        compartments: n,
        dividerPositions: evenDividerPositions(n),
      },
    }));
  };

  const updateDividerAt = (index: number, normalizedPos: number) => {
    setProject((prev) => {
      const next = [...prev.dimensions.dividerPositions];
      if (next.length !== prev.dimensions.compartments - 1) {
        const even = evenDividerPositions(prev.dimensions.compartments);
        even[index] = normalizedPos;
        return {
          ...prev,
          dimensions: { ...prev.dimensions, dividerPositions: even },
        };
      }
      const prevMin = index > 0 ? next[index - 1] + 0.08 : 0.08;
      const nextMax = index < next.length - 1 ? next[index + 1] - 0.08 : 0.92;
      next[index] = Number(Math.max(prevMin, Math.min(nextMax, normalizedPos)).toFixed(3));
      return {
        ...prev,
        dimensions: { ...prev.dimensions, dividerPositions: next },
      };
    });
  };

  const applyQuickLidLayout = (layout: 'center' | 'side_by_side' | 'stacked') => {
    setProject((prev) => {
      if (layout === 'center') {
        return {
          ...prev,
          name: { ...prev.name, offsetX: 0, offsetY: 0 },
          lidIcon: { ...prev.lidIcon, enabled: true, offsetX: 62, offsetY: 0, scale: 0.62 },
        };
      }
      if (layout === 'side_by_side') {
        return {
          ...prev,
          name: { ...prev.name, offsetX: 0, offsetY: 0 },
          lidIcon: { ...prev.lidIcon, enabled: true, offsetX: 62, offsetY: 0, scale: 0.62 },
        };
      }
      return {
        ...prev,
        name: { ...prev.name, offsetX: 0, offsetY: -10 },
        lidIcon: { ...prev.lidIcon, enabled: true, offsetX: 0, offsetY: 16, scale: 0.72 },
      };
    });
  };

  const handleSvgFileUpload = (
    e: React.ChangeEvent<HTMLInputElement>,
    target: 'body' | 'icon'
  ) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const setErr = target === 'body' ? setSvgError : setIconError;
    setErr(null);

    if (!file.name.toLowerCase().endsWith('.svg') && file.type !== 'image/svg+xml') {
      setErr('Selecione um arquivo válido com extensão .svg.');
      return;
    }

    const reader = new FileReader();
    reader.onload = () => {
      const content = typeof reader.result === 'string' ? reader.result : '';
      if (!content.includes('<svg')) {
        setErr('O arquivo não contém uma tag <svg> válida.');
        return;
      }
      if (target === 'body') {
        setProject((prev) => ({
          ...prev,
          shapeMode: 'svg_custom',
          svg: { ...prev.svg, customSvg: content, customSvgName: file.name },
        }));
      } else {
        setProject((prev) => ({
          ...prev,
          lidIcon: {
            ...prev.lidIcon,
            enabled: true,
            customSvg: content,
            customSvgName: file.name,
          },
        }));
      }
    };
    reader.onerror = () => setErr('Não foi possível ler o arquivo SVG.');
    reader.readAsText(file);
    e.target.value = '';
  };

  return (
    <div className="flex-1 flex flex-col-reverse md:flex-row-reverse h-full overflow-hidden bg-[var(--workbench-viewport)]">
      {/* Right Sidebar Controls */}
      <aside className="w-full md:w-[400px] h-[50vh] md:h-full bg-[var(--workbench-panel)] border-t md:border-t-0 md:border-l border-[var(--surface-container-high)] flex flex-col shrink-0 overflow-hidden">
        <div className="flex-1 overflow-y-auto p-4 space-y-2.5">
          {/* Compact Header */}
          <header className="pb-3 border-b border-[var(--surface-container-high)] flex items-start gap-3">
            <div className="w-10 h-10 rounded-xl bg-[#632CE5]/10 border border-[#632CE5]/20 flex items-center justify-center shrink-0">
              <NotebookPen className="w-5 h-5 text-[#632CE5]" />
            </div>
            <div className="min-w-0 flex-1">
              <h1 className="text-lg font-black uppercase tracking-tighter text-[var(--workbench-text)] leading-tight truncate">
                Estojo Personalizado
              </h1>
              <p className="text-[10px] text-[var(--workbench-muted)] font-bold uppercase tracking-widest">
                Encaixe, slide ou dobradiça • arraste no 3D
              </p>
            </div>
            <button
              onClick={() => toggleSection('projects')}
              className="px-2 py-1 rounded-lg bg-[var(--surface-container-high)] hover:bg-[var(--surface-container-highest)] text-[var(--workbench-text)] text-[10px] font-bold flex items-center gap-1 cursor-pointer shrink-0"
              title="Abrir Modelos Prontos & Projetos Salvos"
            >
              <Bookmark className="w-3 h-3 text-[#632CE5]" />
              <span>Modelos</span>
            </button>
          </header>

          {localNotice && (
            <div className="bg-emerald-500/10 border border-emerald-500/40 rounded-lg px-2.5 py-1.5 text-[10px] font-bold text-emerald-700 flex items-center gap-1.5">
              <Check className="w-3.5 h-3.5 shrink-0" />
              <span>{localNotice}</span>
            </div>
          )}

          {/* 0. Modelos Prontos & Salvos (localStorage) */}
          <section className="bg-[var(--surface-container-low)] border border-[var(--surface-container-high)] rounded-xl overflow-hidden">
            <button
              onClick={() => toggleSection('projects')}
              className="w-full px-3 py-2 flex items-center justify-between text-left hover:bg-[var(--surface-container-high)] transition-colors cursor-pointer"
            >
              <span className="flex items-center gap-2 text-xs font-bold text-[var(--workbench-text)]">
                <Bookmark className="w-3.5 h-3.5 text-[#632CE5]" />
                <span>Modelos Prontos & Meus Salvos</span>
              </span>
              {openSections.projects ? (
                <ChevronUp className="w-4 h-4 text-[var(--workbench-muted)]" />
              ) : (
                <ChevronDown className="w-4 h-4 text-[var(--workbench-muted)]" />
              )}
            </button>
            {openSections.projects && (
              <div className="px-3 pb-3 pt-1.5 border-t border-[var(--surface-container-high)]">
                <EstojoPersonalizadoProjectsPanel
                  currentProject={project}
                  savedEntries={savedEntries}
                  onLoadProject={(proj, label) => {
                    setProject(proj);
                    flashNotice(`Modelo "${label}" carregado!`);
                  }}
                  onSaveNew={(label) => {
                    const next = upsertSavedPencilCase(label, project);
                    setSavedEntries(next);
                    flashNotice(`"${label}" salvo no navegador!`);
                  }}
                  onOverwrite={(entry) => {
                    const next = upsertSavedPencilCase(entry.name, project, entry.id);
                    setSavedEntries(next);
                    flashNotice(`"${entry.name}" atualizado!`);
                  }}
                  onDelete={(id) => {
                    setSavedEntries(deleteSavedPencilCase(id));
                    flashNotice('Projeto removido.');
                  }}
                />
              </div>
            )}
          </section>

          {/* 1. Alertas Automáticos de Impressão 3D */}
          <section
            className={`border rounded-xl overflow-hidden ${
              hasError
                ? 'bg-rose-50 border-rose-500/40'
                : hasWarn
                  ? 'bg-amber-50 border-amber-500/35'
                  : 'bg-emerald-50 border-emerald-500/35'
            }`}
          >
            <button
              onClick={() => toggleSection('alerts')}
              className="w-full px-3 py-2 flex items-center justify-between text-left hover:bg-[var(--surface-container-high)] transition-colors cursor-pointer"
            >
              <span className="flex items-center gap-2 text-xs font-bold text-[var(--workbench-text)]">
                {hasError ? (
                  <AlertCircle className="w-3.5 h-3.5 text-[#632CE5]" />
                ) : hasWarn ? (
                  <AlertTriangle className="w-3.5 h-3.5 text-[#632CE5]" />
                ) : (
                  <ShieldCheck className="w-3.5 h-3.5 text-[#632CE5]" />
                )}
                <span>Validação 3D ({alerts.length})</span>
              </span>
              {openSections.alerts ? (
                <ChevronUp className="w-4 h-4 text-[var(--workbench-muted)]" />
              ) : (
                <ChevronDown className="w-4 h-4 text-[var(--workbench-muted)]" />
              )}
            </button>
            {openSections.alerts && (
              <div className="px-2.5 pb-2.5 pt-1 space-y-1.5 border-t border-[var(--surface-container-high)]">
                {alerts.map((al) => (
                  <div
                    key={al.id}
                    className={`rounded-lg px-2.5 py-2 text-[10px] border ${
                      al.severity === 'error'
                        ? 'bg-rose-500/10 border-rose-500/30 text-rose-700'
                        : al.severity === 'warn'
                          ? 'bg-amber-500/10 border-amber-500/30 text-amber-700'
                          : 'bg-emerald-500/10 border-emerald-500/30 text-emerald-700'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="font-bold">{al.title}</div>
                        <div className="opacity-80 leading-snug mt-0.5">{al.detail}</div>
                      </div>
                      {al.fixLabel && al.applyFix && (
                        <button
                          onClick={() => {
                            setProject((prev) => al.applyFix!(prev));
                            flashNotice(`Ajuste aplicado: ${al.fixLabel}`);
                          }}
                          className="px-2 py-1 rounded bg-[var(--surface-container-high)] hover:bg-[var(--surface-container-highest)] text-[9px] font-bold flex items-center gap-1 shrink-0 cursor-pointer"
                        >
                          <Wrench className="w-2.5 h-2.5" />
                          <span>{al.fixLabel}</span>
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>

          {/* 2. Nome da Criança */}
          <section className="bg-[var(--surface-container-low)] border border-[var(--surface-container-high)] rounded-xl overflow-hidden">
            <button
              onClick={() => toggleSection('name')}
              className="w-full px-3 py-2.5 flex items-center justify-between text-left hover:bg-[var(--surface-container-high)] transition-colors cursor-pointer"
            >
              <span className="flex items-center gap-2 text-xs font-bold text-[var(--workbench-text)]">
                <Type className="w-3.5 h-3.5 text-[#632CE5]" />
                <span>Nome da Criança</span>
              </span>
              {openSections.name ? (
                <ChevronUp className="w-4 h-4 text-[var(--workbench-muted)]" />
              ) : (
                <ChevronDown className="w-4 h-4 text-[var(--workbench-muted)]" />
              )}
            </button>

            {openSections.name && (
              <div className="px-3 pb-3 pt-1 space-y-2.5 border-t border-[var(--surface-container-high)]">
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="text-[10px] font-semibold text-[var(--workbench-muted)] block mb-1">
                      Nome Principal
                    </label>
                    <input
                      type="text"
                      maxLength={16}
                      value={project.name.text}
                      onChange={(e) => updateName('text', e.target.value)}
                      placeholder="Ex: SOFIA"
                      className="w-full bg-[var(--workbench-panel)] border border-[var(--outline-variant)] rounded-lg px-2.5 py-1.5 text-xs font-bold text-[var(--workbench-text)] focus:outline-none focus:border-[#632CE5]"
                    />
                  </div>
                  <div>
                    <label className="text-[10px] font-semibold text-[var(--workbench-muted)] block mb-1">
                      Subtítulo
                    </label>
                    <input
                      type="text"
                      maxLength={16}
                      value={project.name.subtitle}
                      onChange={(e) => updateName('subtitle', e.target.value)}
                      placeholder="Ex: 1º ANO"
                      className="w-full bg-[var(--workbench-panel)] border border-[var(--outline-variant)] rounded-lg px-2.5 py-1.5 text-xs text-[var(--workbench-text)] focus:outline-none focus:border-[#632CE5]"
                    />
                  </div>
                </div>

                {/* Quick arrangement buttons for Name + Icon */}
                <div className="flex items-center gap-1.5">
                  <button
                    onClick={() => applyQuickLidLayout('side_by_side')}
                    className="flex-1 py-1 rounded-lg bg-[var(--workbench-panel)] border border-[var(--surface-container-high)] hover:border-[var(--outline)] text-[9px] font-bold text-[var(--on-surface-variant)] cursor-pointer"
                  >
                    Nome + Ícone
                  </button>
                  <button
                    onClick={() => applyQuickLidLayout('stacked')}
                    className="flex-1 py-1 rounded-lg bg-[var(--workbench-panel)] border border-[var(--surface-container-high)] hover:border-[var(--outline)] text-[9px] font-bold text-[var(--on-surface-variant)] cursor-pointer"
                  >
                    Empilhado
                  </button>
                  <button
                    onClick={() => applyQuickLidLayout('center')}
                    className="py-1 px-2 rounded-lg bg-[var(--workbench-panel)] border border-[var(--surface-container-high)] hover:border-[var(--outline)] text-[9px] font-bold text-[var(--on-surface-variant)] flex items-center gap-1 cursor-pointer"
                    title="Centralizar Nome e Ícone"
                  >
                    <AlignCenter className="w-3 h-3" />
                  </button>
                </div>

                <div className="grid grid-cols-2 gap-1.5">
                  {FONT_OPTIONS.map((f) => (
                    <button
                      key={f.id}
                      onClick={() => updateName('fontStyle', f.id)}
                      className={`px-2 py-1.5 rounded-lg border text-[11px] transition-colors cursor-pointer ${
                        project.name.fontStyle === f.id
                          ? 'bg-[#632CE5]/10 border-[#632CE5] text-[#632CE5]'
                          : 'bg-[var(--workbench-panel)] border-[var(--surface-container-high)] text-[var(--workbench-muted)] hover:text-[var(--workbench-text)]'
                      } ${f.sampleClass}`}
                    >
                      {f.label}
                    </button>
                  ))}
                </div>

                <div className="grid grid-cols-3 gap-1.5">
                  {FINISH_OPTIONS.map((opt) => (
                    <button
                      key={opt.id}
                      onClick={() => updateName('finish', opt.id)}
                      className={`px-2 py-1.5 rounded-lg border text-[10px] font-bold transition-colors cursor-pointer ${
                        project.name.finish === opt.id
                          ? 'bg-[#632CE5] text-white border-[#632CE5]'
                          : 'bg-[var(--workbench-panel)] border-[var(--surface-container-high)] text-[var(--workbench-muted)] hover:text-[var(--workbench-text)]'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>

                <SliderRow
                  label="Tamanho"
                  value={project.name.fontSize}
                  min={0.55}
                  max={1.2}
                  step={0.05}
                  display={`${Math.round(project.name.fontSize * 100)}%`}
                  onChange={(v) => updateName('fontSize', v)}
                />
                <SliderRow
                  label="Reforço / Negrito (3D)"
                  value={project.name.boldness}
                  min={0}
                  max={4}
                  step={0.2}
                  display={`+${project.name.boldness.toFixed(1)}`}
                  onChange={(v) => updateName('boldness', v)}
                />
                <SliderRow
                  label="Altura do Relevo"
                  value={project.name.reliefHeight}
                  min={0.8}
                  max={4.0}
                  step={0.2}
                  display={`${project.name.reliefHeight.toFixed(1)} mm`}
                  onChange={(v) => updateName('reliefHeight', v)}
                />

                <div className="flex items-center justify-between text-[10px] text-[var(--workbench-muted)] bg-[var(--workbench-panel)] rounded-lg px-2 py-1.5 border border-[var(--surface-container-high)]">
                  <span className="flex items-center gap-1">
                    <Move className="w-3 h-3 text-[#632CE5]" />
                    Posição X/Y (arraste no 3D):
                  </span>
                  <span className="font-mono text-[var(--workbench-text)]">
                    {project.name.offsetX}mm, {project.name.offsetY}mm
                  </span>
                </div>

                <div className="flex items-center gap-3">
                  <label className="flex items-center gap-2 text-[11px] text-[var(--on-surface-variant)] cursor-pointer">
                    <input
                      type="checkbox"
                      checked={project.name.showOnLid}
                      onChange={(e) => updateName('showOnLid', e.target.checked)}
                      className="accent-[#632CE5] rounded"
                    />
                    <span>Na Tampa</span>
                  </label>
                  <label className="flex items-center gap-2 text-[11px] text-[var(--on-surface-variant)] cursor-pointer">
                    <input
                      type="checkbox"
                      checked={project.name.showOnBase}
                      onChange={(e) => updateName('showOnBase', e.target.checked)}
                      className="accent-[#632CE5] rounded"
                    />
                    <span>Na Base</span>
                  </label>
                </div>
              </div>
            )}
          </section>

          {/* 3. Ícone / Figura SVG na Tampa */}
          <section className="bg-[var(--surface-container-low)] border border-[var(--surface-container-high)] rounded-xl overflow-hidden">
            <button
              onClick={() => toggleSection('icon')}
              className="w-full px-3 py-2.5 flex items-center justify-between text-left hover:bg-[var(--surface-container-high)] transition-colors cursor-pointer"
            >
              <span className="flex items-center gap-2 text-xs font-bold text-[var(--workbench-text)]">
                <Star className="w-3.5 h-3.5 text-[#632CE5]" />
                <span>Ícone SVG na Tampa</span>
                {project.lidIcon.enabled && (
                  <span className="text-[9px] px-1.5 py-0.5 rounded bg-[#632CE5]/10 text-[#632CE5] font-bold">
                    Ativo
                  </span>
                )}
              </span>
              {openSections.icon ? (
                <ChevronUp className="w-4 h-4 text-[var(--workbench-muted)]" />
              ) : (
                <ChevronDown className="w-4 h-4 text-[var(--workbench-muted)]" />
              )}
            </button>

            {openSections.icon && (
              <div className="px-3 pb-3 pt-1 space-y-2.5 border-t border-[var(--surface-container-high)]">
                <label className="flex items-center justify-between text-[11px] text-[var(--workbench-text)] font-semibold cursor-pointer bg-[var(--workbench-panel)] border border-[var(--surface-container-high)] rounded-lg px-2.5 py-1.5">
                  <span>Exibir figura junto ao nome</span>
                  <input
                    type="checkbox"
                    checked={project.lidIcon.enabled}
                    onChange={(e) => updateLidIcon('enabled', e.target.checked)}
                    className="accent-[#632CE5] w-4 h-4"
                  />
                </label>

                {project.lidIcon.enabled && (
                  <>
                    <div className="grid grid-cols-3 gap-1.5">
                      {PENCIL_CASE_SVG_PRESETS.map((preset) => (
                        <button
                          key={preset.id}
                          onClick={() =>
                            setProject((prev) => ({
                              ...prev,
                              lidIcon: {
                                ...prev.lidIcon,
                                presetId: preset.id,
                                customSvg: null,
                                customSvgName: null,
                              },
                            }))
                          }
                          className={`p-1.5 rounded-lg border flex flex-col items-center gap-0.5 cursor-pointer ${
                            !project.lidIcon.customSvg &&
                            project.lidIcon.presetId === preset.id
                              ? 'bg-[#632CE5]/10 border-[#632CE5] text-[#632CE5]'
                              : 'bg-[var(--workbench-panel)] border-[var(--surface-container-high)] text-[var(--workbench-muted)] hover:text-[var(--workbench-text)]'
                          }`}
                        >
                          <div
                            className="w-full h-6 [&>svg]:w-full [&>svg]:h-full"
                            dangerouslySetInnerHTML={{ __html: preset.svg }}
                          />
                          <span className="text-[9px] font-bold">{preset.label}</span>
                        </button>
                      ))}
                    </div>

                    <input
                      ref={iconInputRef}
                      type="file"
                      accept=".svg,image/svg+xml"
                      onChange={(e) => handleSvgFileUpload(e, 'icon')}
                      className="hidden"
                    />
                    <button
                      onClick={() => iconInputRef.current?.click()}
                      className="w-full py-1.5 px-2.5 rounded-lg bg-[var(--workbench-panel)] hover:bg-[var(--surface-container-high)] border border-[var(--outline-variant)] text-[var(--workbench-text)] text-[10px] font-bold flex items-center justify-center gap-1.5 cursor-pointer"
                    >
                      <Upload className="w-3 h-3 text-[#632CE5]" />
                      <span>
                        {project.lidIcon.customSvgName
                          ? `Ícone: ${project.lidIcon.customSvgName}`
                          : 'Enviar Ícone .SVG Próprio'}
                      </span>
                    </button>
                    {iconError && (
                      <div className="text-[10px] text-[var(--error)]">{iconError}</div>
                    )}

                    <div className="grid grid-cols-3 gap-1.5">
                      {FINISH_OPTIONS.map((opt) => (
                        <button
                          key={opt.id}
                          onClick={() => updateLidIcon('finish', opt.id)}
                          className={`px-2 py-1 rounded-lg border text-[10px] font-bold cursor-pointer ${
                            project.lidIcon.finish === opt.id
                              ? 'bg-[#632CE5] text-white border-[#632CE5]'
                              : 'bg-[var(--workbench-panel)] border-[var(--surface-container-high)] text-[var(--workbench-muted)] hover:text-[var(--workbench-text)]'
                          }`}
                        >
                          {opt.label}
                        </button>
                      ))}
                    </div>

                    <SliderRow
                      label="Tamanho do Ícone"
                      value={project.lidIcon.scale}
                      min={0.4}
                      max={1.5}
                      step={0.05}
                      display={`${Math.round(project.lidIcon.scale * 100)}%`}
                      onChange={(v) => updateLidIcon('scale', v)}
                    />
                    <SliderRow
                      label="Rotação"
                      value={project.lidIcon.rotationDeg}
                      min={-180}
                      max={180}
                      step={5}
                      display={`${project.lidIcon.rotationDeg}°`}
                      onChange={(v) => updateLidIcon('rotationDeg', v)}
                    />
                    <ColorField
                      label="Cor do Ícone (3MF)"
                      value={project.lidIcon.color}
                      onChange={(v) => updateLidIcon('color', v)}
                    />
                  </>
                )}
              </div>
            )}
          </section>

          {/* 4. Formato & Tipo de Tampa */}
          <section className="bg-[var(--surface-container-low)] border border-[var(--surface-container-high)] rounded-xl overflow-hidden">
            <button
              onClick={() => toggleSection('shape')}
              className="w-full px-3 py-2.5 flex items-center justify-between text-left hover:bg-[var(--surface-container-high)] transition-colors cursor-pointer"
            >
              <span className="flex items-center gap-2 text-xs font-bold text-[var(--workbench-text)]">
                <Shapes className="w-3.5 h-3.5 text-[#632CE5]" />
                <span>Formato, SVG & Tipo de Tampa</span>
              </span>
              {openSections.shape ? (
                <ChevronUp className="w-4 h-4 text-[var(--workbench-muted)]" />
              ) : (
                <ChevronDown className="w-4 h-4 text-[var(--workbench-muted)]" />
              )}
            </button>

            {openSections.shape && (
              <div className="px-3 pb-3 pt-1 space-y-3 border-t border-[var(--surface-container-high)]">
                <div>
                  <label className="text-[10px] font-semibold text-[var(--workbench-muted)] block mb-1.5">
                    Mecanismo da Tampa
                  </label>
                  <div className="grid grid-cols-3 gap-1.5">
                    {LID_TYPE_OPTIONS.map((t) => {
                      const isSlideBlockedByName =
                        t.id === 'slide' && project.shapeMode === 'name_contour';
                      return (
                        <button
                          key={t.id}
                          disabled={isSlideBlockedByName}
                          title={
                            isSlideBlockedByName
                              ? 'Formato do Nome aceita apenas Encaixe ou Dobradiça'
                              : undefined
                          }
                          onClick={() => {
                            setProject((prev) => ({
                              ...prev,
                              lidType: t.id,
                              shapeMode: t.id === 'slide' ? 'rounded_rect' : prev.shapeMode,
                              cornerStyle: prev.cornerStyle,
                              dimensions: {
                                ...prev.dimensions,
                                lidClearance:
                                  t.id === 'slide'
                                    ? prev.dimensions.lidClearance >= 0.2 &&
                                      prev.dimensions.lidClearance <= 0.3
                                      ? prev.dimensions.lidClearance
                                      : 0.25
                                    : t.id === 'hinge'
                                      ? Math.max(0.32, prev.dimensions.lidClearance)
                                      : prev.dimensions.lidClearance,
                              },
                            }));
                            if (t.id === 'slide') {
                              flashNotice(
                                'Modo Slide usa canaletas laterais paralelas com folga de 0.20–0.30 mm.'
                              );
                            }
                          }}
                          className={`px-2 py-1.5 rounded-lg border text-center transition-colors ${
                            isSlideBlockedByName
                              ? 'bg-[var(--surface-container-low)] border-[var(--surface-container-high)] text-[var(--workbench-muted)] opacity-50 cursor-not-allowed'
                              : project.lidType === t.id
                                ? 'bg-[#632CE5] text-white border-[#632CE5] cursor-pointer'
                                : 'bg-[var(--workbench-panel)] border-[var(--surface-container-high)] text-[var(--on-surface-variant)] hover:text-[var(--workbench-text)] cursor-pointer'
                          }`}
                        >
                          <div className="text-[11px] font-bold">{t.label}</div>
                          <div className="text-[9px] opacity-75">
                            {isSlideBlockedByName ? 'Só retangular' : t.desc}
                          </div>
                        </button>
                      );
                    })}
                  </div>
                  {project.lidType === 'slide' && (
                    <div className="mt-2 rounded-lg bg-amber-500/10 border border-amber-500/30 px-2.5 py-2 space-y-2 text-[10px] text-amber-700 leading-snug">
                      <div>
                        Canaletas laterais paralelas (26,6° sem suporte) com{' '}
                        <strong>pontas arredondadas, chanfradas ou onduladas</strong> — no modo
                        ondulado apenas a borda externa ondula, preservando o trilho reto.
                      </div>
                      <div className="pt-1.5 border-t border-amber-500/25 space-y-1.5">
                        <div className="flex items-center justify-between">
                          <span className="font-semibold text-amber-700">
                            Arredondar Pontas
                          </span>
                          <span className="font-mono font-bold text-amber-700">
                            {project.cornerStyle === 'straight'
                              ? 'Reta (0 mm)'
                              : `${project.dimensions.cornerRadius} mm`}
                          </span>
                        </div>
                        <input
                          type="range"
                          min={0}
                          max={28}
                          step={1}
                          value={
                            project.cornerStyle === 'straight'
                              ? 0
                              : Math.min(28, project.dimensions.cornerRadius)
                          }
                          onChange={(e) => {
                            const v = parseInt(e.target.value, 10);
                            setProject((prev) => ({
                              ...prev,
                              cornerStyle:
                                v <= 0
                                  ? 'straight'
                                  : prev.cornerStyle === 'straight'
                                    ? 'round'
                                    : prev.cornerStyle,
                              dimensions: {
                                ...prev.dimensions,
                                cornerRadius: Math.max(0, v),
                              },
                            }));
                          }}
                          className="w-full accent-[#632CE5] cursor-pointer h-1.5"
                        />
                      </div>
                      <div className="pt-1.5 border-t border-amber-500/25 space-y-1.5">
                        <div className="flex items-center justify-between">
                          <span className="font-semibold text-amber-700">
                            Folga de Precisão (Slide)
                          </span>
                          <span className="font-mono font-bold text-amber-700">
                            {Math.max(0.2, Math.min(0.3, project.dimensions.lidClearance)).toFixed(2)} mm
                          </span>
                        </div>
                        <input
                          type="range"
                          min={0.2}
                          max={0.3}
                          step={0.01}
                          value={Math.max(0.2, Math.min(0.3, project.dimensions.lidClearance))}
                          onChange={(e) =>
                            updateDims('lidClearance', parseFloat(e.target.value))
                          }
                          className="w-full accent-[#632CE5] cursor-pointer h-1.5"
                        />
                        <div className="grid grid-cols-3 gap-1">
                          {[
                            { val: 0.2, label: '0.20 Justo' },
                            { val: 0.25, label: '0.25 Ideal' },
                            { val: 0.3, label: '0.30 Suave' },
                          ].map((preset) => {
                            const active =
                              Math.abs(project.dimensions.lidClearance - preset.val) < 0.005;
                            return (
                              <button
                                key={preset.val}
                                type="button"
                                onClick={() => updateDims('lidClearance', preset.val)}
                                className={`py-1 rounded text-[9px] font-bold border transition-colors cursor-pointer ${
                                  active
                                    ? 'bg-[#632CE5] text-white border-[#632CE5]'
                                    : 'bg-amber-500/10 border-amber-500/25 text-amber-700 hover:bg-amber-500/15'
                                }`}
                              >
                                {preset.label}
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    </div>
                  )}
                </div>

                <div className="grid grid-cols-2 gap-1.5">
                  {SHAPE_OPTIONS.map((opt) => {
                    const isDisabledBySlide =
                      project.lidType === 'slide' &&
                      opt.id !== 'rounded_rect' &&
                      opt.id !== 'name_contour';
                    return (
                      <button
                        key={opt.id}
                        disabled={isDisabledBySlide}
                        onClick={() => {
                          if (opt.id === 'name_contour' && project.lidType === 'slide') {
                            setProject((prev) => ({
                              ...prev,
                              shapeMode: 'name_contour',
                              lidType: 'snap',
                            }));
                            flashNotice(
                              'Formato do Nome usa apenas Encaixe ou Dobradiça — tampa ajustada para Encaixe.'
                            );
                          } else {
                            setProject((prev) => ({ ...prev, shapeMode: opt.id }));
                          }
                        }}
                        title={
                          isDisabledBySlide
                            ? 'Indisponível no modo Slide (exige laterais retas)'
                            : undefined
                        }
                        className={`px-2.5 py-2 rounded-lg border text-left transition-colors ${
                          opt.id === 'name_contour' ? 'col-span-2' : ''
                        } ${
                          isDisabledBySlide
                            ? 'bg-[var(--surface-container-low)] border-[var(--surface-container-high)] text-[var(--workbench-muted)] opacity-50 cursor-not-allowed'
                            : project.shapeMode === opt.id
                              ? 'bg-[#632CE5]/10 border-[#632CE5] text-[#632CE5] cursor-pointer'
                              : 'bg-[var(--workbench-panel)] border-[var(--surface-container-high)] text-[var(--workbench-muted)] hover:text-[var(--workbench-text)] cursor-pointer'
                        }`}
                      >
                        <div className="text-[11px] font-bold flex items-center justify-between">
                          <span>{opt.label}</span>
                          {project.shapeMode === opt.id && (
                            <Check className="w-3.5 h-3.5 text-[#632CE5]" />
                          )}
                        </div>
                        <div className="text-[10px] text-[var(--workbench-muted)]">
                          {isDisabledBySlide
                            ? 'Use tampa Encaixe'
                            : opt.id === 'name_contour'
                              ? 'Contorno das letras (Encaixe ou Dobradiça)'
                              : opt.desc}
                        </div>
                      </button>
                    );
                  })}
                </div>

                {project.shapeMode === 'name_contour' && (
                  <div className="bg-[var(--workbench-panel)] border border-emerald-500/30 rounded-lg p-2.5 space-y-2">
                    <div className="text-[10px] text-emerald-700 leading-snug">
                      Estojo moldado no contorno do nome — disponível apenas com{' '}
                      <strong>Encaixe</strong> ou <strong>Dobradiça</strong> (abas traseiras
                      ajustadas automaticamente à silhueta das letras).
                    </div>
                    <SliderRow
                      label="Margem da Silhueta"
                      value={project.dimensions.namePadding}
                      min={5}
                      max={22}
                      step={0.5}
                      display={`${project.dimensions.namePadding.toFixed(1)} mm`}
                      onChange={(v) => updateDims('namePadding', v)}
                    />
                  </div>
                )}

                {project.shapeMode === 'svg_preset' && (
                  <div className="grid grid-cols-3 gap-1.5">
                    {PENCIL_CASE_SVG_PRESETS.map((preset) => (
                      <button
                        key={preset.id}
                        onClick={() => updateSvg('presetId', preset.id)}
                        className={`p-2 rounded-lg border flex flex-col items-center gap-1 cursor-pointer ${
                          project.svg.presetId === preset.id
                            ? 'bg-[#632CE5]/10 border-[#632CE5] text-[#632CE5]'
                            : 'bg-[var(--workbench-panel)] border-[var(--surface-container-high)] text-[var(--workbench-muted)] hover:text-[var(--workbench-text)]'
                        }`}
                      >
                        <div
                          className="w-full h-7 [&>svg]:w-full [&>svg]:h-full"
                          dangerouslySetInnerHTML={{ __html: preset.svg }}
                        />
                        <span className="text-[10px] font-bold">{preset.label}</span>
                      </button>
                    ))}
                  </div>
                )}

                {project.shapeMode === 'svg_custom' && (
                  <div className="bg-[var(--workbench-panel)] border border-[var(--surface-container-high)] rounded-lg p-2.5 space-y-2">
                    <input
                      ref={fileInputRef}
                      type="file"
                      accept=".svg,image/svg+xml"
                      onChange={(e) => handleSvgFileUpload(e, 'body')}
                      className="hidden"
                    />
                    <button
                      onClick={() => fileInputRef.current?.click()}
                      className="w-full py-2 px-3 rounded-lg bg-[#632CE5]/10 hover:bg-[#632CE5]/15 border border-[#632CE5]/40 text-[#632CE5] text-[11px] font-bold flex items-center justify-center gap-2 cursor-pointer"
                    >
                      <Upload className="w-3.5 h-3.5" />
                      <span>
                        {project.svg.customSvgName
                          ? 'Trocar SVG do Corpo'
                          : 'Enviar Arquivo .SVG'}
                      </span>
                    </button>
                    {project.svg.customSvgName && (
                      <div className="text-[10px] text-[#632CE5] font-mono truncate text-center">
                        {project.svg.customSvgName}
                      </div>
                    )}
                    {svgError && (
                      <div className="text-[10px] text-[var(--error)]">{svgError}</div>
                    )}
                  </div>
                )}

                {(project.shapeMode === 'svg_preset' ||
                  project.shapeMode === 'svg_custom') && (
                  <div className="space-y-2">
                    <div className="flex items-center justify-between">
                      <span className="text-[10px] font-semibold text-[var(--workbench-muted)] flex items-center gap-1">
                        <RotateCw className="w-3 h-3" /> Rotação do SVG
                      </span>
                      <div className="flex gap-1">
                        {[0, 90, 180, 270].map((deg) => (
                          <button
                            key={deg}
                            onClick={() => updateSvg('svgRotationDeg', deg)}
                            className={`px-1.5 py-0.5 rounded text-[10px] font-mono font-bold cursor-pointer ${
                              project.svg.svgRotationDeg === deg
                                ? 'bg-[#632CE5] text-white'
                                : 'bg-[var(--surface-container-high)] text-[var(--workbench-muted)] hover:text-[var(--workbench-text)]'
                            }`}
                          >
                            {deg}°
                          </button>
                        ))}
                      </div>
                    </div>
                    <SliderRow
                      label="Suavização da Curva"
                      value={project.svg.simplifyDetail}
                      min={0.5}
                      max={2.4}
                      step={0.1}
                      display={project.svg.simplifyDetail.toFixed(1)}
                      onChange={(v) => updateSvg('simplifyDetail', v)}
                    />
                  </div>
                )}
              </div>
            )}
          </section>

          {/* 5. Quinas & Bordas */}
          <section className="bg-[var(--surface-container-low)] border border-[var(--surface-container-high)] rounded-xl overflow-hidden">
            <button
              onClick={() => toggleSection('corners')}
              className="w-full px-3 py-2.5 flex items-center justify-between text-left hover:bg-[var(--surface-container-high)] transition-colors cursor-pointer"
            >
              <span className="flex items-center gap-2 text-xs font-bold text-[var(--workbench-text)]">
                <Square className="w-3.5 h-3.5 text-[#632CE5]" />
                <span>Quinas & Bordas</span>
              </span>
              {openSections.corners ? (
                <ChevronUp className="w-4 h-4 text-[var(--workbench-muted)]" />
              ) : (
                <ChevronDown className="w-4 h-4 text-[var(--workbench-muted)]" />
              )}
            </button>

            {openSections.corners && (
              <div className="px-3 pb-3 pt-1 space-y-3 border-t border-[var(--surface-container-high)]">
                <div className="grid grid-cols-2 gap-1.5">
                  {CORNER_OPTIONS.map((c) => (
                    <button
                      key={c.id}
                      onClick={() =>
                        setProject((prev) => ({ ...prev, cornerStyle: c.id }))
                      }
                      className={`px-2.5 py-1.5 rounded-lg border text-left cursor-pointer ${
                        project.cornerStyle === c.id
                          ? 'bg-[#632CE5]/10 border-[#632CE5] text-[#632CE5]'
                          : 'bg-[var(--workbench-panel)] border-[var(--surface-container-high)] text-[var(--workbench-muted)] hover:text-[var(--workbench-text)]'
                      }`}
                    >
                      <div className="text-[11px] font-bold">{c.label}</div>
                      <div className="text-[9px] text-[var(--workbench-muted)]">
                        {project.lidType === 'slide' && c.id === 'scallop'
                          ? 'Borda externa'
                          : c.desc}
                      </div>
                    </button>
                  ))}
                </div>
                <SliderRow
                  label="Raio da Quina"
                  value={project.dimensions.cornerRadius}
                  min={2}
                  max={32}
                  step={1}
                  display={`${project.dimensions.cornerRadius} mm`}
                  onChange={(v) => updateDims('cornerRadius', v)}
                />
                <SliderRow
                  label="Chanfro / Bevel Externo"
                  value={project.dimensions.bevelSize}
                  min={0}
                  max={3.2}
                  step={0.2}
                  display={`${project.dimensions.bevelSize.toFixed(1)} mm`}
                  onChange={(v) => updateDims('bevelSize', v)}
                />
                {project.cornerStyle === 'scallop' && (
                  <SliderRow
                    label="Quantidade de Ondas"
                    value={project.dimensions.scallopCount}
                    min={2}
                    max={6}
                    step={1}
                    display={`${project.dimensions.scallopCount}×`}
                    onChange={(v) => updateDims('scallopCount', v)}
                  />
                )}
              </div>
            )}
          </section>

          {/* 6. Dimensões & Divisórias Ajustáveis */}
          <section className="bg-[var(--surface-container-low)] border border-[var(--surface-container-high)] rounded-xl overflow-hidden">
            <button
              onClick={() => toggleSection('dims')}
              className="w-full px-3 py-2.5 flex items-center justify-between text-left hover:bg-[var(--surface-container-high)] transition-colors cursor-pointer"
            >
              <span className="flex items-center gap-2 text-xs font-bold text-[var(--workbench-text)]">
                <Ruler className="w-3.5 h-3.5 text-[#632CE5]" />
                <span>Dimensões & Divisórias</span>
              </span>
              {openSections.dims ? (
                <ChevronUp className="w-4 h-4 text-[var(--workbench-muted)]" />
              ) : (
                <ChevronDown className="w-4 h-4 text-[var(--workbench-muted)]" />
              )}
            </button>

            {openSections.dims && (
              <div className="px-3 pb-3 pt-1 space-y-2.5 border-t border-[var(--surface-container-high)]">
                <div>
                  <label className="text-[10px] font-semibold text-[var(--workbench-muted)] block mb-1.5 flex items-center gap-1">
                    <Layers className="w-3 h-3" /> Divisórias Internas (arraste no 3D)
                  </label>
                  <div className="grid grid-cols-4 gap-1.5">
                    {([1, 2, 3, 4] as const).map((n) => (
                      <button
                        key={n}
                        onClick={() => setCompartments(n)}
                        className={`py-1.5 rounded-lg border text-[11px] font-bold cursor-pointer ${
                          project.dimensions.compartments === n
                            ? 'bg-[#632CE5] text-white border-[#632CE5]'
                            : 'bg-[var(--workbench-panel)] border-[var(--surface-container-high)] text-[var(--workbench-muted)] hover:text-[var(--workbench-text)]'
                        }`}
                      >
                        {n}
                      </button>
                    ))}
                  </div>
                </div>

                {project.dimensions.compartments > 1 && (
                  <div className="bg-[var(--workbench-panel)] border border-[var(--surface-container-high)] rounded-lg p-2 space-y-2">
                    <div className="flex items-center justify-between text-[10px]">
                      <span className="text-[var(--workbench-muted)] font-semibold">
                        Posição das Divisórias
                      </span>
                      <button
                        onClick={() =>
                          updateDims(
                            'dividerPositions',
                            evenDividerPositions(project.dimensions.compartments)
                          )
                        }
                        className="text-[#632CE5] hover:text-[var(--workbench-accent-hover)] font-bold cursor-pointer"
                      >
                        Igualar
                      </button>
                    </div>
                    {project.dimensions.dividerPositions.map((pos, idx) => {
                      const innerLen = Math.max(
                        40,
                        computedDims.length - project.dimensions.wallThickness * 2
                      );
                      return (
                        <SliderRow
                          key={idx}
                          label={`Divisória ${idx + 1}`}
                          value={pos}
                          min={0.12}
                          max={0.88}
                          step={0.01}
                          display={`${Math.round(pos * innerLen)} mm (${Math.round(pos * 100)}%)`}
                          onChange={(v) => updateDividerAt(idx, v)}
                        />
                      );
                    })}
                  </div>
                )}

                <SliderRow
                  label="Comprimento (X)"
                  value={project.dimensions.length}
                  min={120}
                  max={240}
                  step={1}
                  display={`${project.dimensions.length} mm`}
                  onChange={(v) => updateDims('length', v)}
                />
                <SliderRow
                  label="Largura (Y)"
                  value={project.dimensions.width}
                  min={48}
                  max={120}
                  step={1}
                  display={`${project.dimensions.width} mm`}
                  onChange={(v) => updateDims('width', v)}
                />
                <SliderRow
                  label="Altura da Base (Z)"
                  value={project.dimensions.height}
                  min={20}
                  max={60}
                  step={1}
                  display={`${project.dimensions.height} mm`}
                  onChange={(v) => updateDims('height', v)}
                />
                <SliderRow
                  label="Espessura da Parede"
                  value={project.dimensions.wallThickness}
                  min={1.6}
                  max={5.5}
                  step={0.2}
                  display={`${project.dimensions.wallThickness.toFixed(1)} mm`}
                  onChange={(v) => updateDims('wallThickness', v)}
                />
                <SliderRow
                  label="Espessura do Fundo"
                  value={project.dimensions.floorThickness}
                  min={1.6}
                  max={5.0}
                  step={0.2}
                  display={`${project.dimensions.floorThickness.toFixed(1)} mm`}
                  onChange={(v) => updateDims('floorThickness', v)}
                />
                <SliderRow
                  label="Altura da Tampa"
                  value={project.dimensions.lidHeight}
                  min={6}
                  max={20}
                  step={1}
                  display={`${project.dimensions.lidHeight} mm`}
                  onChange={(v) => updateDims('lidHeight', v)}
                />
                <SliderRow
                  label={
                    project.lidType === 'slide'
                      ? 'Folga das Canaletas (Slide)'
                      : 'Folga (Encaixe / Dobradiça)'
                  }
                  value={
                    project.lidType === 'slide'
                      ? Math.max(0.2, Math.min(0.3, project.dimensions.lidClearance))
                      : project.dimensions.lidClearance
                  }
                  min={project.lidType === 'slide' ? 0.2 : 0.15}
                  max={project.lidType === 'slide' ? 0.3 : 0.8}
                  step={project.lidType === 'slide' ? 0.01 : 0.05}
                  display={`${(project.lidType === 'slide'
                    ? Math.max(0.2, Math.min(0.3, project.dimensions.lidClearance))
                    : project.dimensions.lidClearance
                  ).toFixed(2)} mm`}
                  onChange={(v) => updateDims('lidClearance', v)}
                />

                <label className="flex items-center gap-2 text-[11px] text-[var(--on-surface-variant)] cursor-pointer pt-1">
                  <input
                    type="checkbox"
                    checked={project.showSideGrips}
                    onChange={(e) =>
                      setProject((prev) => ({
                        ...prev,
                        showSideGrips: e.target.checked,
                      }))
                    }
                    className="accent-[#632CE5] rounded"
                  />
                  <span>Frisos Antiderrapantes nas Laterais</span>
                </label>
              </div>
            )}
          </section>

          {/* 7. Luz LED Opcional (Compartimento Inferior) */}
          <section className="bg-[var(--surface-container-low)] border border-[var(--surface-container-high)] rounded-xl overflow-hidden">
            <button
              onClick={() => toggleSection('led')}
              className="w-full px-3 py-2.5 flex items-center justify-between text-left hover:bg-[var(--surface-container-high)] transition-colors cursor-pointer"
            >
              <span className="flex items-center gap-2 text-xs font-bold text-[var(--workbench-text)]">
                <Lightbulb className="w-3.5 h-3.5 text-[#632CE5]" />
                <span>Luz LED (Base)</span>
                {ledBay.enabled && (
                  <span className="px-1.5 py-0.5 rounded bg-[#632CE5]/10 text-[#632CE5] text-[9px] font-black uppercase">
                    Ativo
                  </span>
                )}
              </span>
              {openSections.led ? (
                <ChevronUp className="w-4 h-4 text-[var(--workbench-muted)]" />
              ) : (
                <ChevronDown className="w-4 h-4 text-[var(--workbench-muted)]" />
              )}
            </button>

            {openSections.led && (
              <div className="px-3 pb-3 pt-2 space-y-3 border-t border-[var(--surface-container-high)]">
                <div className="flex items-center justify-between gap-2">
                  <label className="flex items-center gap-2 text-[11px] font-bold text-[var(--workbench-text)] cursor-pointer">
                    <input
                      type="checkbox"
                      checked={ledBay.enabled}
                      onChange={(e) => {
                        const checked = e.target.checked;
                        updateLedBay({ enabled: checked });
                        if (checked) {
                          setCameraView('bottom');
                        }
                      }}
                      className="accent-[#632CE5] rounded"
                    />
                    <span>Adicionar encaixe LED embaixo</span>
                  </label>
                  <button
                    onClick={() => setCameraView('bottom')}
                    className="px-2 py-1 rounded-lg bg-[var(--surface-container-high)] hover:bg-[var(--surface-container-highest)] text-[var(--workbench-text)] text-[10px] font-bold border border-[var(--outline-variant)] cursor-pointer shrink-0"
                  >
                    Ver por Baixo
                  </button>
                </div>

                {ledBay.enabled && (
                  <>
                    <div className="grid grid-cols-3 gap-1.5">
                      {LED_BAY_PRESETS.map((preset) => {
                        const isMatch =
                          ledBay.shape === preset.patch.shape &&
                          ledBay.length === preset.patch.length &&
                          ledBay.depth === preset.patch.depth;
                        return (
                          <button
                            key={preset.id}
                            onClick={() => updateLedBay(preset.patch)}
                            className={`p-1.5 rounded-lg border text-center cursor-pointer transition-colors ${
                              isMatch
                                ? 'bg-[#632CE5]/10 border-[#632CE5] text-[#632CE5]'
                                : 'bg-[var(--workbench-panel)] border-[var(--surface-container-high)] text-[var(--workbench-muted)] hover:text-[var(--workbench-text)]'
                            }`}
                          >
                            <div className="text-[10px] font-bold leading-tight">{preset.label}</div>
                            <div className="text-[9px] opacity-75">{preset.desc}</div>
                          </button>
                        );
                      })}
                    </div>

                    <div className="grid grid-cols-2 gap-1.5">
                      {(
                        [
                          { id: 'round', label: 'Redondo (Disco)' },
                          { id: 'rect', label: 'Retangular (Barra)' },
                        ] as { id: LedBayShape; label: string }[]
                      ).map((opt) => (
                        <button
                          key={opt.id}
                          onClick={() => updateLedBay({ shape: opt.id })}
                          className={`py-1.5 rounded-lg border text-[10px] font-bold cursor-pointer ${
                            ledBay.shape === opt.id
                              ? 'bg-[#632CE5] text-white border-[#632CE5]'
                              : 'bg-[var(--workbench-panel)] border-[var(--surface-container-high)] text-[var(--workbench-muted)] hover:text-[var(--workbench-text)]'
                          }`}
                        >
                          {opt.label}
                        </button>
                      ))}
                    </div>

                    <SliderRow
                      label={ledBay.shape === 'round' ? 'Diâmetro da Luz' : 'Comprimento'}
                      value={ledBay.length}
                      min={18}
                      max={90}
                      step={1}
                      display={`${ledBay.length} mm`}
                      onChange={(v) => updateLedBay({ length: v })}
                    />

                    {ledBay.shape === 'rect' && (
                      <SliderRow
                        label="Largura da Barra"
                        value={ledBay.width}
                        min={14}
                        max={58}
                        step={1}
                        display={`${ledBay.width} mm`}
                        onChange={(v) => updateLedBay({ width: v })}
                      />
                    )}

                    <SliderRow
                      label="Profundidade"
                      value={ledBay.depth}
                      min={5}
                      max={16}
                      step={0.5}
                      display={`${ledBay.depth.toFixed(1)} mm`}
                      onChange={(v) => updateLedBay({ depth: v })}
                    />

                    <SliderRow
                      label="Folga de Encaixe"
                      value={ledBay.clearance}
                      min={0.1}
                      max={0.6}
                      step={0.05}
                      display={`${ledBay.clearance.toFixed(2)} mm`}
                      onChange={(v) => updateLedBay({ clearance: v })}
                    />

                    <div className="space-y-1">
                      <span className="text-[10px] font-semibold text-[var(--workbench-muted)]">Posição na Base</span>
                      <div className="grid grid-cols-3 gap-1.5">
                        {(
                          [
                            { id: 'left', label: 'Esquerda' },
                            { id: 'center', label: 'Centro' },
                            { id: 'right', label: 'Direita' },
                          ] as { id: LedBayPosition; label: string }[]
                        ).map((pos) => (
                          <button
                            key={pos.id}
                            onClick={() => updateLedBay({ position: pos.id })}
                            className={`py-1.5 rounded-lg border text-[10px] font-bold cursor-pointer ${
                              ledBay.position === pos.id
                                ? 'bg-[#632CE5] text-white border-[#632CE5]'
                                : 'bg-[var(--workbench-panel)] border-[var(--surface-container-high)] text-[var(--workbench-muted)] hover:text-[var(--workbench-text)]'
                            }`}
                          >
                            {pos.label}
                          </button>
                        ))}
                      </div>
                    </div>

                    <div className="space-y-2 pt-1">
                      <label className="flex items-center gap-2 text-[11px] text-[var(--on-surface-variant)] cursor-pointer">
                        <input
                          type="checkbox"
                          checked={ledBay.wireSlot}
                          onChange={(e) => updateLedBay({ wireSlot: e.target.checked })}
                          className="accent-[#632CE5] rounded"
                        />
                        <span>Canal frontal p/ fio ou botão</span>
                      </label>

                      <div className="flex items-center justify-between gap-2">
                        <label className="flex items-center gap-2 text-[11px] text-[var(--on-surface-variant)] cursor-pointer">
                          <input
                            type="checkbox"
                            checked={ledBay.showPreview}
                            onChange={(e) => updateLedBay({ showPreview: e.target.checked })}
                            className="accent-[#632CE5] rounded"
                          />
                          <span>Prévia acesa (não exportada)</span>
                        </label>
                        {ledBay.showPreview && (
                          <input
                            type="color"
                            value={ledBay.previewColor}
                            onChange={(e) => updateLedBay({ previewColor: e.target.value })}
                            className="w-6 h-6 rounded border border-[var(--outline-variant)] bg-transparent cursor-pointer"
                            title="Cor da luz na prévia"
                          />
                        )}
                      </div>
                    </div>

                    <p className="text-[10px] text-[var(--workbench-muted)] leading-relaxed">
                      Inclui 4 travas internas por pressão e recorte lateral para retirar a luz com facilidade na troca de bateria. A altura interna dos lápis é mantida intacta.
                    </p>
                  </>
                )}
              </div>
            )}
          </section>

          {/* 8. Furo de Chaveiro na Lateral */}
          <section className="bg-[var(--surface-container-low)] border border-[var(--surface-container-high)] rounded-xl overflow-hidden">
            <button
              onClick={() => toggleSection('keychain')}
              className="w-full px-3 py-2.5 flex items-center justify-between text-left hover:bg-[var(--surface-container-high)] transition-colors cursor-pointer"
            >
              <span className="flex items-center gap-2 text-xs font-bold text-[var(--workbench-text)]">
                <Link2 className="w-3.5 h-3.5 text-[#632CE5]" />
                <span>Chaveiro (Lateral)</span>
                {keychain.enabled && (
                  <span className="px-1.5 py-0.5 rounded bg-[#632CE5]/10 text-[#632CE5] text-[9px] font-black uppercase">
                    Ativo
                  </span>
                )}
              </span>
              {openSections.keychain ? (
                <ChevronUp className="w-4 h-4 text-[var(--workbench-muted)]" />
              ) : (
                <ChevronDown className="w-4 h-4 text-[var(--workbench-muted)]" />
              )}
            </button>

            {openSections.keychain && (
              <div className="px-3 pb-3 pt-2 space-y-3 border-t border-[var(--surface-container-high)]">
                <label className="flex items-center gap-2 text-[11px] font-bold text-[var(--workbench-text)] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={keychain.enabled}
                    onChange={(e) => {
                      const checked = e.target.checked;
                      updateKeychain({ enabled: checked });
                      if (checked) {
                        setCameraView('iso');
                      }
                    }}
                    className="accent-[#632CE5] rounded"
                  />
                  <span>Adicionar furo de chaveiro embutido</span>
                </label>

                {keychain.enabled && (
                  <>
                    <div className="grid grid-cols-3 gap-1.5">
                      {KEYCHAIN_PRESETS.map((preset) => {
                        const isMatch =
                          keychain.style === preset.patch.style &&
                          keychain.holeDiameter === preset.patch.holeDiameter &&
                          keychain.rimThickness === preset.patch.rimThickness;
                        return (
                          <button
                            key={preset.id}
                            onClick={() => updateKeychain(preset.patch)}
                            className={`p-1.5 rounded-lg border text-center cursor-pointer transition-colors ${
                              isMatch
                                ? 'bg-[#632CE5]/10 border-[#632CE5] text-[#632CE5]'
                                : 'bg-[var(--workbench-panel)] border-[var(--surface-container-high)] text-[var(--workbench-muted)] hover:text-[var(--workbench-text)]'
                            }`}
                          >
                            <div className="text-[10px] font-bold leading-tight">{preset.label}</div>
                            <div className="text-[9px] opacity-75">{preset.desc}</div>
                          </button>
                        );
                      })}
                    </div>

                    <div className="space-y-1">
                      <span className="text-[10px] font-semibold text-[var(--workbench-muted)]">Lateral do Estojo</span>
                      <div className="grid grid-cols-2 gap-1.5">
                        {(
                          [
                            { id: 'left', label: 'Esquerda (-X)' },
                            { id: 'right', label: 'Direita (+X)' },
                          ] as { id: KeychainSide; label: string }[]
                        ).map((opt) => (
                          <button
                            key={opt.id}
                            onClick={() => updateKeychain({ side: opt.id })}
                            className={`py-1.5 rounded-lg border text-[10px] font-bold cursor-pointer ${
                              keychain.side === opt.id
                                ? 'bg-[#632CE5] text-white border-[#632CE5]'
                                : 'bg-[var(--workbench-panel)] border-[var(--surface-container-high)] text-[var(--workbench-muted)] hover:text-[var(--workbench-text)]'
                            }`}
                          >
                            {opt.label}
                          </button>
                        ))}
                      </div>
                      {project.lidType === 'slide' && keychain.side === 'right' && (
                        <p className="text-[10px] text-amber-700 leading-snug pt-0.5">
                          No modo Slide, a argola direita fica posicionada abaixo do trilho para não bloquear a saída da tampa.
                        </p>
                      )}
                    </div>

                    <div className="space-y-1">
                      <span className="text-[10px] font-semibold text-[var(--workbench-muted)]">Posição na Lateral</span>
                      <div className="grid grid-cols-3 gap-1.5">
                        {(
                          [
                            { id: 'front', label: 'Frente' },
                            { id: 'center', label: 'Centro' },
                            { id: 'back', label: 'Trás' },
                          ] as { id: KeychainPosY; label: string }[]
                        ).map((pos) => (
                          <button
                            key={pos.id}
                            onClick={() => updateKeychain({ posY: pos.id })}
                            className={`py-1.5 rounded-lg border text-[10px] font-bold cursor-pointer ${
                              keychain.posY === pos.id
                                ? 'bg-[#632CE5] text-white border-[#632CE5]'
                                : 'bg-[var(--workbench-panel)] border-[var(--surface-container-high)] text-[var(--workbench-muted)] hover:text-[var(--workbench-text)]'
                            }`}
                          >
                            {pos.label}
                          </button>
                        ))}
                      </div>
                    </div>

                    <div className="space-y-1">
                      <span className="text-[10px] font-semibold text-[var(--workbench-muted)]">Altura na Parede</span>
                      <div className="grid grid-cols-3 gap-1.5">
                        {(
                          [
                            { id: 'bottom', label: 'Base (Z=0)' },
                            { id: 'middle', label: 'Meio' },
                            { id: 'top', label: 'Topo' },
                          ] as { id: KeychainMountHeight; label: string }[]
                        ).map((h) => (
                          <button
                            key={h.id}
                            onClick={() => updateKeychain({ mountHeight: h.id })}
                            className={`py-1.5 rounded-lg border text-[10px] font-bold cursor-pointer ${
                              keychain.mountHeight === h.id
                                ? 'bg-[#632CE5] text-white border-[#632CE5]'
                                : 'bg-[var(--workbench-panel)] border-[var(--surface-container-high)] text-[var(--workbench-muted)] hover:text-[var(--workbench-text)]'
                            }`}
                          >
                            {h.label}
                          </button>
                        ))}
                      </div>
                    </div>

                    <div className="grid grid-cols-2 gap-1.5">
                      {(
                        [
                          { id: 'round', label: 'Redonda' },
                          { id: 'teardrop', label: 'Gota Reforçada' },
                        ] as { id: KeychainStyle; label: string }[]
                      ).map((opt) => (
                        <button
                          key={opt.id}
                          onClick={() => updateKeychain({ style: opt.id })}
                          className={`py-1.5 rounded-lg border text-[10px] font-bold cursor-pointer ${
                            keychain.style === opt.id
                              ? 'bg-[#632CE5] text-white border-[#632CE5]'
                              : 'bg-[var(--workbench-panel)] border-[var(--surface-container-high)] text-[var(--workbench-muted)] hover:text-[var(--workbench-text)]'
                          }`}
                        >
                          {opt.label}
                        </button>
                      ))}
                    </div>

                    <SliderRow
                      label="Diâmetro do Furo"
                      value={keychain.holeDiameter}
                      min={3.0}
                      max={10.0}
                      step={0.5}
                      display={`${keychain.holeDiameter.toFixed(1)} mm`}
                      onChange={(v) => updateKeychain({ holeDiameter: v })}
                    />

                    <SliderRow
                      label="Borda / Parede da Argola"
                      value={keychain.rimThickness}
                      min={2.2}
                      max={7.0}
                      step={0.2}
                      display={`${keychain.rimThickness.toFixed(1)} mm`}
                      onChange={(v) => updateKeychain({ rimThickness: v })}
                    />

                    <SliderRow
                      label="Espessura (Altura Z)"
                      value={keychain.thickness}
                      min={3.0}
                      max={10.0}
                      step={0.2}
                      display={`${keychain.thickness.toFixed(1)} mm`}
                      onChange={(v) => updateKeychain({ thickness: v })}
                    />

                    <p className="text-[10px] text-[var(--workbench-muted)] leading-relaxed">
                      Na posição <strong>Base (Z=0)</strong> a argola imprime apoiada na mesa sem suportes; em Meio/Topo ela ganha reforço inclinado de 45° automaticamente.
                    </p>
                  </>
                )}
              </div>
            )}
          </section>

          {/* 9. Tampa & Paleta de Cores */}
          <section className="bg-[var(--surface-container-low)] border border-[var(--surface-container-high)] rounded-xl overflow-hidden">
            <button
              onClick={() => toggleSection('colors')}
              className="w-full px-3 py-2.5 flex items-center justify-between text-left hover:bg-[var(--surface-container-high)] transition-colors cursor-pointer"
            >
              <span className="flex items-center gap-2 text-xs font-bold text-[var(--workbench-text)]">
                <Palette className="w-3.5 h-3.5 text-[#632CE5]" />
                <span>Tampa & Cores</span>
              </span>
              {openSections.colors ? (
                <ChevronUp className="w-4 h-4 text-[var(--workbench-muted)]" />
              ) : (
                <ChevronDown className="w-4 h-4 text-[var(--workbench-muted)]" />
              )}
            </button>

            {openSections.colors && (
              <div className="px-3 pb-3 pt-1 space-y-3 border-t border-[var(--surface-container-high)]">
                <div className="grid grid-cols-2 gap-1.5">
                  {(
                    [
                      { id: 'closed', label: 'Fechada' },
                      { id: 'open', label: 'Aberta' },
                      { id: 'exploded', label: 'Explodida' },
                      { id: 'none', label: 'Sem Tampa' },
                    ] as { id: LidMode; label: string }[]
                  ).map((m) => (
                    <button
                      key={m.id}
                      onClick={() => setProject((prev) => ({ ...prev, lidMode: m.id }))}
                      className={`py-1.5 rounded-lg border text-[11px] font-bold cursor-pointer ${
                        project.lidMode === m.id
                          ? 'bg-[#632CE5] text-white border-[#632CE5]'
                          : 'bg-[var(--workbench-panel)] border-[var(--surface-container-high)] text-[var(--workbench-muted)] hover:text-[var(--workbench-text)]'
                      }`}
                    >
                      {m.label}
                    </button>
                  ))}
                </div>

                <div className="grid grid-cols-3 gap-1.5">
                  {PENCIL_CASE_PALETTES.map((pal) => (
                    <button
                      key={pal.id}
                      onClick={() =>
                        setProject((prev) => ({
                          ...prev,
                          colors: {
                            baseColor: pal.baseColor,
                            lidColor: pal.lidColor,
                            nameColor: pal.nameColor,
                            dividerColor: pal.dividerColor,
                          },
                        }))
                      }
                      className="p-1.5 rounded-lg bg-[var(--workbench-panel)] border border-[var(--surface-container-high)] hover:border-[var(--outline)] cursor-pointer"
                    >
                      <div className="flex h-3 rounded overflow-hidden mb-1">
                        <span className="flex-1" style={{ backgroundColor: pal.baseColor }} />
                        <span className="flex-1" style={{ backgroundColor: pal.lidColor }} />
                        <span className="flex-1" style={{ backgroundColor: pal.nameColor }} />
                      </div>
                      <span className="text-[10px] font-bold text-[var(--on-surface-variant)] block truncate">
                        {pal.label}
                      </span>
                    </button>
                  ))}
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <ColorField
                    label="Base"
                    value={project.colors.baseColor}
                    onChange={(v) => updateColors('baseColor', v)}
                  />
                  <ColorField
                    label="Tampa"
                    value={project.colors.lidColor}
                    onChange={(v) => updateColors('lidColor', v)}
                  />
                  <ColorField
                    label="Nome 3D"
                    value={project.colors.nameColor}
                    onChange={(v) => updateColors('nameColor', v)}
                  />
                  <ColorField
                    label="Divisória"
                    value={project.colors.dividerColor}
                    onChange={(v) => updateColors('dividerColor', v)}
                  />
                </div>
              </div>
            )}
          </section>
        </div>

        {/* Sticky Export Bar */}
        <div className="p-3 bg-[var(--workbench-panel)] border-t border-[var(--surface-container-high)] space-y-2 shrink-0">
          <div className="grid grid-cols-3 gap-1.5">
            <button
              onClick={() => onExportSTL('base')}
              className="py-1.5 px-2 rounded-lg bg-[var(--surface-container-high)] hover:bg-[var(--surface-container-highest)] text-[var(--workbench-text)] text-[10px] font-bold border border-[var(--outline-variant)] flex items-center justify-center gap-1 cursor-pointer"
            >
              <Download className="w-3 h-3" />
              <span>STL Base</span>
            </button>
            <button
              onClick={() => onExportSTL('lid')}
              disabled={project.lidMode === 'none'}
              className="py-1.5 px-2 rounded-lg bg-[var(--surface-container-high)] hover:bg-[var(--surface-container-highest)] disabled:opacity-40 text-[var(--workbench-text)] text-[10px] font-bold border border-[var(--outline-variant)] flex items-center justify-center gap-1 cursor-pointer"
            >
              <Download className="w-3 h-3" />
              <span>STL Tampa</span>
            </button>
            <button
              onClick={() => onExportSTL('all')}
              className="py-1.5 px-2 rounded-lg bg-[var(--surface-container-high)] hover:bg-[var(--surface-container-highest)] text-[var(--workbench-text)] text-[10px] font-bold border border-[var(--outline-variant)] flex items-center justify-center gap-1 cursor-pointer"
            >
              <Download className="w-3 h-3" />
              <span>STL Tudo</span>
            </button>
          </div>

          <button
            onClick={onExport3MF}
            disabled={isExporting}
            className="w-full py-2.5 px-3 rounded-lg bg-[var(--primary)] hover:bg-[var(--workbench-accent-hover)] text-[var(--on-primary)] text-xs font-bold shadow-md flex items-center justify-center gap-2 transition-all active:scale-[0.99] cursor-pointer disabled:opacity-60"
          >
            <Download className="w-4 h-4" />
            <span>
              {isExporting ? 'Gerando 3MF...' : 'Baixar 3MF Multicolor (Bambu/Orca)'}
            </span>
          </button>
        </div>
      </aside>

      {/* Right Interactive 3D Viewport */}
      <main className="flex-1 h-[50vh] md:h-full relative overflow-hidden">
        <EstojoPersonalizadoCanvas
          project={project}
          cameraView={cameraView}
          setCameraView={setCameraView}
          onLidModeChange={(mode) => setProject((prev) => ({ ...prev, lidMode: mode }))}
          onDragName={(ox, oy) =>
            setProject((prev) => ({
              ...prev,
              name: { ...prev.name, offsetX: ox, offsetY: oy },
            }))
          }
          onDragIcon={(ox, oy) =>
            setProject((prev) => ({
              ...prev,
              lidIcon: { ...prev.lidIcon, offsetX: ox, offsetY: oy },
            }))
          }
          onDragDivider={updateDividerAt}
          onDimensionsComputed={(dims) =>
            setComputedDims((prev) =>
              prev.length === dims.length && prev.width === dims.width ? prev : dims
            )
          }
        />
      </main>
    </div>
  );
};

interface SliderRowProps {
  label: string;
  value: number;
  min: number;
  max: number;
  step: number;
  display: string;
  onChange: (value: number) => void;
}

const SliderRow: React.FC<SliderRowProps> = ({
  label,
  value,
  min,
  max,
  step,
  display,
  onChange,
}) => (
  <div>
    <div className="flex items-center justify-between text-[10px] mb-1">
      <span className="font-semibold text-[var(--workbench-muted)]">{label}</span>
      <span className="font-mono font-bold text-[var(--workbench-text)]">{display}</span>
    </div>
    <input
      type="range"
      min={min}
      max={max}
      step={step}
      value={value}
      onChange={(e) => onChange(parseFloat(e.target.value))}
      className="w-full h-1.5 bg-[var(--surface-container-high)] rounded-lg appearance-none cursor-pointer accent-[#632CE5]"
    />
  </div>
);

interface ColorFieldProps {
  label: string;
  value: string;
  onChange: (value: string) => void;
}

const ColorField: React.FC<ColorFieldProps> = ({ label, value, onChange }) => (
  <label className="flex items-center gap-2 bg-[var(--workbench-panel)] border border-[var(--surface-container-high)] rounded-lg px-2 py-1.5 cursor-pointer">
    <input
      type="color"
      value={value}
      onChange={(e) => onChange(e.target.value)}
      className="w-5 h-5 rounded border-0 bg-transparent cursor-pointer"
    />
    <span className="text-[10px] font-bold text-[var(--on-surface-variant)] flex-1">{label}</span>
    <span className="text-[9px] font-mono text-[var(--workbench-muted)] uppercase">{value}</span>
  </label>
);
