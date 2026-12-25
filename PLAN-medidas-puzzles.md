# Plano — Medidas na viewport dos Puzzles (estilo chaveiro)

## Objetivo
Mostrar **barras 3D com medidas junto à peça** + **cartão Largura/Altura/Profundidade** no canto + **botão Ruler** nas viewports de `/puzzle-slider` e `/puzzle-generator`, reaproveitando o padrão do chaveiro. Sem campo de nome. Controles de redimensionamento já existem — nada muda neles.

## Peças reaproveitadas (existentes)
- `src/components/dimensionsOverlay.ts` → `buildDimensionsOverlay(dimX, dimY, dimZ, font)` (barras + rótulos `N mm` roxo `#632CE5`)
- `src/components/ViewportDimensions.tsx` → cartão (Largura X / Altura Y / Profundidade Z)
- Padrão de fonte/toggle: `KeychainCanvas.tsx:164-173` (FontLoader `/roboto-three.json`) e `:570-582` (botão Ruler)
- Variante R3F com drei `<Text>`: `FlexiNameCanvas.tsx:171-229`

## 1. Puzzle Slider — `src/lib/PuzzleViewport3D.tsx`
Cena: **Z-up**, X/Y centrados, base em Z=0; `modelData.dimensions` = `outerWidth` × `outerDepth` × `totalHeight`.

1. Estado `showDimensions` (default `true`) + `dimFont` (FontLoader, igual ao chaveiro).
2. Efeito de sync do overlay (remove grupo anterior, recria):
   - Mapeamento de eixos: `buildDimensionsOverlay(outerWidth, totalHeight, outerDepth, font)` — o overlay coloca `dimY` ao longo de Z (altura ✓) e `dimZ` ao longo de Y (profundidade ✓).
   - Offset do grupo: `position.set(0, -outerDepth/2, totalHeight/2)` para compensar a convenção do overlay (Y 0-based, Z centrado) vs. cena do puzzle (X/Y centrado, base Z=0). Verificar visualmente e ajustar se necessário.
   - Só quando `viewMode === '3d'` (esconder em `front`/`play` para não poluir).
3. Botão **Ruler** (lucide) no painel top-right (`:648`), estilo chaveiro.
4. Cartão `<ViewportDimensions dimX={outerWidth} dimY={totalHeight} dimZ={outerDepth} />` em `absolute bottom-3 right-3 hidden sm:flex`.
5. Limpeza no unmount (dispose dos materiais/geometrias, como `KeychainCanvas.tsx:180-195`).

## 2. Puzzle Generator — `src/pages/PuzzleGenerator.tsx`
Cena R3F: **centrada pelo `<Center>`**, X=largura, Y=altura, Z=espessura (`config3D.width/height/thickness`).

1. Novo arquivo `src/components/DimensionsOverlayR3F.tsx`: componente com drei `<Text>` (copiar layout do `FlexiNameCanvas.tsx:171-229`, não alterar o FlexiName). Como o modelo é centrado em todos os eixos, posicionar as barras já na convenção desta cena:
   - Barra **largura** ao longo de X, acima da peça: `z = thickness/2 + 3.5`
   - Barra **altura** ao longo de Y, à direita: `x = width/2 + 3.5`
   - Barra **espessura** ao longo de Z, à esquerda: `x = -width/2 - 3.5`
   - Rótulos `"{valor} mm"`, `fontSize={4}`, cor `#632CE5`, rotações iguais ao FlexiName
2. Estado `showDimensions` (default `true`) + botão **Ruler** no painel top-right (`:1988`).
3. Renderizar dentro do `<Canvas>`: `{showDimensions && <DimensionsOverlayR3F dimX={width} dimY={height} dimZ={thickness} />}` (fora do `<Center>`, para não deslocar).
4. Cartão `<ViewportDimensions dimX={width} dimY={height} dimZ={thickness} />` em `absolute bottom-5 right-5` na aba 3D.

## Fora de escopo
- Nenhuma alteração em `dimensionsOverlay.ts`, `ViewportDimensions.tsx`, `KeychainCanvas` ou nos sliders existentes.

## Verificação
1. Lint/typecheck (`npm run lint` = `tsc --noEmit`).
2. Manual: `/puzzle-slider` — barras junto à peça, atualizam ao mover "Tamanho Total"/grade, Ruler alterna, cartão mostra W×H×D, play mode sem barras.
3. Manual: `/puzzle-generator` — barras atualizam com Largura/Altura/Espessura, Ruler alterna, cartão correto.
4. Regressão: chaveiro continua idêntico (componentes compartilhados intocados).

**Risco principal:** offsets das barras no Puzzle Slider podem precisar de ajuste fino após inspeção visual (mapeamento de eixos Z-up vs. convenção do overlay).
