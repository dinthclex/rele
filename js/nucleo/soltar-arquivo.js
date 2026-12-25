/**
 * soltar-arquivo.js — v0.195
 *
 * Arrastar um arquivo do computador e soltar em cima do app. Reconhece sozinho:
 *   - sessão/projeto (.json, "Salvar sessão") e exemplo gerado (assets/exemplos);
 *   - componente (.js de "Baixar componente", ou a definição dele em .json);
 *   - sequência de slides (.json).
 * Com a grade vazia, soltar em qualquer lugar abre. Com algo na grade aparecem
 * duas áreas: "Abrir" (substitui) e "Adicionar" (soma ao que já está lá). As
 * duas dão para desfazer com Ctrl+Z.
 *
 * lerArquivoDoApp também é usada pelos botões "Abrir sessão" e "Adicionar ao
 * projeto existente" (session.js).
 */

/**
 * Descobre o que é um arquivo do app a partir do texto dele. Devolve
 * { tipo: 'sessao' | 'slides' | 'componentes', data } ou lança um Error cuja
 * mensagem já é para a pessoa ler.
 */
function lerArquivoDoApp(texto, nome) {
  if (/\.js$/i.test(nome)) {
    // Só executa se for mesmo um arquivo de componente deste app.
    if (!/BUNDLED_COMPONENTS/.test(texto)) throw new Error(`"${nome}" não é um componente deste app (arquivo gerado por "Baixar componente").`);
    window.BUNDLED_COMPONENTS = window.BUNDLED_COMPONENTS || [];
    const antes = window.BUNDLED_COMPONENTS.length;
    try { new Function(texto)(); } catch (err) { throw new Error(`"${nome}" tem um erro e não pôde ser carregado: ${(err && err.message) || err}`); }
    const novos = window.BUNDLED_COMPONENTS.splice(antes).map(buildDefinitionFromExportedData).filter(Boolean); // não ficam na lista dos de fábrica
    if (!novos.length) throw new Error(`"${nome}" não tem nenhum componente reconhecível.`);
    novos.forEach((d) => { d.editado = true; }); // pode ter o id de um de fábrica: ao reabrir o projeto vale este (ver resolveLoadedDefinition, main.js)
    return { tipo: 'componentes', data: novos };
  }
  let data;
  try { data = JSON.parse(texto); } catch (err) { throw new Error(`"${nome}" não é um .json válido.`); }
  if (typeof expandirSessaoGerada === 'function') data = expandirSessaoGerada(data); // exemplo gerado: o circuito é montado agora (ver exemplos-gerados.js)
  if (data && Array.isArray(data.placed) && Array.isArray(data.components)) return { tipo: 'sessao', data };
  if (typeof _looksLikeSlideDeckFile === 'function' && _looksLikeSlideDeckFile(data)) return { tipo: 'slides', data };
  if (data && typeof data === 'object' && Array.isArray(data.terminals) && data.name) {
    const def = buildDefinitionFromExportedData(data);
    if (def) { def.editado = true; return { tipo: 'componentes', data: [def] }; }
  }
  throw new Error(`"${nome}" não parece ser um projeto, componente ou sequência de slides deste app.`);
}

(function () {
  let camada = null; // áreas de soltar, enquanto um arquivo está sendo arrastado por cima da página
  const temArquivo = (e) => !!e.dataTransfer && Array.from(e.dataTransfer.types || []).includes('Files');
  const avisar = (msg) => { if (typeof notificationCenter !== 'undefined' && notificationCenter) notificationCenter.notify(msg); };

  function mostrar() {
    if (camada) return;
    const vazia = !engine.objects.some((o) => o instanceof CustomComponentObject || o instanceof WireObject || o instanceof GridNode);
    camada = document.createElement('div');
    camada.className = 'soltar-arquivo';
    const area = (acao, titulo, texto) => `<div class="soltar-arquivo-area" data-acao="${acao}"><b>${titulo}</b><span>${texto}</span></div>`;
    camada.innerHTML = vazia
      ? area('abrir', 'Solte para abrir', 'Projeto ou exemplo (.json), componente (.js) ou slides (.json)')
      : area('abrir', 'Abrir', 'Substitui o que está na grade') + area('adicionar', 'Adicionar', 'Coloca ao lado do que já está na grade');
    document.body.appendChild(camada);
  }
  function esconder() { if (camada) camada.remove(); camada = null; }
  const areaEm = (e) => { const alvo = document.elementFromPoint(e.clientX, e.clientY); return alvo ? alvo.closest('.soltar-arquivo-area') : null; };

  async function receber(arquivos, acao) {
    let abriu = false;
    for (const f of arquivos) {
      try {
        const { tipo, data } = lerArquivoDoApp(await f.text(), f.name);
        if (tipo === 'sessao') {
          // Vários projetos de uma vez: o primeiro abre, os outros entram ao lado.
          if (acao === 'adicionar' || abriu) addSessionToScene(data, f.name); else loadSession(data, f.name);
          abriu = true;
        } else if (tipo === 'slides') {
          _currentSlideDeck = { name: data.name || f.name, slides: data.slides };
          openSlideBuilderDialog(engine, toolbar);
        } else {
          data.forEach((def) => registerComponent(def));
          avisar(data.length === 1 ? `Componente "${data[0].name}" carregado — já está na barra lateral.` : `${data.length} componentes carregados.`);
        }
      } catch (err) {
        console.warn('Arquivo solto não reconhecido:', err);
        avisar((err && err.message) || String(err));
      }
    }
  }

  window.addEventListener('dragenter', (e) => { if (temArquivo(e)) { e.preventDefault(); mostrar(); } });
  window.addEventListener('dragover', (e) => {
    if (!temArquivo(e)) return;
    e.preventDefault(); // sem isto o navegador não deixa soltar (e abriria o arquivo no lugar do app)
    e.dataTransfer.dropEffect = 'copy';
    mostrar();
    const sob = areaEm(e);
    camada.querySelectorAll('.soltar-arquivo-area').forEach((a) => a.classList.toggle('sob', a === sob));
  });
  window.addEventListener('dragleave', (e) => { if (temArquivo(e) && !e.relatedTarget) esconder(); }); // saiu da janela
  window.addEventListener('drop', (e) => {
    if (!temArquivo(e)) return;
    e.preventDefault();
    const unica = camada && camada.children.length === 1; const sob = areaEm(e);
    const acao = sob ? sob.dataset.acao : (unica ? 'abrir' : null);
    esconder();
    if (acao) receber(Array.from(e.dataTransfer.files), acao);
  });
})();
