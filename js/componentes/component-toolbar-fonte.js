/**
 * component-toolbar-fonte.js
 * Componente "Fonte" — exemplo de fonte de tensão ideal (contínua, 12V),
 * com dois terminais. Pode ser editado no editor de componentes (inclusive
 * a tensão e o tipo DC/AC) como qualquer outro componente carregado.
 *
 * Os terminais têm "role" (rótulo) "+" e "−". Este arquivo ainda usa a
 * convenção antiga (sem nós próprios na fonte — ver PowerSource em
 * component-editor.js): como reserva, computeCircuitNets (tools.js) trata o
 * 1º terminal da definição como o polo "+" e o 2º como o polo "−" quando a
 * fonte não tem nodeAId/nodeBId. Se este componente for reaberto no editor,
 * ele ganha automaticamente os dois nós próprios (com um contato já ligando
 * cada um ao terminal correspondente), preservando esse mesmo comportamento
 * de forma explícita.
 *
 * Para usar: salve este arquivo na mesma pasta do index.html e adicione,
 * em index.html (antes de main.js), a linha:
 *   <script src="component-toolbar-fonte.js"></script>
 */
window.BUNDLED_COMPONENTS = window.BUNDLED_COMPONENTS || [];
window.BUNDLED_COMPONENTS.push({
  "id": "component-fonte-default",
  "name": "Fonte",
  "width": 60,
  "height": 40,
  "boxes": [
    { "x": -30, "y": -20, "width": 60, "height": 40 }
  ],
  "terminals": [
    { "id": "t1", "x": -30, "y": 0, "role": "+" },
    { "id": "t2", "x": 30, "y": 0, "role": "−" }
  ],
  "contacts": [],
  "sources": [
    { "x": 0, "y": 0, "voltage": 12, "type": "dc" }
  ],
  "__sourceFile": "component-toolbar-fonte.js"
});
