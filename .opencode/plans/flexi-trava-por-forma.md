# Plano — trava por forma nas articulações flexi

Substituir o pino/encaixe de atrito por uma trava positiva (undercut), inspirada no
exemplo `~/Downloads/148_flexi_keychain_name.3mf`, no chaveiro `/chaveiro-flexi` e nas
páginas `FlexiModelCreator` e `FlexiFromPhoto`.

## Decisões registadas

1. Renomear `pinDiameter` → **`tongueWidth`** (types / geometry / layout / controls).
2. Folga ≈ **0,2 mm** → `clear = max(0.15, tongueWidth * 0.06)`.
3. Âmbito alargado: `FlexiModelCreator` + `FlexiFromPhoto` também passam a trava.
4. Sem espaço para a cabeça → **reduzir proporcionalmente e, se impossível
   (`sala < ~6 * clear`), cair para o cilindro actual**.
5. `gap` do FlexiFromPhoto → **separar os segmentos de verdade** (hoje `SliceOptions.gap`
   está declarado mas nunca é usado).

## A. `flexiName` — língua com cabeça em túnel fechado

Substituir `src/lib/flexiName/geometry.ts:504-523` e apagar `pegCylinder` (linhas 405-411).
Tudo à meia-espessura → sem sulco de topo (o relevo nunca fica a ar) e a folga de
rotação entre blocos fica intacta.

Derivados (`T = thickness + 2 * baseBevel`, `tongueW = tongueWidth`):

```
clear   = max(0.15, tongueWidth * 0.06)     ≈ 0,19
roofT   = clamp(T * 0.22, 0.6, 1.2)         ≈ 0,84
plateT  = T - 2 * (roofT + clear)           ≈ 1,73
lipT    = 1.0     headLen = 2.5     root = 0.6
headW   = tongueW + 2 * (1.5 + clear)       ≈ 6,6
```

Caixas absolutas (`R` = face direita do bloco esquerdo, `Rf = R + jointGap`,
`yc = h/2`, `zc = T/2`):

| # | Peça | Op. | x | y | z |
|---|---|---|---|---|---|
| 1 | língua | ∪ | `R-0.6 → Rf+lipT+clear+headLen` | `yc ± tongueW/2` | `zc ± plateT/2` |
| 2 | cabeça | ∪ | `Rf+lipT+clear → +headLen` | `yc ± headW/2` | `zc ± plateT/2` |
| 3 | garganta | − | `Rf → Rf+lipT` | `yc ± (tongueW/2+clear)` | `zc ± (plateT/2+clear)` |
| 4 | câmara | − | `Rf+lipT → +clear+headLen+clear` | `yc ± (headW/2+clear)` | `zc ± (plateT/2+clear)` |

- **Travagem:** `headW > tongueW + 2 * clear` → o lábio (`lipT`) trava **X** com
  ≈ 5 mm² de área de apoio (`2 * 1.5 * plateT`), as paredes da câmara travam **Y** e o
  teto/piso da câmara travam **Z**. Retenção por faces de apoio, não por atrito.
- **Largura:** `root + lipT + clear + headLen + clear ≈ 4,7 ≤ bloco mín 2*pad + 0,2 ≥ 5,2`
  — impede a raiz da língua de cair dentro da câmara do próprio bloco
  (bloco i tem câmara à esquerda e língua à direita).
- **Ordem por interface:** union em `blocks[i]` antes do subtract em `blocks[i+1]`
  (o loop actual já segue essa ordem).
- **Impressão:** a língua atravessa a folga como ponte de `jointGap` mm e assenta na
  garganta com folga `clear`; o teto da câmara é ponte de ~7 mm ancorada nas duas
  laterais. Passa também a funcionar com `bodyThickness` baixo (hoje o pino salta para
  fora da face quando `pinDiameter/2 > T/2`).

## B. `addPegSocketJoint` (lib/csg.ts)

Reescrever mantendo a assinatura `JointConfig` → as duas páginas mudam sem tocar nas
chamadas. **`addPeg` / `addSocket` / `addReinforcedSocket` ficam intactos** (só o
`Viewer3D` e `useViewerExports` os usam).

- Derivar `tMaleMax / tFemMin / tFemMax` projetando as bounding boxes em `direction`
  (**não** confiar em `position`: em FlexiModelCreator é o centro do segmento, em
  FlexiFromPhoto fica no meio da folga).
- `clear = fitTolerance ?? 0.15` — respeita as unidades de cada chamador (os floors em
  mm não servem aqui).
- `embed = clamp(pegLength - tFemMin, 4*clear + d*0.2, (tFemMax - tFemMin) - parede)`.
  - `lipT = 0.3 * embed`, `headLen = 0.45 * embed` → garante
    `lipT + clear + headLen <= embed`.
  - `bearing = max(2*clear, min(d*0.4, secçãoMínFêmea/2 - parede))`,
    `headD = d + 2*bearing >= d + 4*clear` (trava garantida) e não estoura a secção.
- **Fallback (decisão 4):** se `sala < ~6*clear`, devolver o pino cilíndrico actual
  (`addPeg` + `addSocket`) em vez de geometria inválida.
- **Embed no macho:** o shaft começa em `min(0, tMaleMax - max(clear, d*0.3))` — corrige
  a união de faces coplanares do FlexiFromPhoto (o próprio JSDoc de `addPeg` avisa que
  sem `embedLength` a peça "floats at the cut face").

## C. Folga real no FlexiFromPhoto

Em **`sliceMeshIntoSegments`** (`src/lib/meshSlicing.ts`) — é quem recebe
`options.gap` e de quem depende o preview:

- traduzir o balde `k` ao longo de **Y** por `k * gap` e recalcular a bbox;
- `jointArticulatedSegments` **não** repete a deslocação;
- `pegLength: gap + Math.max(1, radius)` — mantém o mínimo actual de 1,0, passa a
  escalar com o pino, e `addPegSocketJoint` faz o clamp;
- `fitTolerance: 0.15` e o resto da função ficam como estão.

Efeito: o slider "Folga entre Segmentos" (0,05–0,5, default 0,15) passa a ter efeito
real, o preview mostra a folga, e as duas páginas ficam coerentes com o `segmentGap`
do FlexiModelCreator.

## D. Renomear `pinDiameter` → `tongueWidth`

`src/types/flexiName.ts` · `src/lib/flexiName/geometry.ts` ·
`src/lib/flexiName/layout.ts` (`blockPaddingMm`, fórmula intacta) ·
`src/components/FlexiNameControls.tsx` · `src/pages/FlexiNameKeychain.tsx`
(`DEFAULT_CONFIG`). Sem persistência/localStorage e sem referências em `e2e/` ou
`docs/`.

**UI:** rótulo `Diâmetro do Pino` → **`Largura da Língua`**; texto de ajuda novo
(descreve língua + cabeça em vez de "O pino fica no bloco da esquerda…").
`Folga entre Blocos` mantém o significado (folga face-a-face).

## E. Ficheiros

| # | Ficheiro | Acção |
|---|---|---|
| 1 | `src/lib/flexiName/joint.ts` | **novo** — `computeJointParts(...)`, puro, sem CSG |
| 2 | `src/lib/flexiName/geometry.ts` | trocar o loop 504-523; apagar `pegCylinder` |
| 3 | `src/lib/flexiName/layout.ts` | só renomear o parâmetro de `blockPaddingMm` |
| 4 | `src/types/flexiName.ts` · `src/pages/FlexiNameKeychain.tsx` | rename |
| 5 | `src/components/FlexiNameControls.tsx` | rename + rótulo + texto de ajuda |
| 6 | `lib/csg.ts` | reescrever só `addPegSocketJoint` |
| 7 | `src/lib/meshSlicing.ts` | aplicar `gap` em `sliceMeshIntoSegments`; `pegLength` em `jointArticulatedSegments` |
| 8 | `src/lib/flexiName/__tests__/joint.test.ts` | **novo** |
| 9 | `src/lib/__tests__/csgJoint.test.ts` | **novo** |

## F. Testes (critério de sucesso)

1. **Trava real:** deslocar o macho `-2 mm` ao longo do eixo →
   `intersect(macho_movido, fêmea)` com volume **> 0** (não sai). O pino actual falharia
   este teste — desliza livre.
2. Undercut: `headW > tongueW + 2*clear`; cabeça atrás do lábio
   (`x_ini_cabeça >= Rf + lipT + clear`).
3. Folgas: garganta/câmara ≥ `clear` nos 3 eixos; macho ∩ fêmea = vazio na posição
   original.
4. Encaixe: `root + profundidadeCâmara <= 2*pad + 0,2`; tudo dentro de `h` e `T`.
5. `addPegSocketJoint`: mesmo teste de deslocamento; caso com `position` fora da face
   (estilo FlexiFromPhoto); caso de fallback (`sala < 6*clear` → cilindro).
6. `sliceMeshIntoSegments`: com `gap`, a distância entre bboxes de pares consecutivos
   = `gap`.

## G. Verificação

```
npm test        # vitest run
npm run lint    # tsc --noEmit
```

## Riscos

- Mais 4 operações CSG por interface no chaveiro — geometrias pequenas, sem problema
  esperado.
- `addPegSocketJoint` passa a sondar bboxes: testar com os dois formatos de chamada
  reais (FlexiModelCreator e FlexiFromPhoto).
- A tradução dos segmentos aumenta o modelo em `(n-1) * gap` (≈ 1,05 no default) —
  esperado e de acordo com o rótulo.

## Estado

- [x] A · joint do chaveiro (`joint.ts` + `geometry.ts`)
- [x] B · `addPegSocketJoint`
- [x] C · folga real no FlexiFromPhoto
- [x] D · rename `pinDiameter` → `tongueWidth` + UI
- [x] E · testes (8/8)
- [ ] F · `npm test` e `npm run lint` limpos — **bloqueado por pré-existentes**:
      1 falha (`puzzlePaintBake`, falha também sem as alterações) e 61 erros de
      tipo (61 antes → 61 depois, mesma lista: nenhum novo)

## Fora do plano (necessário para B funcionar)

1. `toBrush` (`lib/csg.ts`) ignorava todo o `matrixB`: `updateMatrixWorld(true)`
   recomõe a matriz a partir de position/quaternion/scale. Atingia `addPeg`,
   `addSocket`, `addReinforcedSocket` e `addMagnetCavities`.
2. Garganta e câmara partilhavam exactamente o mesmo plano → o CSG deixava uma
   folha fantasma (1,4 mm³ falsos em repouso). Garganta passou a avançar `clear`
   para dentro da câmara (sem efeito geométrico: a câmara já remove aquela zona).

## Desvios face às fórmulas do plano

- `parede = max(0.4, 2*clear)` (o plano usa `parede` mas nunca a define).
- `bearing` inclui `- d/2` (a fórmula literal deixa a cabeça estourar a secção).
- Fallback: `sala < embedMin` (= `4*clear + d*0.2`) em vez de `~6*clear`
  — coincide em todos os casos reais.

## Medido (ângulo até colidir, por junta)

| Eixo | Pino antigo | Trava nova |
|---|---|---|
| Z — flexão no plano (o drape) | 3° | 3° |
| Y — fora do plano | 7° | 4,5° |
| X — twist ao longo da cadeia | livre | 3,5° |

Decisão do utilizador: manter como está.
