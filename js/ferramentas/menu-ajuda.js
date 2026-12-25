/**
 * menu-ajuda.js — v0.195
 *
 * Botão "?" no canto superior direito, com o mesmo menu do catalogacao-itens:
 * Log de alterações, Baixar o app e Sobre — mais os exemplos prontos, a
 * explicação da simulação e os autotestes. O botão em si é criado junto com os
 * ícones do HUD (ver _rebuildPanelIconBar, hud.js).
 */
const APP_GITHUB = 'https://github.com/dinthclex/rele';

/** Exemplos que o app monta sozinho (os mesmos de assets/exemplos, sem precisar procurar o arquivo). */
const AJUDA_EXEMPLOS = [
  ['Computador a relés', 'computador-reles', {}, 'Memória, registradores, ULA, unidade de controle e display. Calcula Fibonacci.'],
  ['Computador a relés, 64 palavras', 'computador-reles', { enderecos: 6, programa: ['LDI 0', 'STA soma', 'LDI 6', 'STA vezes', 'laco: LDA soma', 'ADD numero', 'STA soma', 'OUT', 'LDA vezes', 'SUB um', 'STA vezes', 'JZ fim', 'JMP laco', 'fim: HLT', 'numero: 7', 'um: 1', 'soma: 0', 'vezes: 0'] }, '1953 relés. Multiplica 7 × 6 somando.'],
  ['ULA de 8 bits', 'ula-reles', { bits: 8 }, 'Oito operações, com chaves e visores hexadecimais.'],
  ['ULA de 16 bits', 'ula-reles', { bits: 16 }, 'A mesma ULA com 16 bits.'],
  ['ULA de 32 bits', 'ula-reles', { bits: 32 }, 'Dobrada em 2 faixas de 16 bits.'],
  ['ULA de 64 bits', 'ula-reles', { bits: 64 }, 'Dobrada em 4 faixas de 16 bits: mais de mil relés.'],
  ['8 registradores (reg3.4)', 'banco-registradores', { linhas: 8 }, 'Gravar, ler e apagar, todos no mesmo barramento.'],
  ['Semáforo', 'semaforo', {}, 'Motor com tambor e matriz de diodos.'],
  ['Motor oscilador', 'motor-oscilador', {}, 'O motor com came abrindo e fechando contatos.'],
  ['Relé oscilador', 'rele-oscilador', {}, 'Um relé que se desliga sozinho, com capacitor.'],
  ['Circuito RC', 'rc', {}, 'Carga e descarga de um capacitor no osciloscópio.'],
  ['Ponte retificadora', 'ponte-retificadora', {}, 'De corrente alternada para contínua.'],
];

const MenuAjuda = {
  _el: null,

  /** Abre/fecha o menu embaixo do botão. */
  alternar(botao) {
    if (this._el) { this.fechar(); return; }
    const el = document.createElement('div'); el.className = 'ajuda-menu';
    const item = (texto, dica, acao) => { const b = document.createElement('button'); b.type = 'button'; b.className = 'ajuda-item'; b.textContent = texto; b.title = dica; b.addEventListener('click', () => { this.fechar(); acao(); }); el.appendChild(b); };
    item('🗒️ Log de alterações', 'O que mudou em cada versão', () => showChangelogDialog());
    item('⬇️ Baixar o app', 'Abre a página do projeto no GitHub', () => this.baixar());
    item('ℹ️ Sobre', 'O que é este projeto', () => this.sobre());
    el.appendChild(document.createElement('hr'));
    item('📚 Exemplos prontos', 'Circuitos montados pelo próprio app', () => this.exemplos());
    item('⚡ Como a simulação funciona', 'As contas, o passo de tempo, relés, capacitores, motores', () => showSimulationInfoDialog());
    item('🧪 Autotestes', 'Monta circuitos conhecidos e compara com a conta feita à mão', () => mostrarTestesCircuito());
    document.body.appendChild(el); const r = botao.getBoundingClientRect();
    el.style.top = `${Math.round(r.bottom + 6)}px`; el.style.right = `${Math.max(6, Math.round(window.innerWidth - r.right))}px`;
    this._fora = (e) => { if (!el.contains(e.target) && !botao.contains(e.target)) this.fechar(); }; this._esc = (e) => { if (e.key === 'Escape') this.fechar(); };
    setTimeout(() => document.addEventListener('pointerdown', this._fora), 0); document.addEventListener('keydown', this._esc);
    this._el = el;
  },

  fechar() {
    if (!this._el) return;
    document.removeEventListener('pointerdown', this._fora); document.removeEventListener('keydown', this._esc);
    this._el.remove(); this._el = null;
  },

  /** Janela simples: título, conteúdo (elementos) e botões [[texto, ação, principal]]. */
  _janela(titulo, conteudo, botoes, largura) {
    const fundo = document.createElement('div'); fundo.className = 'choice-dialog-overlay'; const p = document.createElement('div'); p.className = 'choice-dialog-panel'; p.style.maxWidth = `${largura || 460}px`;
    const t = document.createElement('div'); t.className = 'choice-dialog-title'; t.textContent = titulo; p.appendChild(t); conteudo.forEach((e) => p.appendChild(e));
    const fechar = () => { fundo.remove(); document.removeEventListener('keydown', esc); }; const esc = (e) => { if (e.key === 'Escape') fechar(); };
    const linha = document.createElement('div'); linha.className = 'choice-dialog-buttons';
    [...(botoes || []), ['Fechar', null, !(botoes || []).length]].forEach(([texto, acao, principal]) => { const b = document.createElement('button'); b.type = 'button'; b.className = `choice-dialog-btn${principal ? ' primary' : ''}`; b.textContent = texto; b.addEventListener('click', () => { if (acao) acao(); else fechar(); }); linha.appendChild(b); });
    p.appendChild(linha); fundo.appendChild(p); fundo.addEventListener('mousedown', (e) => { if (e.target === fundo) fechar(); }); document.addEventListener('keydown', esc); document.body.appendChild(fundo);
    return fechar;
  },

  _paragrafo(texto) { const e = document.createElement('p'); e.className = 'ajuda-texto'; e.textContent = texto; return e; },

  _link() { const e = document.createElement('p'); e.className = 'ajuda-texto'; const a = document.createElement('a'); a.href = APP_GITHUB; a.target = '_blank'; a.rel = 'noopener noreferrer'; a.textContent = APP_GITHUB; e.appendChild(a); return e; },

  baixar() {
    this._janela('⬇️ Baixar o app', [
      this._paragrafo('O código fica no GitHub, neste endereço:'), this._link(),
      this._paragrafo('Na página, use "Code" e depois "Download ZIP" (ou o botão abaixo). Descompacte e dê dois cliques no index.html: o app abre direto no navegador, sem instalar nada e sem internet.'),
    ], [['Abrir no GitHub', () => window.open(APP_GITHUB, '_blank', 'noopener'), true], ['Baixar .zip', () => window.open(`${APP_GITHUB}/archive/HEAD.zip`, '_blank', 'noopener')]]);
  },

  sobre() {
    this._janela('Relé', [
      this._paragrafo('Um programa para desenhar circuitos e simulá-los eletricamente: relés, chaves, lâmpadas, LEDs, diodos, resistores, capacitores, indutores, motores, fontes, portas lógicas e instrumentos de medida. Tensões e correntes são calculadas de verdade, pelas leis de Ohm e de Kirchhoff.'),
      this._paragrafo('Dá para ver o mesmo circuito como esquema, como placa e em 3D, caminhar por cima dele com a simulação ligada e criar os próprios componentes. Vem com um computador completo feito só de relés.'),
      this._paragrafo('Funciona direto do arquivo, no navegador, sem internet.'), this._paragrafo('A Claude (Anthropic) participou da criação e elaboração deste projeto.'),
      this._paragrafo(`Versão ${CHANGELOG_ENTRIES[0].version} · ${new Date().getFullYear()}`), this._link(),
    ], [['Baixar no GitHub', () => window.open(APP_GITHUB, '_blank', 'noopener'), true], ['Log de alterações', () => showChangelogDialog()]]);
  },

  exemplos() {
    const lista = document.createElement('div'); lista.className = 'ajuda-exemplos'; let fechar = null;
    AJUDA_EXEMPLOS.forEach(([nome, gerador, parametros, texto]) => {
      const b = document.createElement('button'); b.type = 'button'; b.className = 'ajuda-exemplo'; const n = document.createElement('b'); n.textContent = nome; const d = document.createElement('span'); d.textContent = texto; b.append(n, d);
      b.addEventListener('click', async () => {
        fechar();
        if (engine.objects.some((o) => o instanceof CustomComponentObject) && await showChoiceDialog({ title: `Abrir "${nome}"?`, message: 'O que está na grade agora será substituído. Dá para voltar com Ctrl+Z.', choices: [{ label: 'Cancelar', value: false }, { label: 'Abrir', value: true, primary: true }] }) !== true) return;
        loadSession(expandirSessaoGerada({ formato: 'rele-gerador', gerador, parametros }), nome);
      });
      lista.appendChild(b);
    });
    fechar = this._janela('📚 Exemplos prontos', [lista], [], 560);
  },
};
