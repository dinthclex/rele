/**
 * benchmark.js
 * "Benchmark automático: desenho direto vs minibuffer" — pedido do usuário,
 * como investigação de desempenho para decidir, por tipo de componente e
 * nível de zoom, se vale mais a pena desenhar direto no canvas principal
 * (obj.render, tools.js) ou desenhar UMA VEZ num canvas pequeno à parte
 * ("minibuffer") e só copiar (ctx.drawImage) daí em diante.
 *
 * Módulo isolado de propósito (pedido explícito do usuário: "se falhar um
 * módulo, não prejudica o resto") — carregado por conta própria (ver
 * index.html), sem nenhuma outra parte do app depender dele. Se algo aqui
 * lançar um erro, só a janela de resultados fica quebrada; o resto do app
 * (grade, simulação, configurações) continua funcionando normalmente, já
 * que nenhuma outra função do projeto chama nada deste arquivo durante o
 * funcionamento normal — só o botão dedicado (ver settings.js) é que aciona
 * este código, sob demanda.
 *
 * Metodologia (resumida, mostrada também no topo da janela de resultados):
 * para cada definição de componente cadastrado na barra lateral e cada
 * nível de zoom testado, mede o tempo de N desenhos DIRETOS (obj.render
 * chamado de novo a cada vez) contra o tempo de desenhar UMA VEZ num canvas
 * pequeno (do tamanho exato do componente, na escala do zoom testado) e
 * fazer N cópias (ctx.drawImage) desse resultado. Números menores = mais
 * rápido. Isto é uma medição de PERFORMANCE BRUTA de desenho, não leva em
 * conta o custo (também real) de gerenciar/invalidar um minibuffer por
 * componente numa cena de verdade (ver Engine._captureZoomBuffer, engine.js,
 * para um exemplo do preço de administrar isso em escala maior).
 *
 * NÍVEIS DE ZOOM TESTADOS (pedido do usuário: "deve ser com todos os níveis
 * de zoom que a roda do mouse produz"): a roda do mouse, na grade principal,
 * vai de "camera.minScale" (0.1) até "camera.maxScale" (10) — ver
 * Engine.Camera.zoomAt, engine.js. BENCHMARK_ZOOM_LEVELS cobre essa faixa
 * INTEIRA (do mínimo ao máximo alcançável de verdade pela roda), com mais
 * pontos perto de 1 (onde a maioria do uso de verdade acontece) e alguns nos
 * extremos — não só um punhado de valores "redondos" no meio como antes.
 *
 * EXECUÇÃO EM LOTES (pedido do usuário: "para não travar tudo, na hora de
 * fazer os testes, faça parte e apresente, faça mais uma parte e apresente,
 * até o final dos testes") — ver runComponentDrawBenchmarkProgressive, mais
 * abaixo: em vez de rodar TUDO de uma vez numa única chamada síncrona (o que
 * travava a aba inteira por vários segundos com muitos componentes/níveis de
 * zoom), processa UM nível de zoom por vez (todos os componentes daquele
 * zoom), devolve o controle ao navegador entre um lote e outro (via
 * requestAnimationFrame) e chama um callback de progresso a cada lote — a
 * janela de resultados (showComponentDrawBenchmarkDialog) usa isso para ir
 * preenchendo a tabela aos poucos, em vez de ficar "Rodando..." parada até o
 * fim.
 */

const BENCHMARK_ZOOM_LEVELS = [0.1, 0.15, 0.25, 0.4, 0.5, 0.75, 1, 1.5, 2, 3, 4, 6, 8, 10];
const BENCHMARK_ITERATIONS = 250;

/** Definições únicas cadastradas na barra lateral (uma por "id" de catálogo). */
function _benchmarkComponentDefinitions(toolbar) {
  const seen = new Map();
  (toolbar.tools || [])
    .filter((t) => t instanceof CustomComponentTool)
    .forEach((t) => { if (!seen.has(t.definition.id)) seen.set(t.definition.id, t.definition); });
  return Array.from(seen.values());
}

/** Tempo total (ms) de rodar "fn()" "iterations" vezes seguidas. */
function _benchmarkMeasure(fn, iterations) {
  const start = performance.now();
  for (let i = 0; i < iterations; i += 1) fn();
  return performance.now() - start;
}

/**
 * Caixa delimitadora (mundo) das peças de uma definição — usada só para
 * dimensionar o minibuffer do tamanho certo (com uma margem de segurança).
 * Reserva de 40x40 se a definição não tiver nenhuma caixa (ex.: só
 * terminais/contatos).
 */
function _benchmarkDefinitionBounds(definition) {
  const w = (definition.width || 40) / 2; const h = (definition.height || 40) / 2; // a origem do componente é o centro dele
  return { minX: -w, minY: -h, maxX: w, maxY: h };
}

/**
 * Mede UM componente num UM nível de zoom — o trabalho unitário da medição em
 * lotes, abaixo.
 */
function _benchmarkMeasureOne(engine, obj, definition, zoom, scratchCtx, scratch) {
  const camera = { x: 200, y: 200, scale: zoom };

  let directMs = null;
  try {
    directMs = _benchmarkMeasure(() => {
      scratchCtx.clearRect(0, 0, scratch.width, scratch.height);
      obj.render(scratchCtx, camera, scratch, engine);
    }, BENCHMARK_ITERATIONS);
  } catch (err) {
    directMs = null;
  }

  let bufferMs = null;
  try {
    const bounds = _benchmarkDefinitionBounds(definition);
    const pad = 10;
    const width = Math.max(4, Math.ceil((bounds.maxX - bounds.minX + pad * 2) * zoom));
    const height = Math.max(4, Math.ceil((bounds.maxY - bounds.minY + pad * 2) * zoom));
    const mini = document.createElement('canvas');
    mini.width = width;
    mini.height = height;
    const miniCtx = mini.getContext('2d');
    const miniCamera = { x: (-bounds.minX + pad) * zoom, y: (-bounds.minY + pad) * zoom, scale: zoom };
    obj.render(miniCtx, miniCamera, mini, engine); // desenha 1 vez só — o custo disso NÃO entra na medição abaixo
    bufferMs = _benchmarkMeasure(() => {
      scratchCtx.clearRect(0, 0, scratch.width, scratch.height);
      scratchCtx.drawImage(mini, 150, 150);
    }, BENCHMARK_ITERATIONS);
  } catch (err) {
    bufferMs = null;
  }

  return {
    name: definition.name || definition.id,
    kind: definition.kind,
    zoom,
    directMs,
    bufferMs,
    winner: (directMs != null && bufferMs != null)
      ? (directMs < bufferMs ? 'Direto' : 'Minibuffer')
      : '—',
  };
}

/**
 * Versão EM LOTES do benchmark (pedido do usuário: "para não travar tudo, na
 * hora de fazer os testes, faça parte e apresente, faça mais uma parte e
 * apresente, até o final dos testes") — processa um NÍVEL DE ZOOM por vez
 * (todos os componentes cadastrados, naquele zoom), devolve o controle ao
 * navegador entre um lote e outro (requestAnimationFrame, que deixa a aba
 * respirar/repintar em vez de travar numa única chamada síncrona longa) e
 * chama "onChunk(resultsSoFar, doneCount, totalCount)" a cada lote concluído
 * — a janela de resultados (showComponentDrawBenchmarkDialog) usa isso para
 * ir preenchendo a tabela progressivamente. Ao final, chama
 * "onDone(allResults)". Se não houver NENHUM componente cadastrado, chama
 * onDone([]) direto, sem nenhum lote.
 */
function runComponentDrawBenchmarkProgressive(engine, toolbar, onChunk, onDone) {
  const definitions = _benchmarkComponentDefinitions(toolbar);
  const scratch = document.createElement('canvas');
  scratch.width = 400;
  scratch.height = 400;
  const scratchCtx = scratch.getContext('2d');

  const objByDefinition = new Map();
  definitions.forEach((definition) => {
    try {
      objByDefinition.set(definition, new CustomComponentObject(definition, 0, 0, 0, 1));
    } catch (err) {
      // definição não instanciável (não deveria acontecer) — pula, fica de fora dos resultados
    }
  });

  const allResults = [];
  const totalChunks = BENCHMARK_ZOOM_LEVELS.length;
  let chunkIndex = 0;

  if (!objByDefinition.size || !totalChunks) {
    onDone(allResults);
    return;
  }

  function runNextChunk() {
    const zoom = BENCHMARK_ZOOM_LEVELS[chunkIndex];
    objByDefinition.forEach((obj, definition) => {
      allResults.push(_benchmarkMeasureOne(engine, obj, definition, zoom, scratchCtx, scratch));
    });
    chunkIndex += 1;
    if (typeof onChunk === 'function') onChunk(allResults, chunkIndex, totalChunks);
    if (chunkIndex < totalChunks) {
      requestAnimationFrame(runNextChunk); // devolve o controle ao navegador antes do próximo nível de zoom
    } else {
      onDone(allResults);
    }
  }
  requestAnimationFrame(runNextChunk);
}

function _benchmarkResultsTableHtml(results) {
  const fmt = (v) => (v != null ? v.toFixed(2) : '—');
  const rows = results.map((r) => `
    <tr>
      <td>${r.name}</td>
      <td>${r.zoom}x</td>
      <td>${fmt(r.directMs)}</td>
      <td>${fmt(r.bufferMs)}</td>
      <td><strong>${r.winner}</strong></td>
    </tr>`).join('');
  return `
    <p style="margin:0 0 10px;color:#bbb;font-size:12px;">
      Tempo total (ms) de ${BENCHMARK_ITERATIONS} desenhos seguidos, por método — menor é mais rápido.
      "Minibuffer" não conta o desenho inicial (só as cópias via drawImage).
    </p>
    <table class="benchmark-results-table">
      <thead>
        <tr><th>Componente</th><th>Zoom</th><th>Direto (ms)</th><th>Minibuffer (ms)</th><th>Mais rápido</th></tr>
      </thead>
      <tbody>${rows}</tbody>
    </table>`;
}

/**
 * Abre uma janela modal simples (reaproveitando as classes visuais de
 * showChoiceDialog, dialog.js) mostrando "Rodando..." e, no quadro
 * seguinte (pra deixar essa mensagem aparecer antes de travar a thread com
 * o benchmark em si), preenche com a tabela de resultados.
 */
function showComponentDrawBenchmarkDialog(engine, toolbar) {
  const overlay = document.createElement('div');
  overlay.className = 'choice-dialog-overlay';
  const panel = document.createElement('div');
  panel.className = 'choice-dialog-panel benchmark-dialog-panel';

  const titleEl = document.createElement('div');
  titleEl.className = 'choice-dialog-title';
  titleEl.textContent = 'Benchmark: desenho direto vs minibuffer';
  panel.appendChild(titleEl);

  const messageEl = document.createElement('div');
  messageEl.className = 'choice-dialog-message';
  messageEl.textContent = 'Rodando o benchmark (pode levar alguns segundos)...';
  panel.appendChild(messageEl);

  const buttonsEl = document.createElement('div');
  buttonsEl.className = 'choice-dialog-buttons';
  const closeBtn = document.createElement('button');
  closeBtn.type = 'button';
  closeBtn.className = 'choice-dialog-btn primary';
  closeBtn.textContent = 'Fechar';
  panel.appendChild(buttonsEl);
  buttonsEl.appendChild(closeBtn);

  overlay.appendChild(panel);

  function finish() {
    overlay.remove();
    document.removeEventListener('keydown', onKeyDown);
  }
  function onKeyDown(e) { if (e.key === 'Escape') finish(); }
  document.addEventListener('keydown', onKeyDown);
  closeBtn.addEventListener('click', finish);
  overlay.addEventListener('mousedown', (e) => { if (e.target === overlay) finish(); });

  document.body.appendChild(overlay);

  // Execução em LOTES (ver runComponentDrawBenchmarkProgressive, acima) —
  // pedido do usuário: em vez de uma única chamada síncrona que travava a
  // aba até tudo terminar, cada nível de zoom concluído já atualiza a
  // mensagem/tabela na hora ("faça parte e apresente, faça mais uma parte e
  // apresente"), com uma barra de progresso simples mostrando quantos dos
  // níveis de zoom já foram testados.
  try {
    runComponentDrawBenchmarkProgressive(
      engine,
      toolbar,
      (resultsSoFar, done, total) => {
        const pct = Math.round((done / total) * 100);
        messageEl.innerHTML = `
          <p style="margin:0 0 8px;color:#bbb;font-size:12px;">
            Rodando... nível de zoom ${done}/${total} concluído.
          </p>
          <div style="background:#333;border-radius:4px;height:6px;margin-bottom:12px;overflow:hidden;">
            <div style="background:#4fc3f7;height:100%;width:${pct}%;"></div>
          </div>
          ${_benchmarkResultsTableHtml(resultsSoFar)}`;
      },
      (allResults) => {
        messageEl.innerHTML = allResults.length
          ? _benchmarkResultsTableHtml(allResults)
          : '<p style="color:#bbb;">Nenhum componente cadastrado na barra lateral para testar.</p>';
      },
    );
  } catch (err) {
    messageEl.innerHTML = `<p style="color:#e57373;">Erro ao rodar o benchmark: ${(err && err.message) || err}</p>`;
  }
}
