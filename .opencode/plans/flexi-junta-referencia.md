# Plano — junta do chaveiro flexi igual à referência

Substituir a língua-placa horizontal (túnel fechado, invisível de cima) pelo dedo de
altura total da referência `148_flexi_keychain_name.3mf` — fenda aberta no topo/base,
asas cilíndricas atrás do lábio. Decisão do usuário: **"Igual à referência"** (não um
cilindro literal no eixo Z).

## Escopo

Apenas `src/lib/flexiName/*` + texto de ajuda em `FlexiNameControls.tsx`.
`FlexiModelCreator`/`FlexiFromPhoto` (`addPegSocketJoint` em `lib/csg.ts`) intactos;
`src/lib/__tests__/csgJoint.test.ts` não muda.

## Alvo numérico (proporções da referência)

T = espessura total do bloco (ex.: 3.75), W = `tongueWidth`, H = `blockHeight`,
mouth = `rightFace + jointGap`, yc = H/2, mid = T/2.
Referência medida: T=5.72, W=4.4.

| Grandeza | Fórmula | Ref (T=5.72, W=4.4) |
|---|---|---|
| lábio `lipT` | `max(0.35, 0.133·Tj)` | 0.76 |
| folga x/z `clearX` | `max(0.25, 0.131·Tj)` | 0.75 |
| raio da asa `wingR` | `0.236·Tj` | 1.35 |
| raio da ponta `tipR` | `0.553·Tj` | 3.165 |
| centro da asa `wingCx` | `mouth + lipT + wingR + clearX` (= mouth+T/2) | −24.05 |
| centro da ponta `tipCx` | `wingCx − 0.053·Tj` (ponta = `tipCx+tipR`) | −24.355 |
| fundo do canal | `tip + max(0.25, 0.138·Tj)` | mouth+6.51 |
| meia-largura do canal | `0.789·W_eff` | 3.47 |
| asa até `wingOuter` | `1.045·W_eff` | 4.60 |
| cavidade y `cavityHalf` | `min(H/2 − 0.7, wingOuter + max(0.2, 0.069·W_eff))` | 4.90 |
| cavidade z `cavityZHalf` | `wingR + clearX` | 2.10 |
| núcleo y | `±W_eff/2`, z = `[0, T]` (altura total) | ±2.20 |
| profundidade da fenda | ≈ `Tj` (clamp abaixo) | 6.51 |

**Clamps de robustez** (parâmetros extremos do UI: T 2.0–6.8, W 2–5, H 10–28):

- `Tj = min(T, (femaleWidth − 1.2)/1.138)` — fenda nunca atravessa o bloco direito
  (largura mínima 5.2 mm → Tj ≥ 3.5).
- `W_eff = min(tongueWidth, (H/2 − 1)/1.114)` — cavidade cabe em H.

Invariantes da trava (sempre verdadeiros pelas razões): `wingOuter > canalHalf`
(1.045 > 0.789) → asa bate no lábio ao puxar; `cavityX1 < fundo`;
`lipT + wingR + clearX ≈ Tj/2`.

## Mudanças

### 1. `src/lib/flexiName/joint.ts` (só números)

- `FlexiJointInput` ganha `femaleWidth: number`.
- `FlexiJointParts` → `{ lipT, clearX, wingR, wingOuter, core: { x0, tipCx, tipR,
  z0, z1, yHalf }, channel: JointBox, cavity: JointBox }`
  (remove `roofT/plateT/headLen/headW/tongue/head/throat/chamber`).
- `channel`: x `[mouth − 1, fundo]`, y `[yc ± canalHalf]`, z `[−1, T+1]`
  (estende além das faces → evita faces coplanares no subtract; abre topo/base).
- `cavity`: x `[mouth + lipT, wingCx + wingR + clearX]`, y `[yc ± cavityHalf]`,
  z `[mid ± cavityZHalf]`.
- `core.x0 = rightFace − 0.6` (root mantido).

### 2. `src/lib/flexiName/geometry.ts`

- `coreGeometry(parts)`: `THREE.Shape` em (x→X, z→Y): retângulo `x0→tipCx` clipado
  em z∈[0,T] + arco da ponta — se `tipR ≥ T/2`: linha até
  `tipCx+sqrt(tipR²−(T/2)²)`, `absarc(tipCx, mid, tipR, −β, +β, false)`; senão aresta
  vertical + arco semicircular. Extrusão `depth = W_eff`, `bevelEnabled: false`,
  depois `rotateX(π/2)` + `translate(0, yc + W_eff/2, 0)` → y ∈ [yc±W_eff/2],
  z ∈ [0,T].
- `wingsGeometry(parts)`: um `CylinderGeometry(wingR, wingR, 2·wingOuter, 32)`
  (eixo Y por default) centrado em `(wingCx, yc, mid)` — passa pelo núcleo
  (overlap sólido; asa ⊂ disco da ponta) e projeta `±wingOuter` em y.
- Loop de CSG (geometry.ts:518-531):
  ```ts
  blocks[i]   = union(union(blocks[i], coreGeometry(parts)), wingsGeometry(parts));
  blocks[i+1] = subtract(subtract(blocks[i+1], jointBox(parts.channel)), jointBox(parts.cavity));
  ```
- Exportar `coreGeometry`/`wingsGeometry` para os testes reutilizarem a produção.

### 3. `src/components/FlexiNameControls.tsx` (~linha 367)

Help text → "O dedo com asas nasce no bloco da esquerda e entra na fenda aberta do
bloco da direita; as asas atrás do lábio impedem a junta de desmontar."

### 4. Reescrever `src/lib/flexiName/__tests__/joint.test.ts`

`buildPair` monta macho/fêmea com os novos builders + `jointBox`:

1. Repouso: `intersect(male, female) ≈ 0`.
2. Trava ao puxar: `male.translate(−1.5, 0, 0)` → `intersect > 0`.
3. Trava ao empurrar: `+1.5` em X → `intersect > 0`.
4. Fenda aberta no topo: `channel.z0 < 0 && channel.z1 > T`.
5. Folgas: `canalHalf − W/2`, `cavityHalf − wingOuter`, `cavityZHalf − wingR`,
   `fundo − tip` ≥ 0.15; `wingCx − wingR − cavityX0 ≈ clearX`.
6. Encaixe: y ∈ [0, H], `fundo − mouth ≤ femaleWidth − 1`,
   `wingOuter > canalHalf`.
7. Extremos: T=1.5→6, W=2→5, H=10 — invariantes valem com os clamps.

## Riscos

- **CSG coplanar** (núcleo z=0/T coincidente com faces do bloco na zona de root):
  three-bvh-csg lida bem, mas verificar `isWatertight` no probe; contorno se artefar:
  extruir núcleo com z±0.05 e `intersect` com faixa `[0,T]`.
- Folga asa/cavidade ≈ 0.22 mm com W=3.2 (proporção da referência) — floor 0.2
  embutido na fórmula.
- Canto arredondado do bloco come parte do lábio em H=10 (≈1 mm de engate/lado) —
  teste 2 cobre via CSG.

## Verificação (critérios de sucesso)

1. `npx vitest run src/lib/flexiName` → todos passam.
2. `npx vitest run` → 1507/1508 (só falha preexistente `puzzlePaintBake`).
3. `npx tsc --noEmit` → nenhum erro novo em `flexiName/` (65 preexistentes).
4. Probe tsx em `/tmp/opencode` (stub `document` + node-canvas): monta o par nos
   defaults e extremos, imprime razões vs referência, `intersect` nas 4 direções,
   `isWatertight`.
5. Screenshots antes/depois (vista de topo mostrando a fenda + vista lateral).
6. Diff confinado aos 4 arquivos; commit `feat: junta do flexi com dedo e asas igual
   a referencia` (pt-BR sem acentos).

## Estado

- [x] 1 · `joint.ts` — `computeJointParts` com `femaleWidth`, dedo + asas
- [x] 2 · `geometry.ts` — `coreGeometry`/`wingsGeometry` + loop de CSG
- [x] 3 · `FlexiNameControls.tsx` — texto de ajuda novo
- [x] 4 · `joint.test.ts` — reescrito (7 testes)
- [x] 5 · `vitest run src/lib/flexiName` → 14/14; suíte completa → 1510/1511
      (só a falha preexistente `puzzlePaintBake`); `tsc --noEmit` → saída byte a
      byte idêntica ao baseline (61 erros preexistentes, nenhum em `flexiName/`)
- [x] 6 · probe `/tmp/opencode/probe_junta.mts`: razões = referência em todos os
      casos (defaults + T 2,0–6,8 + W 2–5 + H 10–28 + extremos), repouso
      `intersect=0`, trava > 0 em ±X/±Y/±Z
- [x] 7 · capturas antes/depois (`/tmp/opencode/junta_before_after.png`): topo
      mostra a fenda aberta, lado e junta comparados; dims iguais (68,7×17,7×5,8),
      volume 4,5 → 4,4 cm³

## `isWatertight` — desvio do plano (não aplicado o remédio z±0,05)

O probe devolve `watertight=false`, mas a causa é genérica do CSG, não da junta:

- `isWatertight` (`lib/csg.ts:477`) não weld geometria indexada e, na não
  indexada, welda por **todos** os atributos (`mergeVertices` soma `normal`) —
  falso-negativo até para `BoxGeometry` puro (24 "bordas").
- Reprodução mínima `box ∪ cilindro` (sem relação com a junta): **484** bordas
  abertas mesmo com weld só-posição em 1e-6 — são T-junctions da triangulação do
  three-bvh-csg em faces cortadas por círculo; `box` e `cilindro` isolados = 0.
- OLD (só caixas): 63 bordas · NEW: 568 — a diferença é o cilindro das asas
  (≈527) + a raiz coplanares com as faces do bloco (≈51).
- O remédio previsto (núcleo z±0,05 + `intersect` com faixa `[0,T]`) atacaria só
  ≈51/568 e exige um passe CSG extra com faces coplanares na trelice — não
  aplicado. Evidência prática: repouso = 0, travas > 0 nos 6 eixos, volumes
  corretos; o OLD em produção já subtraía o cilindro da argola no bloco 0 com a
  mesma classe de artefato.
