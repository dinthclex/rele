/**
 * component-toolbar-term.js
 *
 * Componente "Terminal" — o mais simples possível: um único ponto de
 * conexão, sem desenho nenhum ao redor (nem retângulo, nem reta), sem
 * "kind" especial e sem drawScript. Serve como um ponto de junção/rótulo
 * solto na grade (ex.: marcar um pino nomeado no meio de um fio), montado
 * inteiramente com o que já existe no editor "Criar componente". Passo a
 * passo equivalente:
 *
 *   1. SEM retângulo: só o terminal mesmo, nada mais foi inserido — mas
 *      width/height (20x20) reservam uma área de clique/arrasto ao redor
 *      dele mesmo sem contorno desenhado (mesma técnica do GND — ver
 *      componentBoxes/hitTestPlacedComponent, tools.js, que caem de volta
 *      em width/height quando "boxes" está vazio).
 *   2. Ferramenta "Terminal": t1 (0,0) — único terminal, sem "role".
 *   3. "Baixar componente": gera este arquivo .js, no mesmo formato que o
 *      botão realmente produz (window.BUNDLED_COMPONENTS.push(...)).
 *
 * CORRIGIDO: a 1ª versão deste componente usava width:0/height:0 (hitbox
 * de um único pixel, em cima do próprio terminal). Isso tornava o
 * componente praticamente impossível de clicar/mover na grade principal
 * sempre que havia um fio ligado a ele — o fio tem uma tolerância de
 * clique bem maior (~10px, ver WIRE_SEGMENT_HIT_DISTANCE em tools.js) e
 * "ganhava" qualquer clique perto daquele ponto, mesmo a ordem de
 * prioridade nó > componente > fio (MoveComponentTool/SelectComponentTool.
 * onPointerDown) já estando correta — não havia hitbox de verdade para o
 * componente vencer.
 */
window.BUNDLED_COMPONENTS = window.BUNDLED_COMPONENTS || [];
window.BUNDLED_COMPONENTS.push({
  "id": "component-1785400000000-term",
  "name": "Terminal",
  "width": 20,
  "height": 20,
  "boxes": [],
  "lines": [],
  "terminals": [
    { "id": "t1", "x": 0, "y": 0 }
  ],
  "nodes": [],
  "contacts": [],
  "sources": [],
  "__sourceFile": "component-toolbar-term.js"
});
