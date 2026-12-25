/**
 * components-data.js
 * Garante que window.BUNDLED_COMPONENTS exista antes dos arquivos de
 * componente (component-toolbar-*.js) serem carregados. Cada componente
 * baixado pelo botão "Baixar componente" vem no seu próprio arquivo .js,
 * nomeado como "component-toolbar-<nome>.js", e se autorregistra aqui ao
 * ser incluído via <script> no index.html — sem fetch, sem servidor e sem
 * localStorage.
 *
 * Para incluir um componente baixado:
 *   1. Salve o arquivo .js baixado (ex.: component-toolbar-rele.js) nesta
 *      mesma pasta, ao lado do index.html.
 *   2. Adicione, em index.html, uma linha
 *      <script src="component-toolbar-rele.js"></script>
 *      depois desta linha (components-data.js) e antes de main.js.
 */
window.BUNDLED_COMPONENTS = window.BUNDLED_COMPONENTS || [

/* coloque aqui novos componentes como JSON */

];
