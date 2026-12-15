# Bichinhos (SVG) do Topo de Bolo / Chaveiro

Um arquivo `.svg` por bicho. O nome do arquivo vira o id usado no app:
`gato.svg`, `cachorro.svg`, `macaco.svg`, `coelho.svg`...

## Regras para o desenho virar peça 3D

- Contorno **fechado e preenchido** (`<path>`/`<polygon>` com `fill`). Sem `stroke`,
  sem `<text>`, sem imagens embutidas.
- Sem detalhes soltos: traço de 1–2 mm vira ponto fino e quebra na impressão.
  Olho, boca e nariz devem ser parte da massa ou ficar de fora.
- Pode ter `viewBox` em qualquer escala — o tamanho em mm é definido no app.
- Camadas de cor: um arquivo por camada (`macaco-corpo.svg`, `macaco-cara.svg`,
  `macaco-contorno.svg`), todos com o mesmo `viewBox`, para cada cor virar uma
  camada extrudada como na referência.
