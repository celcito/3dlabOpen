import React, { useState, useEffect } from 'react';
import {
  Printer,
  X,
  CheckCircle2,
  AlertTriangle,
  Sparkles,
  Layers,
  Shield,
  Award,
  Type,
  Thermometer,
  Flame,
  Ruler,
  LampDesk,
  Grid3X3,
} from 'lucide-react';
type AppMode = 'interlock' | 'medal' | 'drafting' | 'lamp' | 'puzzle';

interface PrintTipsModalProps {
  isOpen: boolean;
  onClose: () => void;
  activeMode: AppMode;
}

type MaterialChoice = 'pla' | 'petg';

export const PrintTipsModal: React.FC<PrintTipsModalProps> = ({
  isOpen,
  onClose,
  activeMode: initialActiveMode,
}) => {
  const [selectedMode, setSelectedMode] = useState<AppMode>(initialActiveMode);
  const [selectedMaterial, setSelectedMaterial] = useState<MaterialChoice>('pla');

  // Keep internal tab in sync when opened from a specific mode
  useEffect(() => {
    if (isOpen) {
      setSelectedMode(initialActiveMode);
    }
  }, [isOpen, initialActiveMode]);

  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 bg-black/40 backdrop-blur-sm z-50 flex items-center justify-center p-3 sm:p-4 animate-in fade-in duration-200"
      onClick={onClose}
    >
      <div
        className="bg-[var(--workbench-panel)] border border-[var(--surface-container-high)] rounded-2xl max-w-2xl w-full p-4 sm:p-6 shadow-2xl space-y-4 max-h-[90vh] flex flex-col"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between border-b border-[var(--surface-container-high)] pb-3.5 shrink-0">
          <div className="flex items-center gap-2.5">
            <div
              className={`p-2 rounded-xl ${
                selectedMode === 'medal'
                  ? 'bg-amber-500/10 text-amber-600 border border-amber-500/20'
                  : selectedMode === 'drafting' || selectedMode === 'lamp' || selectedMode === 'puzzle'
                  ? 'bg-[#632CE5]/10 text-[#632CE5] border border-[#632CE5]/25'
                  : 'bg-sky-50 text-sky-600 border border-sky-500/20'
              }`}
            >
              <Printer className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base sm:text-lg font-extrabold text-[var(--workbench-text)] flex items-center gap-2">
                Dicas de Impressão 3D & Fatiamento
              </h2>
              <p className="text-xs text-zinc-500">
                Parâmetros recomendados para Bambu Lab, Prusa, Creality e Voron
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 rounded-lg text-zinc-500 hover:text-[var(--workbench-text)] hover:bg-[var(--surface-container-high)] transition-colors cursor-pointer"
            aria-label="Fechar dicas de impressão"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Mode Selector Tabs (Letra vs Medalha vs Réguas & Stencil vs Luminária SVG vs Puzzle) */}
        <div className="grid grid-cols-2 sm:grid-cols-5 gap-1.5 bg-[var(--surface-container-high)]/60 p-1.5 rounded-xl border border-[var(--surface-container-high)] shrink-0">
          <button
            type="button"
            onClick={() => setSelectedMode('interlock')}
            className={`flex items-center justify-center gap-1.5 py-2 px-2 rounded-lg text-xs font-bold transition-all cursor-pointer whitespace-nowrap ${
              selectedMode === 'interlock'
                ? 'bg-sky-500 text-white shadow-md shadow-sky-500/10'
                : 'text-zinc-500 hover:text-[var(--workbench-text)]'
            }`}
          >
            <Type className="w-3.5 h-3.5" />
            <span>Letra Encaixe</span>
          </button>

          <button
            type="button"
            onClick={() => setSelectedMode('medal')}
            className={`flex items-center justify-center gap-1.5 py-2 px-2 rounded-lg text-xs font-bold transition-all cursor-pointer whitespace-nowrap ${
              selectedMode === 'medal'
                ? 'bg-amber-500 text-white shadow-md shadow-amber-500/10'
                : 'text-zinc-500 hover:text-[var(--workbench-text)]'
            }`}
          >
            <Award className="w-3.5 h-3.5" />
            <span>Medalha 3D</span>
          </button>

          <button
            type="button"
            onClick={() => setSelectedMode('drafting')}
            className={`flex items-center justify-center gap-1.5 py-2 px-2 rounded-lg text-xs font-bold transition-all cursor-pointer whitespace-nowrap ${
              selectedMode === 'drafting'
                ? 'bg-[#632CE5] text-white shadow-md shadow-[#632CE5]/10'
                : 'text-zinc-500 hover:text-[var(--workbench-text)]'
            }`}
          >
            <Ruler className="w-3.5 h-3.5" />
            <span>Réguas & Stencil</span>
          </button>

          <button
            type="button"
            onClick={() => setSelectedMode('lamp')}
            className={`flex items-center justify-center gap-1.5 py-2 px-2 rounded-lg text-xs font-bold transition-all cursor-pointer whitespace-nowrap ${
              selectedMode === 'lamp'
                ? 'bg-[#632CE5] text-white shadow-md shadow-[#632CE5]/10'
                : 'text-zinc-500 hover:text-[var(--workbench-text)]'
            }`}
          >
            <LampDesk className="w-3.5 h-3.5" />
            <span>Luminária SVG</span>
          </button>

          <button
            type="button"
            onClick={() => setSelectedMode('puzzle')}
            className={`flex items-center justify-center gap-1.5 py-2 px-2 rounded-lg text-xs font-bold transition-all cursor-pointer whitespace-nowrap ${
              selectedMode === 'puzzle'
                ? 'bg-[#632CE5] text-white shadow-md shadow-[#632CE5]/10'
                : 'text-zinc-500 hover:text-[var(--workbench-text)]'
            }`}
          >
            <Grid3X3 className="w-3.5 h-3.5" />
            <span>Puzzle</span>
          </button>
        </div>

        {/* Scrollable Content Body */}
        <div className="space-y-4 text-xs text-[var(--on-surface-variant)] leading-relaxed overflow-y-auto pr-1 flex-1">
          {/* Material Selector (PLA vs PETG) */}
          <div className="rounded-xl bg-[var(--surface-container-high)]/60 border border-[var(--surface-container-high)] p-3 space-y-2.5">
            <div className="flex items-center justify-between">
              <span className="font-bold text-[var(--workbench-text)] flex items-center gap-1.5 text-xs">
                <Thermometer className="w-4 h-4 text-[#632CE5]" />
                1. Recomendação de Material:
              </span>
              <div className="flex items-center gap-1 bg-[var(--surface-container-high)]/50 p-0.5 rounded-lg border border-[var(--surface-container-high)]">
                <button
                  type="button"
                  onClick={() => setSelectedMaterial('pla')}
                  className={`px-2.5 py-1 rounded-md font-bold text-[11px] transition-all cursor-pointer ${
                    selectedMaterial === 'pla'
                      ? 'bg-[#632CE5] text-white shadow-xs'
                      : 'text-zinc-500 hover:text-[var(--workbench-text)]'
                  }`}
                >
                  PLA (Recomendado)
                </button>
                <button
                  type="button"
                  onClick={() => setSelectedMaterial('petg')}
                  className={`px-2.5 py-1 rounded-md font-bold text-[11px] transition-all cursor-pointer ${
                    selectedMaterial === 'petg'
                      ? 'bg-amber-500 text-white shadow-xs'
                      : 'text-zinc-500 hover:text-[var(--workbench-text)]'
                  }`}
                >
                  PETG (Resistente)
                </button>
              </div>
            </div>

            {selectedMaterial === 'pla' ? (
              <div className="space-y-2 text-[11px]">
                <div className="flex items-start gap-2 text-[var(--on-surface-variant)] bg-[#632CE5]/5 border border-[#632CE5]/25 p-2.5 rounded-lg">
                  <CheckCircle2 className="w-4 h-4 text-[#632CE5] shrink-0 mt-0.5" />
                  <div>
                    <span className="font-bold text-[#632CE5] block">
                      PLA — O Padrão Ouro para este modelo
                    </span>
                    {selectedMode === 'interlock' ? (
                      <p className="text-[var(--on-surface-variant)] mt-0.5">
                        Excelente estabilidade dimensional (sem contração térmica), garantindo que a tolerância de encaixe ({'<'}0.15mm) funcione perfeitamente logo na primeira tentativa sem prender nem folgar.
                      </p>
                    ) : selectedMode === 'drafting' ? (
                      <p className="text-[var(--on-surface-variant)] mt-0.5">
                        Contração térmica praticamente nula (~0.2%), mantendo a escala em milímetros, graus do transferidor e bordas dos stencils 100% precisos sem empenar nas pontas da régua.
                      </p>
                    ) : selectedMode === 'lamp' ? (
                      <p className="text-[var(--on-surface-variant)] mt-0.5">
                        Use <strong>PLA Preto Fosco (Matte)</strong> ou escuro bem pigmentado na cúpula para bloquear vazamentos de luz pelas paredes e projetar sombras nítidas. Use PLA Branco no difusor opcional (apenas com LEDs frios).
                      </p>
                    ) : selectedMode === 'puzzle' ? (
                      <p className="text-[var(--on-surface-variant)] mt-0.5">
                        O filamento <strong>PLA</strong> é altamente recomendado para Sliding Puzzles pela baixa contração e bordas limpas que permitem deslizamento suave. Mantenha a chapa limpa e garanta boa primeira camada.
                      </p>
                    ) : (
                      <p className="text-[var(--on-surface-variant)] mt-0.5">
                        Definição máxima nos detalhes finos do relevo (arte SVG, tipografia circular e borda). Permite cores metálicas (ouro, prata, bronze, seda/silk) com alto brilho.
                      </p>
                    )}
                  </div>
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 pt-1 font-mono text-[10px]">
                  <div className="bg-white p-2 rounded-lg border border-[var(--surface-container-high)]">
                    <span className="text-zinc-500 block">Bico (Nozzle)</span>
                    <span className="text-[#632CE5] font-bold">200°C - 215°C</span>
                  </div>
                  <div className="bg-white p-2 rounded-lg border border-[var(--surface-container-high)]">
                    <span className="text-zinc-500 block">Mesa (Bed)</span>
                    <span className="text-[#632CE5] font-bold">55°C - 65°C</span>
                  </div>
                  <div className="bg-white p-2 rounded-lg border border-[var(--surface-container-high)]">
                    <span className="text-zinc-500 block">Superfície</span>
                    <span className="text-[#632CE5] font-bold">PEI Texturizado</span>
                  </div>
                  <div className="bg-white p-2 rounded-lg border border-[var(--surface-container-high)]">
                    <span className="text-zinc-500 block">Cooling Fan</span>
                    <span className="text-[#632CE5] font-bold">100% (Camada 2+)</span>
                  </div>
                </div>
              </div>
            ) : (
              <div className="space-y-2 text-[11px]">
                <div className="flex items-start gap-2 text-[var(--on-surface-variant)] bg-amber-50 border border-amber-500/20 p-2.5 rounded-lg">
                  <Flame className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                  <div>
                    <span className="font-bold text-amber-600 block">
                      PETG — Para Alta Durabilidade e Ambientes Quentes
                    </span>
                    {selectedMode === 'interlock' ? (
                      <p className="text-[var(--on-surface-variant)] mt-0.5">
                        Como o PETG possui ligeira expansão e maior adesão entre camadas, sugerimos aumentar a tolerância de encaixe no app para <strong>0.20 mm</strong> para evitar travamento na montagem.
                      </p>
                    ) : selectedMode === 'drafting' ? (
                      <p className="text-[var(--on-surface-variant)] mt-0.5">
                        Ótimo para réguas e esquadros escolares que vão no estojo ou mochila, pois o PETG possui maior flexibilidade elástica e não trinca facilmente se cair ou dobrar levemente.
                      </p>
                    ) : selectedMode === 'lamp' ? (
                      <p className="text-[var(--on-surface-variant)] mt-0.5">
                        Recomendado caso utilize lâmpadas ou módulos LED mais quentes acima de 5W. O PETG Preto Sólido evita deformações pelo calor acumulado no interior da luminária.
                      </p>
                    ) : selectedMode === 'puzzle' ? (
                      <p className="text-[var(--on-surface-variant)] mt-0.5">
                        O PETG é mais flexível e pode aumentar ligeiramente o atrito entre peças — se as peças travarem, <strong>aumente a folga deslizante</strong> em 0,05 mm e faça um teste 2×2 antes da grade completa.
                      </p>
                    ) : (
                      <p className="text-[var(--on-surface-variant)] mt-0.5">
                        Ideal para medalhas esportivas em eventos ao ar livre (corrida, jiu-jitsu, ciclismo). Não amolece com o calor do sol ou dentro do porta-malas do carro (suporta até 75°C).
                      </p>
                    )}
                  </div>
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 pt-1 font-mono text-[10px]">
                  <div className="bg-white p-2 rounded-lg border border-[var(--surface-container-high)]">
                    <span className="text-zinc-500 block">Bico (Nozzle)</span>
                    <span className="text-amber-600 font-bold">230°C - 245°C</span>
                  </div>
                  <div className="bg-white p-2 rounded-lg border border-[var(--surface-container-high)]">
                    <span className="text-zinc-500 block">Mesa (Bed)</span>
                    <span className="text-amber-600 font-bold">75°C - 85°C</span>
                  </div>
                  <div className="bg-white p-2 rounded-lg border border-[var(--surface-container-high)]">
                    <span className="text-zinc-500 block">Superfície</span>
                    <span className="text-amber-600 font-bold">PEI Texturizado</span>
                  </div>
                  <div className="bg-white p-2 rounded-lg border border-[var(--surface-container-high)]">
                    <span className="text-zinc-500 block">Velocidade Base</span>
                    <span className="text-amber-600 font-bold">40 - 60 mm/s</span>
                  </div>
                </div>
              </div>
            )}
          </div>

          {/* Preenchimento (Infill) & Paredes */}
          <div className="rounded-xl bg-[var(--surface-container-high)]/60 border border-[var(--surface-container-high)] p-3 space-y-2.5">
            <span className="font-bold text-[var(--workbench-text)] flex items-center gap-1.5 text-xs">
              <Layers className="w-4 h-4 text-sky-600" />
              2. Preenchimento (Infill) & Paredes (Perímetros):
            </span>

            {selectedMode === 'interlock' ? (
              <div className="space-y-2 text-[11px]">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <div className="p-2.5 rounded-lg bg-[var(--surface-container-high)]/50 border border-[var(--surface-container-high)] space-y-1">
                    <span className="font-bold text-sky-600 flex items-center gap-1 text-[11px]">
                      <Type className="w-3.5 h-3.5" /> Plate 1: Letra Inicial Base
                    </span>
                    <ul className="space-y-1 text-[var(--on-surface-variant)] text-[10.5px]">
                      <li>• <strong>Preenchimento:</strong> 15% a 20% (Padrão <em>Giroide / Gyroid</em>).</li>
                      <li>• <strong>Paredes (Walls):</strong> 3 voltas completas.</li>
                      <li>• <strong>Top Layers:</strong> 4 a 5 camadas para selagem do topo.</li>
                      <li>• <strong>Estabilidade:</strong> Cria peso suficiente para apoiar em mesas.</li>
                    </ul>
                  </div>

                  <div className="p-2.5 rounded-lg bg-[var(--surface-container-high)]/50 border border-[var(--surface-container-high)] space-y-1">
                    <span className="font-bold text-[#632CE5] flex items-center gap-1 text-[11px]">
                      <Sparkles className="w-3.5 h-3.5" /> Plate 2: Nome Intertravado
                    </span>
                    <ul className="space-y-1 text-[var(--on-surface-variant)] text-[10.5px]">
                      <li>• <strong>Preenchimento:</strong> 20% a 25% (Grid ou Giroide).</li>
                      <li>• <strong>Paredes (Walls):</strong> 3 ou 4 voltas para rigidez do macho de encaixe.</li>
                      <li>• <strong>Camada Inferior:</strong> Face impressa diretamente na chapa PEI.</li>
                      <li>• <strong>Resistência:</strong> Evita quebra dos pinos de encaixe durante a pressão.</li>
                    </ul>
                  </div>
                </div>
              </div>
            ) : selectedMode === 'drafting' ? (
              <div className="space-y-2 text-[11px]">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <div className="p-2.5 rounded-lg bg-[var(--surface-container-high)]/50 border border-[var(--surface-container-high)] space-y-1">
                    <span className="font-bold text-[#632CE5] flex items-center gap-1 text-[11px]">
                      <Ruler className="w-3.5 h-3.5" /> Corpo da Régua & Stencil
                    </span>
                    <ul className="space-y-1 text-[var(--on-surface-variant)] text-[10.5px]">
                      <li>• <strong>Preenchimento:</strong> 40% a 100% (peças finas ficam mais rígidas sólidas).</li>
                      <li>• <strong>Paredes (Walls):</strong> 3 voltas ao redor dos recortes stencil.</li>
                      <li>• <strong>Altura de Camada:</strong> 0.16 mm para traços e números bem nítidos.</li>
                    </ul>
                  </div>

                  <div className="p-2.5 rounded-lg bg-[var(--surface-container-high)]/50 border border-[var(--surface-container-high)] space-y-1">
                    <span className="font-bold text-sky-600 flex items-center gap-1 text-[11px]">
                      <Sparkles className="w-3.5 h-3.5" /> Precisão da Escala (Arachne)
                    </span>
                    <ul className="space-y-1 text-[var(--on-surface-variant)] text-[10.5px]">
                      <li>• <strong>Gerador de Parede:</strong> Ative <em>Arachne</em> no Bambu Studio / PrusaSlicer.</li>
                      <li>• <strong>Troca de Cor (M600):</strong> Pause na altura da chapa base para imprimir os milímetros em cor contrastante!</li>
                    </ul>
                  </div>
                </div>
              </div>
            ) : selectedMode === 'lamp' ? (
              <div className="space-y-2 text-[11px]">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <div className="p-2.5 rounded-lg bg-[var(--surface-container-high)]/50 border border-[var(--surface-container-high)] space-y-1">
                    <span className="font-bold text-[#632CE5] flex items-center gap-1 text-[11px]">
                      <LampDesk className="w-3.5 h-3.5" /> Paredes da Cúpula Stencil
                    </span>
                    <ul className="space-y-1 text-[var(--on-surface-variant)] text-[10.5px]">
                      <li>• <strong>Paredes / Infill:</strong> 3 a 4 perímetros (ou 100% sólido nas paredes finas).</li>
                      <li>• <strong>Altura de Camada:</strong> 0.16 mm a 0.20 mm para cantos limpos.</li>
                      <li>• <strong>Pontes (Bridges):</strong> Reduza a velocidade de ponte para 25 mm/s.</li>
                    </ul>
                  </div>

                  <div className="p-2.5 rounded-lg bg-[var(--surface-container-high)]/50 border border-[var(--surface-container-high)] space-y-1">
                    <span className="font-bold text-amber-600 flex items-center gap-1 text-[11px]">
                      <Sparkles className="w-3.5 h-3.5" /> Base LED & Difusor
                    </span>
                    <ul className="space-y-1 text-[var(--on-surface-variant)] text-[10.5px]">
                      <li>• <strong>Base LED:</strong> 15% a 25% de preenchimento Giroide.</li>
                      <li>• <strong>Difusor Opcional:</strong> Imprima em PLA Branco com 100% infill e espessura 0.6mm.</li>
                    </ul>
                  </div>
                </div>
              </div>
            ) : selectedMode === 'puzzle' ? (
              <div className="space-y-2 text-[11px]">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <div className="p-2.5 rounded-lg bg-[var(--surface-container-high)]/50 border border-[var(--surface-container-high)] space-y-1">
                    <span className="font-bold text-[#632CE5] flex items-center gap-1 text-[11px]">
                      <Grid3X3 className="w-3.5 h-3.5" /> Escolha de Imagem & Cores
                    </span>
                    <ul className="space-y-1 text-[var(--on-surface-variant)] text-[10.5px]">
                      <li>• Prefira imagens com <strong>contornos claros e cores distintas</strong>.</li>
                      <li>• Evite detalhes muito finos, texturas complexas e gradientes extensos.</li>
                      <li>• Use <strong>Auto-match</strong> e confirme as atribuições de filamento no Bambu Studio.</li>
                    </ul>
                  </div>

                  <div className="p-2.5 rounded-lg bg-[var(--surface-container-high)]/50 border border-[var(--surface-container-high)] space-y-1">
                    <span className="font-bold text-emerald-600 flex items-center gap-1 text-[11px]">
                      <Sparkles className="w-3.5 h-3.5" /> Ajuste de Folga & Teste 2×2
                    </span>
                    <ul className="space-y-1 text-[var(--on-surface-variant)] text-[10.5px]">
                      <li>• <strong>Teste 2×2 primeiro</strong> antes de imprimir grades maiores (3×3, 4×4, 5×5).</li>
                      <li>• Ajuste a <strong>folga deslizante</strong> conforme a precisão da sua impressora.</li>
                      <li>• Após imprimir, inspecione as bordas das peças e remova rebarbas.</li>
                    </ul>
                  </div>
                </div>
              </div>
            ) : (
              <div className="space-y-2 text-[11px]">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <div className="p-2.5 rounded-lg bg-[var(--surface-container-high)]/50 border border-[var(--surface-container-high)] space-y-1">
                    <span className="font-bold text-amber-600 flex items-center gap-1 text-[11px]">
                      <Award className="w-3.5 h-3.5" /> Disco & Borda da Medalha
                    </span>
                    <ul className="space-y-1 text-[var(--on-surface-variant)] text-[10.5px]">
                      <li>• <strong>Preenchimento:</strong> 20% a 30% Giroide ou Cúbico.</li>
                      <li>• <strong>Peso percebido:</strong> Dá firmeza e peso sólido na mão do atleta.</li>
                      <li>• <strong>Paredes (Walls):</strong> 3 a 4 voltas para borda suave e resistente.</li>
                      <li>• <strong>Camadas Superiores:</strong> 5 camadas para base lisa e opaca.</li>
                    </ul>
                  </div>

                  <div className="p-2.5 rounded-lg bg-[var(--surface-container-high)]/50 border border-[var(--surface-container-high)] space-y-1">
                    <span className="font-bold text-sky-600 flex items-center gap-1 text-[11px]">
                      <Shield className="w-3.5 h-3.5" /> Passador de Fita & Alça
                    </span>
                    <ul className="space-y-1 text-[var(--on-surface-variant)] text-[10.5px]">
                      <li>• <strong>Preenchimento na alça:</strong> Recomendado 40% a 100%.</li>
                      <li>• <strong>Paredes:</strong> 4 voltas de perímetro reforçadas.</li>
                      <li>• <strong>Resistência à tração:</strong> Aguenta puxões da fita de cetim ou gorgurão sem risco de trincar.</li>
                    </ul>
                  </div>
                </div>
              </div>
            )}
          </div>

          {/* Suportes (Supports) */}
          <div className="rounded-xl bg-[var(--surface-container-high)]/60 border border-[var(--surface-container-high)] p-3 space-y-2.5">
            <span className="font-bold text-[var(--workbench-text)] flex items-center gap-1.5 text-xs">
              <Shield className="w-4 h-4 text-[#632CE5]" />
              3. Suportes de Impressão (Supports):
            </span>

            {selectedMode === 'interlock' ? (
              <div className="p-3 rounded-lg bg-[#632CE5]/5 border border-[#632CE5]/25 space-y-2">
                <div className="flex items-center gap-2">
                  <span className="px-2 py-0.5 rounded-full bg-[#632CE5]/15 text-[#632CE5] font-extrabold text-[10px] border border-[#632CE5]/30">
                    ZERO SUPORTES (0%)
                  </span>
                  <span className="font-bold text-[var(--workbench-text)] text-xs">
                    Desative os suportes no fatiador!
                  </span>
                </div>
                <p className="text-[11px] text-[var(--on-surface-variant)]">
                  Todas as geometrias foram modeladas especificamente para dispensar suportes. Os rasgos de encaixe fêmea imprimem de baixo para cima com pontes retas seguras, e as letras do nome imprimem com a face plana no leito PEI.
                </p>
                <div className="flex items-start gap-1.5 text-[10px] text-amber-600 bg-amber-50 p-2 rounded border border-amber-500/20">
                  <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5 text-amber-600" />
                  <span>
                    <strong>Atenção:</strong> Se você deixar suportes ativos no Bambu Studio ou Cura, o fatiador criará suportes dentro do rasgo de encaixe que serão muito difíceis de retirar e estragarão a tolerância.
                  </span>
                </div>
              </div>
            ) : selectedMode === 'drafting' ? (
              <div className="p-3 rounded-lg bg-[#632CE5]/5 border border-[#632CE5]/25 space-y-2">
                <div className="flex items-center gap-2">
                  <span className="px-2 py-0.5 rounded-full bg-[#632CE5]/15 text-[#632CE5] font-extrabold text-[10px] border border-[#632CE5]/30">
                    ZERO SUPORTES (0%)
                  </span>
                  <span className="font-bold text-[var(--workbench-text)] text-xs">
                    Impressão plana direto na mesa
                  </span>
                </div>
                <p className="text-[11px] text-[var(--on-surface-variant)]">
                  Réguas, transferidores e esquadros são planos e todos os recortes de stencil são verticais (90°). Imprima diretamente sobre a chapa PEI sem nenhum suporte para bordas perfeitamente retas.
                </p>
              </div>
            ) : selectedMode === 'lamp' ? (
              <div className="p-3 rounded-lg bg-[#632CE5]/5 border border-[#632CE5]/25 space-y-2">
                <div className="flex items-center gap-2">
                  <span className="px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-600 font-extrabold text-[10px] border border-emerald-500/30">
                    COM PONTES / SEM SUPORTES
                  </span>
                  <span className="font-bold text-[var(--workbench-text)] text-xs">
                    Mantenha Pontes Automáticas ativas
                  </span>
                </div>
                <p className="text-[11px] text-[var(--on-surface-variant)]">
                  Os recortes verticais dispensam suportes se as <strong>Pontes de Stencil</strong> estiverem ligadas (para conectar olhos e detalhes internos). Para vãos muito largos na tampa superior, ative suportes apenas se necessário ou use o modo Aberto / Fechado.
                </p>
              </div>
            ) : selectedMode === 'puzzle' ? (
              <div className="p-3 rounded-lg bg-[#632CE5]/5 border border-[#632CE5]/25 space-y-2">
                <div className="flex items-center gap-2">
                  <span className="px-2 py-0.5 rounded-full bg-[#632CE5]/15 text-[#632CE5] font-extrabold text-[10px] border border-[#632CE5]/30">
                    ZERO SUPORTES (0%)
                  </span>
                  <span className="font-bold text-[var(--workbench-text)] text-xs">
                    Bandeja & peças planas na mesa
                  </span>
                </div>
                <p className="text-[11px] text-[var(--on-surface-variant)]">
                  A bandeja e as peças deslizantes são impressas planas e o <strong>print-in-place</strong> com trilhos em T dispensa qualquer suporte. Mantenha suportes desativados para as peças deslizarem sem obstruções.
                </p>
              </div>
            ) : (
              <div className="p-3 rounded-lg bg-[#632CE5]/5 border border-[#632CE5]/25 space-y-2">
                <div className="flex items-center gap-2">
                  <span className="px-2 py-0.5 rounded-full bg-[#632CE5]/15 text-[#632CE5] font-extrabold text-[10px] border border-[#632CE5]/30">
                    ZERO SUPORTES (0%)
                  </span>
                  <span className="font-bold text-[var(--workbench-text)] text-xs">
                    Impressão 100% limpa direto na mesa
                  </span>
                </div>
                <p className="text-[11px] text-[var(--on-surface-variant)]">
                  A medalha é impressa deitada com o verso totalmente liso apoiado na mesa. O passador de fita possui altura contínua e ângulo sem overhangs negativos, permitindo fatiar diretamente sem gerar nenhum suporte ou resíduo.
                </p>
              </div>
            )}
          </div>

          {/* Dicas Especiais por Modo */}
          {selectedMode === 'interlock' ? (
            <div className="p-3 rounded-xl bg-sky-50 border border-sky-500/20 space-y-1.5">
              <span className="font-bold text-sky-600 flex items-center gap-1.5 text-xs">
                <Sparkles className="w-3.5 h-3.5" />
                Segredo do Acabamento: Impressão Invertida no PEI (Plate 2)
              </span>
              <p className="text-[var(--on-surface-variant)] text-[11px]">
                Ao fatiar o <strong>Plate 2 (Nome)</strong> com a face voltada para baixo na mesa de PEI texturizada, o topo visível das letras ganha um acabamento acetinado de injeção plástica profissional, sem marcas de linhas de camada e sem necessidade de pós-processamento.
              </p>
            </div>
          ) : selectedMode === 'drafting' ? (
            <div className="p-3 rounded-xl bg-[#632CE5]/10 border border-[#632CE5]/25 space-y-1.5">
              <span className="font-bold text-[#632CE5] flex items-center gap-1.5 text-xs">
                <Sparkles className="w-3.5 h-3.5" />
                Dica de Ouro: Bico 0.4mm com Arachne & Evite Empenamento
              </span>
              <p className="text-[var(--on-surface-variant)] text-[11px]">
                Deixe a mesa esfriar completamente antes de destacar a régua do PEI para não entortar o plástico ainda quente. Se usar marcações em baixo-relevo, você pode preenchê-las com tinta acrílica ou marcador permanente e limpar o excesso com álcool.
              </p>
            </div>
          ) : selectedMode === 'lamp' ? (
            <div className="p-3 rounded-xl bg-[#632CE5]/10 border border-[#632CE5]/25 space-y-1.5">
              <span className="font-bold text-[#632CE5] flex items-center gap-1.5 text-xs">
                <Sparkles className="w-3.5 h-3.5" />
                Segredo da Projeção Nítida: Use LED Pontual (COB / Puck)
              </span>
              <p className="text-[var(--on-surface-variant)] text-[11px]">
                Quanto menor e mais concentrada for a fonte de luz dentro da caixa (como um pequeno módulo LED 5V USB ou puck LED sem cúpula leitosa), mais nítida e dramática será a silhueta projetada nas paredes e no teto!
              </p>
            </div>
          ) : selectedMode === 'puzzle' ? (
            <div className="p-3 rounded-xl bg-[#632CE5]/10 border border-[#632CE5]/25 space-y-1.5">
              <span className="font-bold text-[#632CE5] flex items-center gap-1.5 text-xs">
                <Sparkles className="w-3.5 h-3.5" />
                Dica de Deslizamento Perfeito & Primeira Camada
              </span>
              <p className="text-[var(--on-surface-variant)] text-[11px]">
                Mantenha a mesa de impressão limpa e garanta boa qualidade na primeira camada. Impressoras, filamentos e perfis diferentes geram resultados distintos de encaixe — faça um <strong>puzzle de teste 2×2</strong>, teste no modo <strong>Play</strong> antes de exportar o <strong>.3MF</strong> e inspecione as bordas por rebarbas após imprimir.
              </p>
            </div>
          ) : (
            <div className="p-3 rounded-xl bg-amber-500/10 border border-amber-500/20 space-y-1.5">
              <span className="font-bold text-amber-600 flex items-center gap-1.5 text-xs">
                <Sparkles className="w-3.5 h-3.5" />
                Dica de Ouro: Ativar Ironing (Alisamento) no Topo da Base
              </span>
              <p className="text-[var(--on-surface-variant)] text-[11px]">
                No seu fatiador (Bambu Studio / PrusaSlicer), ative <strong>Ironing (Alisamento)</strong> na camada que finaliza o disco preto/cinza da medalha (camada do topo da base). O bico quente passará alisando a superfície antes de iniciar a camada da arte e do texto dourado, criando um contraste visual de joalheria!
              </p>
            </div>
          )}
        </div>

        {/* Footer Actions */}
        <div className="pt-2 border-t border-[var(--surface-container-high)] flex items-center justify-between shrink-0">
          <span className="text-[11px] text-zinc-500">
            Exportação direta em <strong>.3MF</strong> (multicolor) e <strong>.STL</strong>
          </span>
          <button
            onClick={onClose}
            className={`px-4 py-2 rounded-xl font-bold text-xs transition-colors cursor-pointer text-white ${
              selectedMode === 'medal'
                ? 'bg-amber-500 hover:bg-amber-400'
                : selectedMode === 'drafting' || selectedMode === 'lamp' || selectedMode === 'puzzle'
                ? 'bg-[#632CE5] hover:bg-[#5420C9]'
                : 'bg-sky-500 hover:bg-sky-400'
            }`}
          >
            Entendi, voltar ao Projeto
          </button>
        </div>
      </div>
    </div>
  );
};

interface PrintTipsCardProps {
  activeMode: AppMode;
  onOpenFullTips: () => void;
}

/**
 * Compact inline card to place inside ControlsSidebar, MedalControls, or DraftingControls
 * displaying quick recommendations for Material (PLA/PETG), Infill and Supports.
 */
export const PrintTipsCard: React.FC<PrintTipsCardProps> = ({
  activeMode,
  onOpenFullTips,
}) => {
  const isMedal = activeMode === 'medal';
  const isDrafting = activeMode === 'drafting';
  const isLamp = activeMode === 'lamp';
  const isPuzzle = activeMode === 'puzzle';

  const iconColor = isMedal
    ? 'text-amber-500'
    : isDrafting || isLamp || isPuzzle
    ? 'text-[#632CE5]'
    : 'text-sky-500';

  return (
    <div className="rounded-xl border border-[var(--surface-container-high)] bg-[var(--surface-container-high)]/50 p-3 space-y-2.5">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-1.5">
          <Printer className={`w-3.5 h-3.5 ${iconColor}`} />
          <span className="text-[10px] font-black uppercase tracking-wider text-[var(--workbench-text)]">
            Dicas de Impressão 3D
          </span>
        </div>
        <button
          type="button"
          onClick={onOpenFullTips}
          className={`text-[10px] font-bold hover:underline cursor-pointer flex items-center gap-0.5 ${iconColor}`}
        >
          Guia Completo →
        </button>
      </div>

      <div className="grid grid-cols-3 gap-1.5 text-center">
        {/* 1. Material */}
        <div className="bg-white p-2 rounded-lg border border-[var(--surface-container-high)] flex flex-col justify-between">
          <span className="text-[9px] text-zinc-500 uppercase font-bold">Material</span>
          <span className="text-[11px] font-bold text-[#632CE5] mt-0.5">{isLamp ? 'PLA Fosco' : 'PLA'}</span>
          <span className="text-[9px] text-zinc-500">{isPuzzle ? 'Recomendado' : 'ou PETG'}</span>
        </div>

        {/* 2. Preenchimento */}
        <div className="bg-white p-2 rounded-lg border border-[var(--surface-container-high)] flex flex-col justify-between">
          <span className="text-[9px] text-zinc-500 uppercase font-bold">{isPuzzle ? 'Teste Inicial' : 'Infill'}</span>
          <span className={`text-[11px] font-bold mt-0.5 ${iconColor}`}>
            {isPuzzle ? '2×2 Primeiro' : isDrafting ? '40 - 100%' : isLamp ? '100% Parede' : isMedal ? '20 - 30%' : '15 - 20%'}
          </span>
          <span className="text-[9px] text-zinc-500">{isPuzzle ? 'Ver folga' : isLamp ? '3+ Paredes' : isDrafting ? 'Sólido/Grid' : 'Giroide'}</span>
        </div>

        {/* 3. Suporte */}
        <div className="bg-white p-2 rounded-lg border border-[var(--surface-container-high)] flex flex-col justify-between">
          <span className="text-[9px] text-zinc-500 uppercase font-bold">Suporte</span>
          <span className="text-[11px] font-bold text-[#632CE5] mt-0.5">0% Nenhum</span>
          <span className="text-[9px] text-zinc-500">{isLamp ? 'Com Pontes' : isPuzzle ? 'Chapa limpa' : 'Desativar'}</span>
        </div>
      </div>

      <div className="text-[10.5px] text-[var(--on-surface-variant)] leading-snug bg-white p-2 rounded-lg border border-[var(--surface-container-high)]">
        {isMedal ? (
          <span>
            <strong>Medalha:</strong> Imprima deitada na mesa com 4 paredes no passador. Ative <em>Ironing</em> no topo da base para contraste fino.
          </span>
        ) : isDrafting ? (
          <span>
            <strong>Régua & Stencil:</strong> Ative paredes <em>Arachne</em> no fatiador e troque a cor do filamento na camada das marcações para leitura perfeita.
          </span>
        ) : isLamp ? (
          <span>
            <strong>Luminária SVG:</strong> Use filamento escuro opaco na cúpula e LED USB pontual para projetar sombras bem definidas na parede.
          </span>
        ) : isPuzzle ? (
          <ul className="space-y-0.5 text-[10px] text-[var(--on-surface-variant)]">
            <li>• Prefira imagens com contornos claros e cores distintas (evite gradientes).</li>
            <li>• Ajuste a folga deslizante conforme sua impressora e teste em 2×2 primeiro.</li>
            <li>• Verifique as cores no Bambu Studio e remova rebarbas das bordas após imprimir.</li>
          </ul>
        ) : (
          <span>
            <strong>Letra:</strong> Imprima o <em>Plate 2 (Nome)</em> invertido no PEI texturizado para acabamento sem linhas visíveis.
          </span>
        )}
      </div>
    </div>
  );
};
