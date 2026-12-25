/**
 * simulation-info.js
 *
 * Janela "Sobre a simulação", acessível pela janela de Configurações (ver
 * settings.js, botão "Ver como a simulação funciona"). Só texto explicativo
 * — nenhuma opção aqui, é o mesmo padrão de changelog.js (showChangelogDialog),
 * só que com parágrafos em vez de uma lista de itens por versão.
 *
 * Para adicionar uma seção nova: acrescente um item ao array
 * SIMULATION_INFO_SECTIONS, no formato:
 *   { title: 'Título da seção', paragraphs: ['primeiro parágrafo', 'segundo parágrafo'] }
 */

const SIMULATION_INFO_SECTIONS = [
  {
    title: 'Ativar animação',
    paragraphs: [
      'O botão "Ativar animação" (barra lateral) liga/desliga engine.simulationActive. Desligado, tudo na grade é tratado como "sem energia nenhuma" — nenhuma fonte, Vcc ou fonte de verdade alimenta nada, então relés desenergizam (a haste anima de volta ao repouso, NF) e lâmpadas/LEDs apagam, exatamente como se a energia de tudo tivesse sido cortada. Ligado, as redes elétricas são calculadas de verdade a cada passo de simulação.',
    ],
  },
  {
    title: 'Passo de tempo fixo (a lógica não depende do FPS)',
    paragraphs: [
      'Com a grade cheia de componentes, o navegador pode não conseguir desenhar 60 quadros por segundo — o FPS cai. Sem cuidado, isso afetaria também o RESULTADO da simulação, não só a suavidade da animação: a lógica de conexão de cada componente dinâmico (relé, chave, porta lógica) só era recalculada 1x por quadro renderizado, então uma cadeia de vários relés em série (o contato de um alimentando a bobina do próximo) levava "1 quadro renderizado por elo" pra propagar. A 60fps isso é imperceptível (uns 16ms por elo); com o FPS baixo, cada elo passa a custar o tempo inteiro daquele quadro lento (podem ser 200-300ms), e um pulso de desarme com duração real fixa pode nunca terminar de propagar a tempo — um relé que deveria desligar "trava" ligado.',
      'A correção: a lógica do circuito roda em passos de tempo FIXO (1/60s, o equivalente a 60fps), simulados internamente quantas vezes forem necessárias a cada quadro pra cobrir o tempo real decorrido desde o quadro anterior. Com o navegador rendendo a 60fps ou mais, isso dá exatamente 1 passo de lógica por quadro (nenhum custo extra); com o FPS mais baixo, vários passos rodam de uma vez dentro da mesma chamada — a lógica continua se comportando como se estivesse a 60fps o tempo todo, mesmo que o desenho na tela apareça mais devagar. Existe também um limite de passos processados de uma vez (evita travar tentando "recuperar" um atraso enorme, ex.: a aba ficou em segundo plano por um tempo) — nesse caso raro e extremo, a simulação fica um pouco atrás do relógio de verdade, em vez de travar tentando processar tudo de uma só vez.',
    ],
  },
  {
    title: 'Histerese e tempo de ativação do relé',
    paragraphs: [
      'Um relé eletromecânico de verdade não liga e desliga no mesmo limiar de tensão: costuma ACIONAR (armar) só perto de 80% da tensão nominal da bobina, mas continuar atracado (retenção) até a tensão cair bem mais, perto de 50% — abaixo disso é que desarma de vez. A simulação segue essa mesma histerese: uma vez energizado, um relé só desenergiza quando a tensão da bobina cai abaixo do limiar de RETENÇÃO (mais baixo), não do limiar de ACIONAMENTO (mais alto) de novo.',
      'A troca de posição da haste (comum-NF para comum-NA, ou vice-versa) não é instantânea: leva um "tempo de ativação" (150ms de fábrica, editável por relé na janela de informações — duplo-clique na instância já colocada), e nunca toca os dois contatos ao mesmo tempo — a haste solta um contato antes de tocar o outro (break-before-make), igual a um relé de verdade.',
    ],
  },
  {
    title: 'Terminal flutuando',
    paragraphs: [
      'Um terminal mostra sua tensão calculada (ex.: "12V") só enquanto a simulação está ativa. Quando esse terminal não está ligado a NENHUMA fonte de tensão alcançável (nem GND, nem Vcc, nem uma fonte de verdade, nem um resistor/diodo alimentado por uma dessas), ele aparece como "flutuando" em vez de "0V" — 0V sugeriria (de forma enganosa) uma ligação de verdade à terra, quando na real ninguém está definindo essa tensão. Isso só muda a EXIBIÇÃO: internamente, um terminal flutuante ainda é tratado como 0V para fins de cálculo (relé, lâmpada, resistor), exatamente como sempre foi.',
    ],
  },
  {
    title: 'Editar uma instância x editar o modelo inteiro',
    paragraphs: [
      'A caixa de informações (duplo-clique num componente já colocado na grade) SEMPRE edita só aquela instância isolada — as demais já colocadas do mesmo tipo, e o modelo na barra lateral, continuam com o valor de fábrica, a não ser que também sejam editadas uma a uma. A ÚNICA exceção são Vcc e GND: como fazem parte do mesmo barramento fictício do projeto inteiro (todo Vcc compartilha a mesma tensão, todo GND o mesmo "zero"), editar um deles pela caixa de informações muda TODOS os já colocados (e os próximos também). Essa mesma nota aparece no topo da caixa de informações de qualquer componente, antes de qualquer campo.',
      'Para mudar o valor de FÁBRICA de um tipo inteiro (Resistor, Diodo ou Relé) de uma vez — sem precisar editar instância por instância — use o botão "Editar valores padrão" na janela "Componentes" (barra lateral). Se algum componente desse tipo já tiver sido modificado individualmente na grade (pela caixa de informações), essa janela avisa e pergunta se a mudança deve valer para eles também (apagando o ajuste próprio de cada um) ou só para os demais.',
    ],
  },
  {
    title: 'Resistores, diodos e portas lógicas',
    paragraphs: [
      'Resistores e diodos usam um cálculo de verdade (lei de Ohm/análise nodal), não uma simples propagação de tensão — a resistência e a queda de tensão de cada um são editáveis por instância (duplo-clique na grade), caindo no valor de fábrica do modelo quando a instância não tiver o seu próprio.',
      'Portas lógicas (E/OU/NÃO) contam como uma fonte de tensão fixa (0V ou o nível alto configurado) para os resistores/diodos ao redor. Como uma porta pode receber sua entrada de um divisor de tensão (dois resistores) que por sua vez depende da saída de OUTRA porta, a simulação resolve portas e resistores/diodos em várias rodadas dentro do MESMO passo, até nenhuma porta mudar de saída mais — cobre cadeias "porta → divisor → porta → divisor → ..." inteiras, sem esperar passos extras.',
    ],
  },
  {
    title: 'Como a conta é feita (e por que milhares de relés não pesam)',
    paragraphs: [
      'Tudo que está ligado por fio vira uma rede numerada; cada contato de relé ou chave é uma ponte que liga ou separa duas redes; resistores, bobinas, diodos, capacitores, indutores e fontes são ramos entre duas redes. Somando as correntes de cada rede (Kirchhoff) com a corrente de cada ramo (Ohm) sai o sistema de equações que dá as tensões.',
      'Essa montagem só é refeita quando o circuito é editado. Durante a simulação, quando um contato muda, o cálculo refaz só a região alcançada por ele, parando no GND, no Vcc e nas saídas de fontes e portas. Num projeto com 1536 relés isso baixou o custo de cada passo de 15 ms para 0,25 ms.',
      '"Atualização sob demanda" (ligada de fábrica) pula os passos em que comprovadamente nada mudaria: nenhuma haste andando, nenhum contato recém-mudado, nenhum capacitor carregando, nenhum motor girando. O resultado é idêntico ao de calcular sempre.',
    ],
  },
  {
    title: 'Capacitor, indutor, motor e geradores',
    paragraphs: [
      'Capacitor e indutor guardam o estado de um passo para o outro (a tensão e a corrente, respectivamente). Quando há algum deles, ou um gerador de onda, os passos ficam quatro vezes mais finos (1/240 s).',
      'O motor gira na velocidade proporcional à tensão, com inércia; a polaridade dá o sentido. Nos modelos com came ou tambor, cada came fecha um contato durante um pedaço da volta: é um oscilador e um sequenciador. O osciloscópio mostra a tensão ao longo do tempo simulado (duplo-clique nele para mudar quantos segundos cabem na tela).',
      'Vcc encostado no GND, ou duas fontes diferentes encostadas uma na outra, é curto-circuito: o HUD avisa.',
    ],
  },
  {
    title: 'Controle de velocidade e play/pause',
    paragraphs: [
      'O controle "Velocidade" no HUD (canto superior direito) vai de 5% (câmera lenta, para acompanhar a olho um relé ativando) a 2000% (para ver logo o resultado de um computador a relés, por exemplo). Duplo-clique volta a 100%. Os passos continuam do mesmo tamanho; só muda quantos rodam por segundo de verdade, então o resultado da lógica é o mesmo em qualquer velocidade. Se a máquina não acompanhar a velocidade pedida, o HUD mostra ao lado a que ela conseguiu.',
      'O botão de play/pause ao lado do slider congela/retoma o relógio da simulação por completo: pausado, nada muda mais (armProgress de cada relé, tensão de cada terminal, tudo fica exatamente como estava) até despausar — diferente de "velocidade 5%", que ainda deixa o tempo passar (só bem devagar). Também é diferente do botão "Ativar animação": pausar não desliga energia nenhuma da grade, só para o tempo — retomar continua exatamente de onde parou, sem nenhum salto.',
    ],
  },
  {
    title: 'Desempenho com centenas/milhares de componentes',
    paragraphs: [
      'O desenho da grade 2D usa "Desenho rápido" (Configurações, ligado de fábrica): cada modelo de componente é desenhado uma vez por estado e zoom e depois só copiado; os fios da mesma cor vão num traçado só; abaixo de 40% de zoom a tela é pintada pixel a pixel. Só é redesenhada quando algo muda.',
      'Perfil de desempenho: o campo "Perfil de desempenho" aplica um conjunto pronto de opções de uma vez — "Melhor desempenho" (desenho sempre simplificado, poucas cores, resolução menor), "Melhor detalhamento", ou "Personalizado", que libera cada opção para escolha individual.',
      'Opção "Ativar otimizações automaticamente com FPS baixo": monitora o FPS medido de verdade e, se ficar abaixo do "Limite de FPS para ativar automaticamente" por "Segundos de FPS baixo/recuperado seguido até ativar/desativar" segundos SEGUIDOS (ambos editáveis na mesma janela), guarda como as seis opções de desempenho estavam antes, liga sozinha o perfil "Melhor desempenho" inteiro e avisa por notificação — pensada para quem não quer mexer nas opções manualmente, só quer que o app se vire sozinho quando a grade ficar grande demais. Enquanto o FPS estiver baixo e a contagem em andamento, uma barrinha vermelha aparece no HUD (canto superior direito) enchendo em direção ao limite configurado; ela só cancela de verdade se o FPS subir até o "Limite de FPS para desativar automaticamente" (não só voltar a cruzar o limite de ativar por um instante) — com um FPS oscilando bem em cima do limite de ativar (ex.: 29/31/29/31), essa folga evita que a contagem fique reiniciando toda hora sem nunca completar. Depois de já ter disparado, o campo "Manter estado otimizado após ter sido ativado automaticamente" decide o que acontece a seguir: em "sim", fica otimizado até desligar à mão; em "não" (padrão), a mesma barrinha (agora verde) reaparece se o FPS se recuperar acima do "Limite de FPS para desativar automaticamente" e ficar assim pelo mesmo tempo configurado; ao completar, desliga sozinha e devolve exatamente as seis opções ao que estavam antes de disparar (preset incluído), avisando por notificação de novo.',
    ],
  },
];

/**
 * Mostra a janela "Sobre a simulação" — mesmo padrão visual de
 * showChangelogDialog (changelog.js): overlay + painel com título, uma lista
 * rolável de seções, e um botão "Fechar".
 */
function showSimulationInfoDialog() {
  return new Promise((resolve) => {
    const overlay = document.createElement('div');
    overlay.className = 'choice-dialog-overlay';

    const panel = document.createElement('div');
    panel.className = 'choice-dialog-panel ce-changelog-panel ce-sim-info-panel';

    const titleEl = document.createElement('div');
    titleEl.className = 'choice-dialog-title';
    titleEl.textContent = 'Sobre a simulação';
    panel.appendChild(titleEl);

    const list = document.createElement('div');
    list.className = 'ce-changelog-list ce-sim-info-list';

    SIMULATION_INFO_SECTIONS.forEach((section) => {
      const titleRow = document.createElement('div');
      titleRow.className = 'ce-changelog-version ce-sim-info-title';
      titleRow.textContent = section.title;
      list.appendChild(titleRow);

      section.paragraphs.forEach((text) => {
        const p = document.createElement('p');
        p.className = 'ce-sim-info-paragraph';
        p.textContent = text;
        list.appendChild(p);
      });
    });

    panel.appendChild(list);

    const buttonsEl = document.createElement('div');
    buttonsEl.className = 'choice-dialog-buttons';

    function finish() {
      overlay.remove();
      document.removeEventListener('keydown', onKeyDown);
      resolve();
    }

    function onKeyDown(e) {
      if (e.key === 'Escape') finish();
    }
    document.addEventListener('keydown', onKeyDown);

    const closeBtn = document.createElement('button');
    closeBtn.type = 'button';
    closeBtn.className = 'choice-dialog-btn primary';
    closeBtn.textContent = 'Fechar';
    closeBtn.addEventListener('click', finish);
    buttonsEl.appendChild(closeBtn);

    panel.appendChild(buttonsEl);
    overlay.appendChild(panel);

    overlay.addEventListener('mousedown', (e) => {
      if (e.target === overlay) finish();
    });

    document.body.appendChild(overlay);
  });
}
