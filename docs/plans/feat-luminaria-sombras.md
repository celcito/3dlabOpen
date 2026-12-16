# Plano: Port da feature "Luminária de Sombras (SVG)" → nova página no 3dlabOpen

- **Branch:** `feat/luminaria-sombras`
- **Origem:** https://github.com/celcito/tools_v4 (clone de referência em `/tmp/opencode/tools_v4`)
- **Decisões:** re-temizar para o workbench (padrão do port das réguas, PR #21) · rota `/luminaria` "Luminária de Sombras" · sem canvas-confetti
- **Referência de padrão:** `src/pages/DraftingCreator.tsx` + `src/lib/DraftingControls.tsx`

## Passo 0 — Sincronizar branch
- `git pull` em `feat/luminaria-sombras` (deve ser no-op; confirmar `git status` limpo).

## Passo 1 — Utils puros (cópia literal de tools_v4)
Standalone (só `three`/`jszip`/tipos internos — já presentes no 3dlabOpen):

| Origem (tools_v4) | Destino (3dlabOpen) |
|---|---|
| `src/types/lamp.ts` (88 l.) | `src/types/lamp.ts` |
| `src/utils/lampPresets.ts` (296 l.) | `src/utils/lampPresets.ts` |
| `src/utils/lampRgbEffects.ts` (191 l.) | `src/utils/lampRgbEffects.ts` |
| `src/utils/lampGeometryBuilder.ts` (971 l.) | `src/utils/lampGeometryBuilder.ts` |
| `src/utils/exportLamp3mf.ts` (188 l.) | `src/utils/exportLamp3mf.ts` |
| `src/utils/imageToSvg.ts` (85 l.) | `src/utils/imageToSvg.ts` |
| `src/utils/meshToSvg.ts` (472 l.) | `src/utils/meshToSvg.ts` |

**Não portar:** `svgToGeometry.ts` (só usado pelo medal em tools_v4; lamp usa `SVGLoader` direto).

## Passo 2 — Componentes re-temizados (maior trabalho)
Padrão do port das réguas: escuro `neutral-950` → CSS vars workbench, acento violeta → `#632CE5`, header com chip de ícone igual `DraftingControls`.

- **`src/lib/LampControls.tsx`** (novo, ~1047 l.):
  - Imports: `./MeasurementSlider`, `./PrintTipsModal` (já existem em `src/lib/`), `../types/lamp`, `../utils/*`
  - Remover props `accentColor`/`textColor` dos **14** `<MeasurementSlider>` (não existem na versão 3dlabOpen)
  - Re-temizar ~78 ocorrências de tema escuro
  - Adicionar prop `canExport` nos botões de export (padrão `DraftingControls`, com stale-guard)
- **`src/lib/LampViewport3D.tsx`** (novo, ~681 l.): re-temizar ~33 ocorrências (toolbar, chips de stats: dimensões/peso/tempo/luz)

## Passo 3 — Page wrapper
**`src/pages/LuminariaCreator.tsx`** (novo) — espelho de `DraftingCreator.tsx`:
- `DEFAULT_LAMP_CONFIG` copiado do `App.tsx` do tools_v4 (l. 185–218)
- States: `config`, `modelData`, `modelConfig` (stale-guard), `isLoading`, `isExporting`, `generationRef`
- `useEffect` com debounce 80 ms → `buildLampGeometries(config)`
- Export 3MF: `generateLamp3mfBlob` → `downloadBlob(\`Luminaria_Stencil_${preset}_3D.3mf\`)` — **sem confetti**
- Export STL: `exportBinaryStl(modelData.combinedGeometry)`
- Layout: viewport + `LampControls` + `MaterialEstimatorFooter lampData={...}`

## Passo 4 — Integração (arquivos modificados)
1. **`src/App.tsx`** — lazy import · entrada no `NAV_ITEMS`: `{ to: "/luminaria", icon: LampDesk, label: "Luminária de Sombras", description: "Projeção de sombras a partir de SVG" }` · `<Route path="/luminaria" ...>` (ícone `LampDesk` confirmado no lucide-react do projeto)
2. **`src/pages/Dashboard.tsx`** — card na categoria **"Creative Generators"** + import `LampDesk`
3. **`src/utils/volumeCalculator.ts`** — adicionar `calculateLampModelVolumeCm3` (copiado do tools_v4, l. 184–209) + import do tipo
4. **`src/components/MaterialEstimatorFooter.tsx`** — nova prop `lampData`, cálculo de volume e label "Luminária de Sombras"
5. **`src/lib/PrintTipsModal.tsx`** — estender `AppMode` com `'lamp'`; adicionar aba "Luminária SVG" (grid 3→4 colunas) e conteúdos de dicas do tools_v4 (material/infill/suporte/segredo do LED pontual), re-temizados — necessário porque `LampControls` chama `PrintTipsCard/Modal activeMode="lamp"`

## Passo 5 — Verificação (critérios de sucesso)
1. `npm run lint` (tsc) → zero erros
2. `npm test` → suíte existente verde
3. `npm run dev` → `/luminaria`:
   - presets SVG geram geometria e a cúpula aparece no viewport
   - upload de SVG/imagem/mesh e sliders alteram o modelo (debounce)
   - export 3MF multicolor (Cúpula/Base/Difusor) e STL baixam
   - footer mostra volume/peso estimado; PrintTips abre no modo Luminária
   - card visível no menu lateral e no Dashboard
4. Comparação visual com `/reguas` (mesmo padrão de tema)

## Fora de escopo
- canvas-confetti (decisão do usuário)
- `svgToGeometry.ts`, features de medal/drafting
- testes e2e novos (réguas também não têm)
- docs/tdd

## Resumo
~9 arquivos novos + 5 modificados. Maior esforço: re-tema de `LampControls` + `LampViewport3D`.
