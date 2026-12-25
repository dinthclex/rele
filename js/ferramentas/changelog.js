/**
 * changelog.js
 *
 * Log de alterações (versões) do projeto — só para leitura, mostrado a
 * partir de um botão na janela de Configurações (ver settings.js). Não é
 * persistido em lugar nenhum (nada de localStorage): é só uma lista fixa,
 * mantida à mão aqui mesmo, um item por versão/entrega.
 *
 * Para registrar uma alteração nova: adicione uma entrada no INÍCIO do
 * array CHANGELOG_ENTRIES (mais recente primeiro), no formato:
 *   { version: 'x.y', items: ['o que mudou', 'outra coisa que mudou'] }
 */

const CHANGELOG_ENTRIES = [
  {
    version: '0.195',
    items: [
      'Primeira versão TESTADA rodando o app de verdade (no Chrome), e não só por leitura. Os números abaixo são medidos, num computador sem placa de vídeo.',
      'Corrigido "Simulação: atualização sob demanda": os estados apareciam errados porque o app parava de calcular assim que nenhuma haste estava no meio do caminho — mas, quando uma haste chega ao fim, o contato dela ACABOU de fechar e falta recalcular a rede com ele fechado. Com isso o relé seguinte não armava e a lâmpada ficava apagada; e, ao desligar a simulação, o relé ficava preso ligado. Agora ela só para quando o próximo passo com certeza daria o mesmo estado. Vem ligada por padrão.',
      'Motor elétrico novo (js/nucleo/motor-simulacao.js): em vez de remontar a rede inteira a cada passo, resolve só a região em volta do que mudou. No exemplo de 1536 relés, de 15,4 ms para 0,25 ms por passo. Comparado passo a passo com o motor antigo em cerca de 6 mil circuitos sorteados e nos exemplos: nenhuma diferença.',
      'Motor elétrico novo — o que passou a ficar certo: fontes em série somam; fontes sem ligação com o terra são resolvidas de verdade; LED só acende com corrente (com o cátodo solto ele acendia); um latch feito com portas lógicas tem memória; a lâmpada acende a partir de 90% da tensão de trabalho (antes 0,001 V de queda já a apagava). O HUD avisa quando há curto-circuito.',
      'Desenho rápido da grade 2D (js/nucleo/desenho-2d.js): cada modelo é desenhado uma vez por estado e copiado para as instâncias; fios da mesma cor saem num traçado só; com o zoom afastado a grade é pintada direto em pixels. No exemplo de 1536 relés, com tudo na tela, de 177 ms para 15 ms por quadro. A grade de pontos sozinha, que custava até 22 ms por quadro mesmo vazia, ficou quase de graça. Com a simulação ligada e nada mudando, a tela não é mais redesenhada.',
      'Configurações: saíram as opções que não têm mais efeito (execução da lógica por componente, otimizar projetos simples, reduzir alocações, índice espacial). As do desenho antigo só aparecem se "Desenho rápido da grade 2D" for desligado. Cada opção foi ligada e desligada com um circuito funcionando, conferindo o estado das peças e o que aparece na tela.',
      'Componentes novos: Motor, Motor com came (oscilador), Motor com tambor (8 passos, e um de 6 tempos que serve de relógio), Capacitor, Indutor, Gerador de onda quadrada, Fonte CA, LEDs de painel de 12 V, Display de 7 segmentos, Chave e Visor hexadecimais, Botão de toque e Jumper (20, 40, 80 e 160).',
      'Computador completo a relés (assets/exemplos/computador-a-reles.json; também com 64 e 128 palavras): memória, registradores no estilo do reg3.4, ULA, unidade de controle, relógio a motor e display de 7 segmentos. 60 programas sorteados (1673 instruções) deram o mesmo resultado que um interpretador. O de 128 palavras tem 3787 relés e serviu de teste de carga. Como usar: docs/computador-a-reles.md.',
      'ULAs só com relés de 2, 4, 8, 16, 32 e 64 bits: soma, subtração, E, OU, OU-exclusivo, NÃO e deslocamentos, com chaves e visores hexadecimais e o nome escrito em cada parte.',
      'Mais exemplos: bancos com 8 e com 72 registradores (1584 relés) iguais ao reg3.4 no mesmo barramento, semáforo, motor oscilador, relé oscilador, circuito RC no osciloscópio e ponte retificadora. Todos têm os fios roteados sem um em cima do outro e letreiros dizendo o que é cada coisa. Abrem pelo menu "?" › Exemplos prontos.',
      'Botão "?" (canto superior direito): Log de alterações, Baixar o app (GitHub), Sobre, Exemplos prontos, Como a simulação funciona e Autotestes.',
      'Arrastar e soltar: projeto, exemplo, componente ou sequência de slides pode ser solto direto na janela. Com algo na grade, dá para escolher entre abrir no lugar ou adicionar ao lado.',
      'Roteador de fios (botão na barra lateral e menu do botão direito no fio): refaz o traçado em ângulos retos, desviando das peças e sem sobrepor fios. Onde não há caminho livre, põe um jumper; ou, se escolhido em Configurações, sempre que precisar cruzar outro fio. "Rotear os fios novos" e "Refazer ao mover" são opcionais e vêm desligados.',
      'SHIFT trava o ângulo ao desenhar fios, setas, linhas, formas e barramento, e ao arrastar peças e nós. O passo pode ser escolhido em Configurações.',
      'Menu do botão direito no fio: Rotear esta ligação, Nome e tensão do fio… e Excluir este fio.',
      'Barramento: corrigidos a emenda fora da grade e o arrasto que andava torto; testados ligação de fios nas vias, exclusão, religação, ramos, vias em quantidades diferentes e um barramento ligado em outro. "Debug barramento (F9)", que não fazia mais nada, voltou a mostrar vértices, trechos, ramos e derivações.',
      '3D — desempenho: as peças iguais e as trilhas são assadas em blocos, com níveis de detalhe pela distância. Com 3787 relés, as chamadas de desenho caíram de 440 para cerca de 55, e a cena inteira roda a 24–27 quadros por segundo num computador sem placa de vídeo.',
      '3D — Inspecionar: a mira mostra tensão, corrente e estado do que está apontado, com a simulação rodando; a roda do mouse muda o valor (resistor, fonte, motor…); segurar o clique num relé empurra a haste com o dedo. O gancho (Ctrl + dois cliques) agora é o do catalogacao-itens, com garras, cabo e efeito de campo de visão.',
      'Os textos aparecem impressos na placa (serigrafia), no 3D e na Placa.',
      'Diagrama de blocos mais rápido em projetos grandes. Velocidade da simulação de 5% a 2000%. O osciloscópio desenha a onda com o tempo na tela que se escolher.',
      'Editor de componentes refeito: barra de título para mover a janela; o desenho ocupa o espaço da janela; Tipo, papel dos terminais e parâmetros no topo; peças novas (capacitor, indutor, contato de came); regras de lógica uma por linha; código à mão no meio das peças. 22 componentes de todos os tipos do catálogo foram montados do zero nele e funcionaram em circuito.',
      'Editor de componentes — corrigido: abrir um componente e salvar sem mudar nada já o estragava (tudo andava 5 unidades, o tamanho encolhia e parâmetros sumiam). E um componente de fábrica alterado no editor voltava ao original ao desfazer qualquer coisa ou reabrir o projeto.',
      'Scripts: um erro no código de desenho ou de lógica agora é avisado, dizendo o componente e a mensagem, em vez de falhar calado.',
      'Caixa de informações (dois cliques na peça, agora também com a Mão): todo valor elétrico pode ser só daquela peça — inclusive em Fonte, Lâmpada e LED, onde a janela dizia isso mas mudava todas. Aceita "4k7", "100u" e "2,5"; um campo apagado volta ao valor do modelo; dá para desfazer. Novos: forma de onda e frequência de qualquer fonte, capacitância, indutância, velocidade do motor, tempo na tela do osciloscópio, "começa armado" no relé e "mostrar o nome na grade".',
      '"Editar valores padrão" (janela Componentes) vale para todos os componentes elétricos, alcança também as peças giradas e fica guardado no projeto — antes o valor se perdia ao reabrir. Corrigida a resistência da bobina: o valor digitado entrava em paralelo com os 350 Ω de fábrica em vez de substituí-los. Mudar a tensão num Vcc girado agora muda todos.',
      'Depurador de circuito (DBGC) refeito: usava limites diferentes dos da simulação (dizia que faltava tensão a um relé já armado) e não reconhecia diodos. Agora explica por que um relé, LED ou lâmpada não funciona, avisa LED sem resistor e mostra por quais peças passa um curto-circuito. Clicar no nome leva até a peça.',
      'Janelas: corrigida a ordem de empilhamento (avisos, menus e Configurações ficavam atrás do 3D ou do editor); uma janela não pode mais ser arrastada para fora da tela; formulários compridos rolam por dentro; o painel de desempenho não fica mais embaixo do HUD.',
    ],
  },
  {
    version: '0.194',
    items: [
      'ATENÇÃO — como as anteriores, escrita sem poder rodar o app nem o projeto "Barramento" (conferida só por leitura). Os testes de ligação do barramento estão em Configurações › Apresentação e ajuda › Autotestes.',
      'Exemplo grande: assets/exemplos/registradores-barramento-1536-reles.json — 64 registradores de 8 bits (3 relés por bit = 1536 relés, mais uma lâmpada por bit) no MESMO barramento de dados de 8 vias, em 4 colunas × 16 registradores. Cada registrador tem "Gravar Rn" e "Ler Rn"; as chaves "Dado 0..7" põem um valor no barramento e as lâmpadas "Barramento 0..7" mostram o que está nele. O arquivo só traz os parâmetros: o circuito (cerca de 3 mil componentes e 11 mil fios) é montado ao abrir, já com as otimizações sem perda visual ligadas (simulação e desenho só quando algo muda, desenho em lote, camada estática assada em cache, corte do que está fora da tela, índice espacial).',
      'Exemplo: assets/exemplos/ula-2bits-so-reles.json (a ULA só com relés, no mesmo formato). O botão da ULA saiu da janela de Testes.',
      'Simulação — desempenho: o cálculo das tensões nas resistências (bobinas dos relés, resistores, diodos) agora é feito por partes, um grupo de redes ligadas entre si por vez, em vez de um sistema único com todas as redes do projeto. Com centenas de relés desligados, eram centenas de incógnitas num sistema só (custo que cresce com o cubo); agora quase sempre é uma por vez. O resultado é o mesmo.',
      'Barramento: com a ferramenta Fio, clicar numa via do barramento liga o fio NAQUELA via — o app cria a derivação ali na hora, e a ligação é real (entra nas regras de ligação da via). Também vale para terminar o fio numa via.',
      'Barramento: capa por trecho (como no v9) — no modo Editar, Ctrl+clique num trecho abre/fecha a capa só dele; botões "Abrir capa"/"Fechar capa" para o barramento inteiro. Com a capa sólida, as vias aparecem nos trechos abertos.',
      'Barramento: duplo-clique num barramento (com qualquer ferramenta) abre a ferramenta Barramento no modo Editar, já com ele selecionado — cor, capa, vias, distância, pontas.',
      'Barramento: novos autotestes de ligação — via ponta a ponta sem misturar com as outras, fio no meio da via, ramo ligado via a via, divisor de tensão passando por duas vias do mesmo barramento.',
      'Seleção (2D): Ctrl+clique (ou Shift) soma ao que já estava selecionado, inclusive o que foi selecionado com um clique simples — antes o primeiro Ctrl+clique "perdia" a seleção anterior. Ctrl+retângulo também soma.',
      'Rodapé: voltou a ter só os 4 modos de visualização. Simular/Pausar ficam no cabeçalho de Placa, 3D e Diagrama de blocos; "Trilhas…" só na Placa e no 3D; "📈 FPS" no cabeçalho dos modos e em Configurações › Apresentação e ajuda, junto com os Autotestes.',
      '3D: corrigido o z-fighting em cima da bobina do relé (o topo da bobina e o do carretel ficavam no mesmo plano) e no indicador da capa.',
      '3D — Inspecionar: sem gravidade, nova subopção "Atravessar o chão e tudo" — flutua pelo cenário inteiro sem colidir com nada, nem com o chão. Religando a gravidade embaixo do chão, o personagem sobe de volta ao nível do chão em animação.',
      '3D: o botão "Opções 3D…" fica destacado enquanto a janela de opções estiver aberta. Os níveis 0/1 continuam aparecendo em projetos grandes (até 20 mil rótulos).',
    ],
  },
  {
    version: '0.193',
    items: [
      'ATENÇÃO — como as anteriores, escrita sem poder rodar o app (conferida só por leitura). A ULA tem um teste automático da tabela-verdade inteira: rode-o em Testes → "ULA só com relés…" → "Testar tabela-verdade".',
      'ULA só com relés (Testes → "ULA só com relés…"): 1 a 4 bits, 15 relés por bit, com E, OU, OU-exclusivo e SOMA com vai-um, escolhidas pelas chaves S1 S0. Barramentos de nós embaixo dos relés (Vcc, GND e um por sinal) e as ligações entre contatos em faixas acima. Dá para montar na grade, adicionar ao projeto aberto, baixar o .json (para guardar em assets/exemplos) e testar a tabela-verdade completa com o motor de simulação de verdade, fora da grade.',
      '3D: dá para ver embaixo da placa — o chão virou um plano de uma face só (visto de baixo, some) e pode ser desligado; os pinos atravessam a placa e a solda aparece por baixo.',
      '3D: "Energizadas" (trilhas acesas e moldura no relé energizado) e "0/1" (níveis lógicos flutuando) agora são botões separados. O nível das trilhas que só passam por nós (barramentos de nós) é propagado pela cadeia inteira, não só por quatro saltos.',
      '3D — renderização: resolução nos moldes das Configurações 3D do catalogacao-itens (Alta, Média, Baixa ou Personalizada com largura × altura e ajuste Caber/Esticar/Original) e planos de corte near e far editáveis (near 0 = automático).',
      '3D — Inspecionar: mira (ponto no meio da tela); clique aciona o que está na mira (as chaves ligam/desligam, inclusive com a simulação parada); sem gravidade, as setas ↑/↓ controlam a altura. "Ao entrar" passou a ser "Assumir a vista atual" por padrão, e o Esc deixa a câmera exatamente no mesmo ponto de vista em que o personagem estava.',
      '3D: clicar numa chave fora do Inspecionar também a aciona, com a simulação ligada ou não; o clique ficou mais tolerante a um tremor do mouse.',
      'Trilhas: espessura e cantos do botão "Trilhas…" valem só para a Placa e o 3D; o 2D e o Diagrama de blocos voltaram ao fio de sempre. O painel também liga/desliga "Destacar energizadas" e "Níveis 0/1" do 3D.',
      'Configurações: campo de pesquisa no topo — filtra as opções pelo nome e pela explicação de cada uma (sem diferenciar maiúsculas nem acentos), abrindo as seções recolhidas que tiverem algo encontrado.',
      'FPS: em vez de otimizar sozinho, aparece o cartão do FPS trazido do "Ver em 3D" do catalogacao-itens — gráfico ao vivo (com as linhas do limite e da recuperação), o que pode ser aliviado, "⚡ Aplicar otimização" (um ajuste por vez até o FPS estabilizar, com "Parar aqui" e "↩ Desfazer"), "Agora não" (não pergunta por 10 min), "Sugerir otimização quando o FPS ficar baixo" e atualização do gráfico a cada 0,25/0,5/1/2 s. Usa os limites de FPS já existentes nas Configurações. Abre também pelo botão "📈 FPS" do rodapé e do 3D. As otimizações aplicadas sozinhas (projeto grande, FPS baixo) foram desligadas.',
      'Copiar/recortar/colar entre abas: o recorte agora vai para o armazenamento do próprio app (não para a área de transferência do navegador, que pedia permissão em file://). Outra aba do app recebe na hora e o "Colar" do botão direito já aparece habilitado.',
      'Novo copiar-para-claude.bat na pasta do projeto: copia o projeto inteiro para a pasta de trabalho do Claude (que fica neste computador).',
    ],
  },
  {
    version: '0.192',
    items: [
      'ATENÇÃO — como a 0.191, esta versão foi escrita sem poder rodar o app: tudo foi conferido só por leitura. Use o botão "Testes" do rodapé para conferir os cálculos do motor na sua máquina.',
      '3D — z-fighting: nenhuma face de cor diferente fica mais no mesmo plano de outra. Trilhas, ilhas de solda e realces têm cada um a sua altura e nascem um pouco abaixo da face da placa; cada fio fica numa altura ligeiramente própria (fios que se cruzam não disputam o mesmo plano); e o plano "near" da câmera passou a acompanhar a distância, o que segura a precisão de profundidade de longe.',
      '3D — placa: tamanho automático (circuito + margem) ou manual (largura e profundidade), e altura configurável. A placa agora fica sobre um chão: no Inspecionar o personagem sobe nela (andando, se a altura for até 8; pulando, acima disso).',
      '3D — energização (botão "Energia", ligado por padrão): trilhas energizadas acendem, e um "1" ou "0" flutua sobre cada trilha, sempre virado para a câmera. O relé com a bobina energizada (contato NA fechado) ganha uma moldura acesa e o "1"; em repouso fica sem destaque, com "0".',
      '3D — modelos: o relé no modo Real passou a ter capa translúcida, com o mecanismo completo (bobina, núcleo, culatra, mola, armadura, lâmina e pastilhas) trabalhando dentro, mais um indicador de bobina energizada. Chave com porca e manopla, lâmpada com gola, voltímetro/amperímetro/osciloscópio com modelo próprio. Os cantos das trilhas seguem o ajuste de "Trilhas…" (arredondado, chanfrado ou reto).',
      '3D — giro sem limite nos dois eixos: a órbita passa pelo polo e continua, em vez de travar.',
      '3D — Inspecionar: Espaço duas vezes liga/desliga a gravidade (sem gravidade, Espaço sobe e C desce); Ctrl+duplo clique dispara o gancho, que leva o personagem até o ponto apontado, com cabo e aceleração suave (fora do Inspecionar, leva o centro da órbita até lá); botão do meio do mouse segurado deixa tudo a 1/10 da velocidade — personagem, câmera e o relógio da simulação.',
      '3D — Inspecionar tem dois modos de entrada (Opções 3D…): "Vistas separadas" (padrão) — o personagem e a órbita guardam cada um a sua perspectiva; "Assumir a vista atual" — o personagem nasce exatamente de onde a câmera está e cai dali, se estiver no ar e a gravidade ligada.',
      'Rodapé: novos botões "Simular" e "Pausar/Continuar", que valem para todas as visualizações. Pausada, a simulação fica congelada e os estados (ligado/desligado, relés, trilhas energizadas) podem ser observados no 2D, na Placa e no 3D.',
      'Trilhas: novo botão "Trilhas…" no rodapé com espessura e formato dos cantos (arredondado, chanfrado, reto), valendo para o 2D, a Placa e o 3D, além dos atalhos de destaque de trilha energizada e sentido da corrente.',
      'Catálogo (botão "Componentes"): entraram Voltímetro, Amperímetro, Osciloscópio, Fusível, Potenciômetro, Resistor 220 Ω, Resistor 1 kΩ e Chave (começa ligada). O voltímetro não altera o circuito (sem ligação entre os terminais); o amperímetro entra em série com 1 mΩ e mostra a corrente calculada pelo próprio solucionador; o osciloscópio guarda as últimas 240 amostras e ajusta a escala vertical sozinho.',
      'Simulação — correção: a corrente informada de um resistor de 0 ohm era dividida por 100 em vez de usar a mesma condutância do sistema que tinha acabado de ser resolvido; o valor mostrado saía errado por um fator enorme. As tensões não eram afetadas.',
      'Novo botão "Testes" no rodapé: monta circuitos conhecidos fora da grade (lei de Ohm, divisor de tensão, Kirchhoff das correntes e das tensões, Thévenin, circuito aberto, ponte de Wheatstone, amperímetro em série), resolve com o motor de verdade e mostra obtido × esperado.',
      'Editor de componentes: trocar o campo "Tipo" agora oferece carregar o componente de fábrica daquele tipo no editor (desenho, terminais, script e lógica), mantendo o componente que está sendo editado; continua possível só mudar o tipo.',
      'Editor de componentes: os flash cards ganharam destaque de hover por área — ícone e nome acendem em azul ("duplo-clique: propriedades"), o valor acende em âmbar ("duplo-clique: editar código"), o card de Lógica em lilás.',
      'Documentação: docs/comparativo-simuladores.md compara o Relé com simuladores do mercado e lista, em ordem de retorno, o que ainda falta (capacitor/indutor, fontes variáveis, transistores, sondas soltas, largura de trilha por rede, entre outros).',
    ],
  },
  {
    version: '0.191',
    items: [
      'ATENÇÃO — esta versão foi escrita sem poder rodar o app (o ambiente de teste não estava disponível): tudo abaixo foi conferido só por leitura. Os módulos novos têm rota de fuga: se o 3D em WebGL falhar, o app abre o 3D/Placa antigos; sem o arquivo do barramento, o botão apenas some da barra.',
      'Pastas: os arquivos do projeto foram organizados em css/, js/nucleo/, js/componentes/, js/barramento/, js/visualizacao/, js/ferramentas/, lib/ e assets/. Rode organizar-pastas.bat uma vez (dois cliques): ele move os arquivos, gera lib/three.iife.js e troca o index.html. A ordem de carregamento dos scripts não mudou.',
      'Barramento: a implementação antiga saiu (bus-component.js e bus-editor.js, cerca de 6.500 linhas). No lugar entrou js/barramento/barramento.js, portado do projeto "Barramento" v9 para JS puro. Um barramento agora é um componente comum: a simulação o entende pelas mesmas regras de ligação do Relé, o fio liga nele com a ferramenta Fio, e salvar/abrir, Ctrl+Z, selecionar, mover, girar e apagar funcionam sem código especial.',
      'Barramento — o que veio do v9: traçado por pontos com encaixe na grade (Shift trava em 0°/45°/90°), vias internas paralelas com canto em esquadria, capa translúcida/sólida/contorno/oculta, pontas arredondada/plana/seta/seta preenchida, cor, espessura automática, nomes das vias, ramos ligados via a via (começar ou terminar o traçado sobre um barramento), união de dois barramentos, derivação no meio de uma via (Alt+clique), movimento articulado dos vértices e destaque da via sob o cursor.',
      'Barramento — o que NÃO foi portado do v9: ferramentas Girar/Dividir/Unir, janela de exportação, janela de interligação entre barramentos com número de vias diferente, capa aberta por trecho, apagar trecho de uma via e seleção por retângulo. Sessões antigas com barramento do formato anterior abrem sem ele (os fios comuns continuam).',
      'Barramento: sobraram em tools.js, main.js, engine.js, session.js e hud.js as referências ao barramento antigo (todas protegidas por "typeof", ficam inertes). Não foram apagadas uma a uma porque são centenas de pontos num arquivo de 12 mil linhas e não havia como rodar o app para conferir.',
      '3D: novo modo em WebGL (three.js, carregado só ao abrir o 3D ou a Placa). Três exibições: Real (peça como é de verdade), Circuito (peça aberta — no Relé dá para ver a armadura e o contato comum encostando no NF/NA; na Chave, a lâmina fechando) e Caixa (caixa simples). Modelos próprios para Relé, Chave, LED, Lâmpada, Resistor, Diodo, portas lógicas (CI DIP), Vcc, GND, Fonte, Terminal e Barramento; os demais aparecem como caixa. Anotações (Texto, Seta, Linha, Retângulo, Elipse) não entram no 3D.',
      '3D: fusão automática de chamadas de desenho — peças com a mesma forma e o mesmo material viram uma única malha instanciada, sem precisar fundir à mão. Menu "Desempenho…" com resolução, limite de FPS, distância de renderização, neblina, blocos (chunks) com corte por frustum, desenho só quando algo muda e contadores ao vivo (chamadas de desenho, triângulos, peças).',
      '3D: a simulação continua valendo — relés, chaves, LEDs e lâmpadas acompanham o estado ao vivo, e clicar numa chave a aciona. Enquanto o 3D/Placa cobre a tela, a grade 2D deixa de ser desenhada (a simulação segue rodando).',
      '3D — Inspecionar: 1ª pessoa refeita com colisão por grade espacial, subpassos (não atravessa parede correndo), deslize em parede, degrau, pulo, queda e saída garantida de quinas.',
      '3D: corrigido o arrasto invertido (horizontal e vertical), também no 3D antigo. Há opções para inverter cada eixo no menu.',
      'Placa: agora é a mesma cena do 3D vista de cima, sem perspectiva — mostra como os componentes ficam na placa. Zoom centrado no cursor.',
      'Placa/3D/Blocos: o cabeçalho de cada modo passou a ficar abaixo da faixa HUD/DBG/MAPA/DBGC, em vez de escondido atrás dela.',
      'Editor de componentes: "+ Código à mão" continua permitindo vários blocos (cada um ocupa uma posição na ordem de desenho), mas não empilha mais blocos vazios — havendo um vazio, o botão leva até ele. "+ Lógica" continua sendo um card só (o componente tem uma lista única de regras), e agora leva até o card quando ele já existe, em vez de não fazer nada.',
      'Editor de componentes: novo campo "Tipo" na aba Script (Relé, Chave, Lâmpada, LED, Vcc, GND, portas, anotações…), com tensão de trabalho e "começa ligada". Antes isso só podia ser mudado pela aba JSON, que saiu da tela — ou seja, vários componentes de fábrica não podiam ser recriados só com as ferramentas do editor.',
      'Editor de componentes: títulos (dicas ao passar o mouse) nos botões que ainda não tinham.',
      'Desempenho: ao passar de 600 componentes na grade, o app liga sozinho, uma vez, as otimizações que não mudam o visual nem o resultado (simulação sob demanda, lógica agrupada por tipo, desenho em lote, índice espacial) e avisa. Nenhuma medição foi feita nesta versão: o alvo de 1500 relés ainda precisa ser conferido no Benchmark.',
    ],
  },
  {
    version: '0.190',
    items: [
      'Barramento: corrigido "quando há dois barramentos separados e tenta-se uni-los pelos seus vértices de quebra, os fios internos não acompanham, apenas alguns" — usuário confirmou o gesto exato depois de enviar uma sessão real quebrada: "aconteceu que eu tentei mover os vértices (clicando e arrastando os círculos), a capa foi, mas os fios ficaram pelo caminho". Causa raiz: cada via já nasce sabendo, por um identificador estável (o "vid" do vértice — ver versão 0.188), a quais quebras do traçado ela pertence (_busFromVid/_busToVid/_busVertexOwners, bus-component.js) — mas esses três campos nunca eram gravados ao salvar a sessão (buildSessionData, session.js). Isso não dava problema NA HORA (os objetos em memória continuavam com a identidade certa), só depois de salvar e reabrir o projeto pelo menos uma vez: toda via — não só as que passaram por uma emenda depois — perdia essa identidade de vez, caindo de volta no reconhecimento por PROXIMIDADE geométrica de sempre (um raio medido a partir do vértice) como única opção. Esse raio é generoso o bastante para o uso comum, mas um barramento com histórico de várias uniões/arrastos acumulados (exatamente o arquivo que o usuário enviou) acaba com nós reais afastados o suficiente do centro nominal do vértice para escapar do raio em algumas vias e não em outras — daí "só algumas vias acompanham", nunca todas nem nenhuma. Reproduzido com um harness dedicado que reconstrói o MESMO barramento do arquivo real enviado (mesmas 40 vias, mesmos 16 nós, mesma topologia — dois troncos de 8 vias já dobrados por uma emenda anterior, unidos por um conector soldado bem numa quebra do meio de cada lado) e repete o mesmo arrasto: 7 das 8 vias do conector acompanhavam, 1 ficava para trás. Corrigido gravando os três campos em buildSessionData (session.js) e restaurando-os em restoreSceneSnapshot (main.js), do mesmo jeito que "vid"/"weldParentVertexId" já fazem — depois do fix, o mesmo harness mostra as 24 vias certas (16 do tronco + 8 do conector) acompanhando o arrasto sem exceção, e as 16 vias do outro lado (sem relação com o vértice arrastado) continuam paradas, como deveria ser. "Adicionar ao projeto existente" (que já zerava vid/weldParentVertexId para evitar colisão entre dois arquivos diferentes) passa a zerar os três campos novos pelo mesmo motivo.',
    ],
  },
  {
    version: '0.189',
    items: [
      'Barramento: modularizado de verdade — pedido do usuário: "deixe modular. Tudo que se trata do barramento, deixe modular. Se tirar todas as funções, referências e arquivos do barramento, então não irá quebrar o projeto." Auditoria completa de todo lugar, fora de bus-component.js/bus-editor.js, que referenciava algo desses dois arquivos: a maioria já estava protegida (checagens "typeof X === \'function\'"/"typeof X !== \'undefined\'"), mas alguns pontos não — o mais crítico era a barra de ferramentas (main.js), que criava "new BusTool()" incondicionalmente ao montar a lista de ferramentas: sem bus-component.js carregado, a página inteira falhava ao abrir ("BusTool is not defined"), muito antes de qualquer coisa aparecer na tela. Também corrigidos dois pontos de duplo-clique (tools.js) que chamavam "_openBusOnDoubleClick" (de bus-editor.js, um arquivo diferente de bus-component.js) sem checagem própria, e três chamadas dentro do início de arrasto de um barramento que dependiam apenas da cadeia de chamadas para nunca serem alcançadas sem bus-component.js, em vez de uma guarda explícita — mais frágil a qualquer refator futuro. Testado com um harness dedicado que carrega tools.js SOZINHO (bus-component.js nunca é lido) e aciona esses pontos exatos, incluindo o cenário mais extremo (um "barramento" chegando artificialmente até o início do arrasto) — nada lança mais erro.',
    ],
  },
  {
    version: '0.188',
    items: [
      'Barramento: primeira etapa de uma migração maior para "vértices globais por id" (usuário enviou um arquivo de referência com essa estrutura e pediu para adotar algo semelhante). Até aqui, a identidade de um vértice de solda (branch._weldParentPoint — "este ramo está soldado NESTE ponto exato do pedaço-pai") só existia em memória, como referência direta de objeto — nunca sobrevivia a um salvar/reabrir a sessão nem a um Ctrl+Z (o histórico reconstrói TODOS os objetos da grade do zero a cada desfazer/refazer, sem preservar identidade nenhuma). Sem essa referência, o sistema tinha que "adivinhar" de novo, por PROXIMIDADE geométrica, qual vértice era qual solda — frágil sempre que dois vértices ficam perto um do outro (comum depois de unir dois barramentos pelos seus vértices centrais, como testado na versão 0.186). Agora cada vértice do traçado (tronco ou ramo) ganha um identificador numérico ESTÁVEL que É salvo/restaurado de verdade (junto com um registro global que permite achar o vértice de volta, pelo id, em qualquer lugar da grade), e cada ramo passa a gravar o ID do seu ponto de solda, não só a referência. Depois de qualquer salvar/reabrir ou desfazer/refazer, a solda volta a ser resolvida direto pelo id — sem depender de proximidade — e só cai no reconhecimento por posição de sempre para barramentos salvos antes desta versão (que nunca tiveram esse id gravado). A imensa maioria do código de desenho/arrasto do barramento não mudou nada: continua operando sobre os mesmos pontos {x,y} de sempre, só que agora com uma identidade que sobrevive de verdade.',
    ],
  },
  {
    version: '0.187',
    items: [
      'Barramento, "Mover: Como fio": depois de unir dois barramentos pelos vértices centrais (versão anterior), o usuário relatou: "testei mexer todos os vértices... e, em um deles, mexe um outro vértice do outro T (os vértices devem ser independentes)". A causa: as duas funções que decidem "quais pedaços acompanham este vértice/tronco arrastado" (a lista de pedaços "presos" a uma quebra, e a busca recursiva de pedaços "soldados" ao tronco) sempre trabalharam por PROXIMIDADE — um pedaço entrava na lista se a ponta inicial dele caísse a poucos pixels de um ponto já em movimento. Isso bastava enquanto um barramento só podia se soldar em SI MESMO: dentro de um "T" ou uma "cruz" desenhados à mão, dois vértices sem nenhuma relação real raramente ficam tão perto um do outro por acaso. Depois de unir dois barramentos ANTES independentes num único objeto (ver versão anterior), isso deixou de valer — a ponta final do ramo de ligação é, de propósito, o MESMO objeto que o vértice de solda do outro lado, e a busca por proximidade recrutava, por engano, pedaços PRÓPRIOS daquele outro barramento (sem nenhuma relação de solda com o que estava sendo arrastado) só porque nasciam perto dali. Um "T" inteiro do lado errado passava a se distorcer ao arrastar o tronco do outro. Agora as duas buscas usam IDENTIDADE — a mesma referência fixa de solda (branch._weldParentPoint, resolvida por _busFindWeldParent) já usada em toda a topologia desde as correções de vértice único desta versão — nunca mais proximidade: um pedaço só acompanha o arrasto se realmente estiver soldado (por objeto, não por posição) num ponto que está se movendo. O único ponto que ainda se move nos dois lados é o vértice de solda de verdade (compartilhado por definição) — qualquer outra ponta, mesmo perto no espaço, permanece parada.',
      'Barramento: "no ctrl+z os círculos e retângulo (alguns) ficam maiores (o dobro do tamanho)" — regressão de um bug antigo já corrigido para o TRONCO (a espessura da capa, ver várias correções de versões anteriores), mas que sobrevivia intacto para a espessura de um RAMO específico. A contagem de vias de um ramo (busBranchLanes, que define coverThickness/coverSpan — e com eles o raio dos círculos de junta e a largura dos retângulos daquele pedaço) deduplicava vias divididas por uma emenda usando "_busLaneId" — um identificador criado na hora, nunca salvo nem restaurado pelo sistema de desfazer/refazer (que reconstrói TODOS os objetos da grade do zero a cada Ctrl+Z/Ctrl+Y, sem preservar identidade nenhuma de objeto). Depois de qualquer desfazer, as duas metades de uma via que tinha sido dividida (por um terceiro pedaço soldando em cima dela) perdiam esse id — e a deduplicação, sem mais nada para comparar, caía de volta na própria referência do objeto (sempre diferente entre as duas metades), contando UMA via lógica como DUAS. Resultado: a espessura calculada para aquele ramo dobrava — exatamente os círculos e retângulos maiores relatados, "alguns" porque só afetava ramos com pelo menos uma via já dividida por uma solda posterior, nunca o tronco (que usa uma lista de vias separada, já com uma proteção equivalente desde uma correção anterior). Agora a mesma proteção passa a valer para os ramos: a deduplicação prefere "_busLaneIndex" — um número que É salvo/restaurado de verdade — e só cai no id transiente como reserva, para vias muito antigas que nunca chegaram a ganhar esse número.',
    ],
  },
  {
    version: '0.186',
    items: [
      'Barramento: agora é possível UNIR DOIS BARRAMENTOS INDEPENDENTES num único barramento, ligando um vértice de um ao vértice do outro — pedido do usuário: "monte dois \'T\' e una seus vértices centrais. Tudo deve virar um único barramento". Antes, desenhar um ramo de ligação entre dois barramentos já existentes deixava só uma UNIÃO VISUAL: a capa amarela parecia encostar (o vértice geométrico chegava a ser, de fato, o mesmo objeto — resultado das correções de solda desta mesma versão), mas os dois continuavam sendo DOIS objetos separados na grade — dois "Barramento" distintos para selecionar, mover e apagar — e, mais grave, duas REDES ELÉTRICAS completamente desligadas uma da outra: abrir a capa revelava um Terminal solto bem no ponto em que a capa parecia se unir, sem ligação nenhuma com os fios do outro lado. Agora, ao confirmar (Enter) um ramo cuja âncora OU ponta final toca um vértice de um barramento diferente do que está sendo editado, aquele outro barramento é ABSORVIDO no mesmo objeto antes de o ramo nascer: o tronco dele vira só mais um "pedaço" do barramento resultante (a busca de solda já trata tronco e ramos por igual, então nada mais no código precisa saber que aquele trecho já foi, um dia, um barramento à parte), e todos os fios elétricos dele passam a fazer parte da mesma lista do barramento único. Com os dois lados já no mesmo objeto, a ponta final do ramo de ligação passa, pela primeira vez, a emendar de verdade (um nó de emenda de verdade, a mesma técnica já usada há várias versões para o INÍCIO de um ramo) nas vias do pedaço que ela toca, em vez de nascer com um Terminal solto ali — as N vias do barramento ficam eletricamente contínuas de ponta a ponta, atravessando os dois "T" originais. Selecionar, arrastar (a capa inteira, ou só um vértice) e apagar passam a tratar o conjunto como o barramento ÚNICO que ele deveria sempre ter sido — arrastar qualquer um dos dois lados originais agora move o conjunto inteiro, fios elétricos incluídos, não só a capa. Cancelar (Esc) antes de confirmar continua sem fundir nada, exatamente como qualquer outro desenho de barramento cancelado.',
    ],
  },
  {
    version: '0.185',
    items: [
      'Barramento: a capa deixou de "respirar" (mudar de forma um pouco, em tempo real) quando um segmento é girado em torno de um vértice compartilhado com outro. Cada trecho reto agora é desenhado como um retângulo INDEPENDENTE — largura e comprimento vêm só das suas próprias duas pontas, nunca da direção do trecho vizinho — e cada vértice intermediário vira um círculo de raio fixo, desenhado à parte, que preenche o canto arredondado sem juntar os dois retângulos numa forma só. Antes, a capa inteira era um traço contínuo com a bissetriz dos dois segmentos vizinhos calculada em cada vértice (para os fios internos correrem numa curva contínua) — girar UM segmento recalculava essa bissetriz, e o vizinho (mesmo com suas próprias pontas intactas) mudava de forma junto. Isso valia para os RETÂNGULOS, mas o CENTRO de cada círculo da junta continuava vindo da mesma bissetriz — então, embora um círculo pareça idêntico em qualquer ângulo, seu centro ainda deslizava ao girar o segmento seguinte (visível dando mais de uma volta completa). Numa primeira correção o centro passou a usar só a normal do segmento QUE CHEGA nele — ficou parado, mas com espaçamento par de vias (linha de centro do feixe deslocada do vértice cru) esse centro deixava de coincidir com a ponta do retângulo do segmento SEGUINTE, e a capa parecia "descolar" do círculo. Agora o centro de cada junta é o próprio vértice CRU da grade — sem deslocamento nenhum —, que fica sempre dentro da faixa dos dois retângulos (o desvio do centro do feixe é sempre menor que a meia-espessura da capa), então o círculo cobre as duas pontas sem folga visível e continua tão parado quanto antes, já que é a coordenada do vértice, e não depende de segmento nenhum. O halo de seleção e o contorno tracejado foram redesenhados do mesmo jeito, para não destoarem da capa.',
      'Barramento: os retângulos independentes de cada segmento (ver item acima) tinham as pontas nas juntas ligeiramente deslocadas do círculo — cada um usava a normal PRÓPRIA, então só coincidiam por acaso, quando os dois segmentos vizinhos apontavam para o mesmo lado. Nas juntas INTERIORES (nunca nas duas pontas de verdade do traçado, essas continuam do jeito que sempre foram), cada segmento passou a nascer no vértice cru — o mesmo ponto do centro do círculo —, então contorno reto e contorno redondo se encostam sem folga. Só que aí inserir uma quebra NOVA bem no meio de um trecho reto (o caso comum: soldar um ramo formando um "T") fazia aquele ponto pular na hora — antes de existir a quebra, o trecho inteiro (uma reta de ponta a ponta) usava a normal própria, deslocada; a quebra nasce já "crua" (regra acima), então o barramento pulava exatamente "o deslocamento" de distância assim que o ramo era criado. Agora esse "vértice cru" só vale quando os dois segmentos de um lado e do outro da junta têm direções DE VERDADE diferentes (uma curva); numa junta colinear (os dois segmentos seguem reto, caso de uma quebra que não desvia nada, como o ponto de solda de um "T") usa-se a normal que os dois já compartilham — exatamente a mesma que o trecho tinha antes de a quebra existir —, então nada pula ao inserir uma.',
      'Barramento: ao arrastar a extremidade (ou uma quebra) de um pedaço, quais fios/terminais internos acompanham deixou de ser decidido por um teste de distância ("isso está perto o bastante do vértice?") e passou a vir de uma LISTA DE PERTENCIMENTO — cada via, ao nascer (desenhando o barramento, aumentando a quantidade de vias ou continuando uma ponta), já grava a quais vértices do traçado as suas quebras e as suas duas pontas pertencem, por um identificador único e estável, não por posição. O arrasto agora compara esse identificador, não distância: nenhuma via "fica de fora" por causa de espaçamento entre vias maior, contagem par, arredondamento ou qualquer outra conta geométrica de borda — o pertencimento é o mesmo não importa o quão esticado, torto ou espaçado o barramento esteja. Antes disso, um fio interno podia ficar para trás ao arrastar a extremidade de um pedaço com espaçamento maior entre vias (a via mais externa caía fora do raio testado, mesmo depois de medir a partir do eixo em vez do vértice cru — correção anterior, desta mesma versão). Barramentos salvos antes desta mudança (sem a lista) continuam funcionando: caem de volta no teste de distância de sempre.',
      'Barramento: o contorno de destaque que aparece ao passar o mouse por cima (fora de qualquer ferramenta) ainda desenhava UM traço contínuo com a bissetriz antiga, então desalinhava da capa/círculo de verdade bem nas juntas — exatamente onde a capa mudou nas correções acima. Agora ele é desenhado do mesmo jeito que a capa de verdade (segmento a segmento, com a mesma regra de junta), tanto para o tronco quanto para cada ramo.',
      'Barramento: ligar um ramo formando um "T" (nascendo no MEIO de um trecho reto, não numa ponta) deixava a capa do ramo "solta", sem se unir à capa do trecho tocado — a ponta do ramo usava a normal PRÓPRIA dele (perpendicular ao ramo), enquanto o pedaço-pai, bem naquele ponto, usa a normal DELE (perpendicular ao pai) — direções diferentes, capas nascendo em pontos diferentes. Agora a ponta de um ramo soldado usa o MESMO deslocamento que o pedaço-pai usa naquele vértice (a referência direta e estável do ponto de solda, já usada para o arrasto), e ganha um círculo do seu próprio raio bem ali — a mesma técnica de junta redonda que já une dois segmentos de UM pedaço passa a unir dois pedaços DIFERENTES. O indicador de hover na extremidade de um ramo (o círculo que aparece encostando o cursor perto da ponta) foi corrigido do mesmo jeito.',
      'Barramento: encadear ramos (um ramo saindo de outro ramo, e assim por diante) fazia alguns pedaços do meio da cadeia ficarem com a capa mais grossa do que deveriam. Uma via criada emendando em cima de um fio já existente (o caso comum de todo ramo, que nasce ligado eletricamente ao pedaço tocado) não recebia o identificador que marca "isto é a via N, não importa em quantos pedaços ela seja dividida por emendas futuras" — só uma via totalmente independente (sem emenda nenhuma) ganhava esse identificador. Quando um TERCEIRO ramo soldava em cima dessa via (dividindo-a em duas metades, uma de cada lado da nova solda — o jeito normal de uma emenda elétrica), as duas metades ficavam sem identificador nenhum, e a contagem de vias daquele pedaço enxergava as duas como vias DIFERENTES em vez de uma só dividida ao meio — dobrando a espessura calculada. Agora toda via nasce com o identificador, então dividi-la mais tarde nunca mais infla a contagem.',
      'Barramento: um ramo soldado diretamente no tronco (formando um "T") parava de unir a capa depois que o TRONCO era esticado por uma das pontas (continuar o traçado dele, um gesto comum depois de já ter soldado ramos nele). A referência do ponto de solda guardava não só o ponto em si, mas também o ARRAY do traçado do pai no momento da solda — e esticar o tronco pela ponta cria um traçado NOVO (uma cópia com o ponto adicional), então aquela referência de array ficava desatualizada para sempre, mesmo com o ponto de solda continuando, intacto, dentro do traçado novo. A comparação passou a buscar o PONTO em si na topologia atual (tronco e todos os ramos), não mais o array antigo — a solda volta a se resolver sozinha nesse caso, e continua valendo esticando o tronco (ou o pedaço-pai) quantas vezes for.',
      'Barramento, mover "como fio": um clique-arrasta-solta bem rápido sobre o círculo de um vértice podia deixar os fios internos (e o próprio vértice) completamente parados, como se o gesto não tivesse acontecido, mesmo o ramo tendo sido claramente arrastado na tela. A ferramenta "Selecionar" reconhece o clique no vértice mas só entrega a ferramenta "Mover" quando o arrasto passa de 5px — e era só essa TROCA de ferramenta que acontecia nesse instante; o movimento daquele mesmo evento (que já podia ter percorrido bastante distância na tela) ficava para o PRÓXIMO evento de mouse, que só existe se o gesto for lento o bastante para gerar mais de um. Num gesto rápido — o clique inteiro resolvido num único evento — esse próximo nunca vinha, e soltar o botão só encerrava o arrasto sem aplicar posição nenhuma. Agora, ao trocar de ferramenta, o mesmo evento que cruzou os 5px é imediatamente repassado a ela — o primeiro (e às vezes único) movimento do gesto deixa de ser descartado. Valia também, do mesmo jeito, para arrastar um nó, um componente ou uma aresta de fio pego pela "Selecionar".',
      'Barramento, mover "como fio": arrastar o círculo de uma emenda (onde um ramo solda no pedaço-pai) uma SEGUNDA vez, depois de já ter arrastado o mesmo círculo uma vez, parava de levar os terminais/fios do pedaço-pai por baixo — só a capa amarela continuava acompanhando. Cada quadro do arrasto trocava o PONTO do vértice por um objeto novo (em vez de só atualizar as coordenadas x/y do mesmo objeto) — inofensivo para a capa, que é redesenhada pela POSIÇÃO a cada quadro, mas cada fio "pertence" a um vértice por um identificador preso ao OBJETO (ver task #485/#37), não à posição. No próximo arrasto daquele mesmo círculo, o identificador era reatribuído a esse objeto novo — diferente do que os fios já carregavam desde que nasceram —, e a lista de pertencimento não achava fio nenhum. Agora o arrasto muda x/y do MESMO objeto, sempre — o identificador (e a referência de qualquer ramo soldado bem naquele ponto) sobrevive a quantos arrastos seguidos forem.',
      'Barramento: o contorno de destaque do mouse (fora de qualquer ferramenta) continuava desalinhado especificamente na junta de solda de um ramo — o resto do contorno já acompanhava a capa de verdade segmento a segmento (correção anterior, desta mesma versão), mas o PRIMEIRO segmento de um ramo soldado nunca recebia o mesmo ajuste que render() aplica ali (o deslocamento do pedaço-pai naquele vértice, não a normal própria do ramo) — sobrava exatamente a mesma folga que a união em "T" já tinha corrigido para a capa, só que ainda visível no contorno de hover.',
      'Barramento: a prévia (o traçado laranja "fantasma", ainda sem confirmar) continuava dando um pequeno "salto" ao apertar Enter — tanto para um barramento novo quanto para um ramo — sempre que o traçado tinha mais de um segmento (uma curva) ou, no caso do ramo, uma solda. A prévia usava técnicas antigas (um vetor único tirado de UM segmento de referência, ou a bissetriz contínua que a capa de verdade abandonou faz tempo) para adivinhar onde a capa final ia nascer — plausíveis para um traçado reto, mas diferentes do que a capa de verdade desenha assim que existe uma curva ou uma solda de ramo, e a diferença só aparecia no instante de confirmar. Agora a prévia usa a MESMA conta que a capa de verdade (inclusive a mesma resolução de solda, pela referência estável do ponto soldado) — e, importante, os pontos JÁ CLICADOS nunca são recalculados a partir da posição do cursor (só o trecho tracejado, ainda não confirmado, é que segue o mouse) — sem isso, só mover o mouse sem clicar em lugar nenhum já podia mudar a forma do trecho já desenhado, e o resultado do Enter nunca era exatamente o que a última prévia mostrou.',
      'Barramento: o destaque branco de SELECIONADO (halo cheio por baixo da capa + contorno tracejado por cima) voltou a desalinhar na junta de solda de um ramo — mesmo problema do hover e da capa em tarefas anteriores desta versão, só que num TERCEIRO lugar do código que ainda não tinha recebido a correção: a "lista de segmentos" usada pelo halo/contorno de seleção (_selectedSegmentGroups) nunca sobrescrevia a ponta inicial de um ramo soldado com o deslocamento do pedaço-pai — o halo nascia na normal PRÓPRIA do ramo, um ponto ligeiramente diferente da capa real bem ali, dando a impressão de "dois vértices" ao selecionar. Agora ambos (halo e contorno) recebem o mesmo ajuste de solda que a capa e o hover já tinham.',
      'Barramento: desenhar um ramo novo clicando no MEIO de um trecho reto (para soldar em "T") e cancelar com Esc — sem nunca confirmar com Enter — deixava para trás uma quebra "órfã" na capa amarela: um vértice de verdade no traçado do pedaço tocado, sem fio elétrico nenhum por baixo dele. Repetir esse gesto (clicar, Esc, clicar em outro lugar, Esc de novo...) acumulava uma quebra a cada vez — exatamente o comportamento descrito e diagnosticado: "clique em cima do barramento como para adicionar um ramo e aperte ESC... vários vértices, mas só da capa, não dos fios internos... é por isso que os fios não estão indo junto". A causa: o clique no meio de um trecho já insere a quebra no traçado do pedaço tocado na hora (para ancorar o ramo ali, e para o Enter poder reaproveitá-la depois), mas nem o Esc nem trocar de ferramenta no meio do desenho desfaziam essa inserção quando o ramo acabava nunca sendo confirmado — só o Enter removia a quebra "de fato" ao criar o fio de verdade por cima dela. Agora essa quebra é removida junto sempre que o desenho é cancelado antes do Enter (Esc até zerar o traçado, ou trocar de ferramenta no meio) — mas só quando foi ESTE clique que a criou: reaproveitar uma quebra que já existia antes (uma emenda anterior, por exemplo) nunca é removido.',
      'Barramento: confirmar (Enter, não cancelar) um ramo novo soldado no MEIO de um trecho continuava produzindo DOIS vértices para uma única solda, com espaçamento de vias par (a maioria dos casos reais) — relatado com precisão: "a junção do ramo ao barramento produziu na capa duas quebras ao mesmo tempo, um vértice ficou com os fios e o outro vértice produzido ficou com a capa". A âncora do ramo (guardada como "branch.path[0]", origem do identificador que os fios do ramo usam para se ligar a ele) era um objeto {x,y} NOVO, projetado sobre a linha de CENTRO do pedaço-pai (deslocada pelo espaçamento entre vias) — diferente do vértice CRU de verdade inserido no traçado do pai naquele ponto (o que a capa do pai rastreia e o que fica salvo em "_weldParentPoint"). Com uma quantidade par de vias esse deslocamento nunca é zero, então os dois pontos nasciam sempre separados por alguns pixels: um vértice (o cru, dentro do tronco/pedaço-pai) sem fio nenhum ligado ao seu identificador, outro (o do eixo, "branch.path[0]") com os fios do ramo pendurados nele — duas quebras para uma solda só, como descrito. A capa em si "escondia" o problema visualmente (o desenho da solda já sempre foi calculado a partir do vértice cru do pai, nunca do valor cru de "branch.path[0]"), mas o identificador de posse dos fios batia no ponto errado. Agora a âncora É o próprio vértice cru do pedaço-pai — o MESMO objeto, não uma cópia deslocada —, e tanto a capa quanto os fios do ramo passam a reconhecer um único vértice para a solda, exatamente como deveria ser desde o início.',
      'Barramento: novo overlay de DEBUG VISUAL, desligado por padrão — ligado pela tecla F9 ou por um botão novo no HUD ("Debug barramento"), pedido do usuário durante a própria caçada ao bug de vértice duplicado (item acima), pra facilitar futuras investigações do gênero sem precisar escrever um teste à parte cada vez. Enquanto ligado, desenha por cima da grade: um mini menu por barramento com a contagem de vértices, quebras (vértices que não são pontas soltas — uma solda em "T" bem resolvida conta como UMA quebra só, nunca duas) e ramos; um balão por segmento (tronco e cada ramo) com nome, id, quantidade de pontos, se está sob o hover, se está selecionado e se está soldado num pai; e um balão por vértice/círculo com x/y, identificador interno (vid) e a lista de pedaços em que aparece, dizendo se é extremidade ou meio de cada um — um vértice de solda aparece como "extremidade" do ramo e "meio" do pai ao mesmo tempo, o que é esperado. Círculos vermelhos marcam vértices compartilhados entre dois ou mais pedaços (soldas); azuis, vértices soltos de um pedaço só.',
      'Barramento: mesmo depois da correção de "duas quebras" na criação do ramo (item acima, sobre o VÉRTICE em si), o usuário voltou a relatar o mesmo sintoma para um ramo soldado num pedaço JÁ existente na grade — "acaba produzindo duas \'quebras\' simultâneas no mesmo lugar (é para ser apenas uma)". Desta vez a causa era outra, no DESENHO: no ponto de solda, dois CÍRCULOS cheios (a "junta arredondada" da capa) nascem exatamente no mesmo lugar — um GENÉRICO, desenhado pelo laço de juntas do próprio pedaço-pai (que trata a solda como qualquer vértice interior comum, sem saber que ali é uma união com outro pedaço), e outro DEDICADO, desenhado à parte, propositalmente, para unir a capa do ramo à do pai (ver correção "Unir capa do ramo com a capa do tronco", versão anterior). Os dois sempre foram desenhados de propósito — ideia original: "o maior cobre o menor, sem deixar canto faltando de nenhum lado" —, então ficavam INVISÍVEIS um em cima do outro sempre que a espessura do ramo e a do pai fossem iguais (o caso mais comum) e o preenchimento fosse sólido; mas continuavam sendo, ao pé da letra, duas quebras desenhadas no mesmo lugar — visíveis (uma sobra/anel a mais) sempre que as espessuras diferem ou o preenchimento é "translúcido"/"contorno", e sempre presentes no halo branco de seleção (2 círculos brancos empilhados). Agora o círculo genérico do pedaço-pai é suprimido bem naquele vértice, e só o círculo dedicado é desenhado — com o raio do MAIOR entre pai e ramo, preservando a regra de sempre, mas com um único desenho em vez de dois sobrepostos. Vale tanto para a capa de verdade quanto para o halo de seleção, e também para o caso de um ramo soldado em OUTRO ramo (não só no tronco).',
      'Barramento: ainda sobre "duas quebras no mesmo lugar" — depois das duas correções acima (a de criação do ramo e a do desenho), o usuário relatou uma TERCEIRA forma do mesmo sintoma, desta vez ao ARRASTAR: "fiz um \'T\'... deveria ser 4 vértices, mas no simples clicar e arrastar para mover o barramento... um vértice a mais aparece". A causa, de novo, era um objeto sendo RECRIADO em vez de mutado — mesma lição já aplicada ao arrastar uma quebra sozinha (task #487, versão anterior), mas ainda faltando aqui: arrastar o CORPO inteiro do barramento (clique fora de qualquer vértice — o gesto mais comum de todos para mover um barramento) reconstruía TODO o traçado do tronco e de cada ramo do zero a cada quadro ("bus.path = originalPath.map(...)"), em vez de só atualizar x/y dos pontos que já existiam. O ponto de solda de um ramo é o MESMO OBJETO que uma quebra dentro do traçado do tronco (a técnica de "um único vértice com dois donos", corrigida há duas versões) — recriá-lo a cada quadro do arrasto (mesmo aplicando o mesmo deslocamento aos dois lados, o que os mantinha coincidindo em POSIÇÃO) trocava esse objeto único por DOIS objetos novos, diferentes, que só coincidiam por acaso: a solda deixava de ser "um vértice" e virava "dois vértices na mesma posição", e a referência salva no ramo (que aponta para o objeto ANTIGO, agora fora de qualquer traçado) parava de se resolver. Agora o arrasto do corpo inteiro muta x/y dos MESMOS objetos, sempre — a identidade (e a contagem certa de vértices) sobrevive a qualquer arrasto, valendo tanto para "peça única" quanto para "como fio".',
      'Barramento: uma QUARTA forma do mesmo sintoma "quebra a mais" — usuário: "nesse mesmo T, acrescentei mais um ramo no vértice central do T, ficando como uma cruz. A contagem de vértices ficou 6, quando deveria ficar 5". Ao clicar para soldar um ramo NOVO bem em cima de uma quebra que JÁ existe (o centro do "T", nascido do primeiro ramo), o código só reaproveitava aquela quebra se o clique caísse a menos de MEIO PIXEL de mundo dela — bem mais apertado que qualquer clique humano de verdade: mesmo mirando com cuidado no mesmo lugar da solda anterior, a projeção do clique sobre o traçado quase sempre cai alguns pixels ao lado, nunca exatamente em cima. Um segundo ramo "no mesmo ponto" então quase sempre criava uma quebra NOVA, a poucos pixels da já existente — visualmente uma solda só (a capa larga cobre a diferença de alguns pixels), mas duas quebras de verdade por baixo, sem fio nenhum ligando o vértice novo ao antigo. Agora a tolerância para reaproveitar uma quebra já existente passou a ser a mesma usada em qualquer outro lugar do barramento para "isto conta como estar em cima da mesma extremidade/quebra" (busEndpointRadius — metade da espessura da capa, no mínimo 8px de mundo): clicar em qualquer lugar dentro da própria capa, perto de uma quebra existente, passa a reaproveitá-la, em vez de duplicá-la.',
      'Barramento: mesmo depois da tolerância maior para o clique NO MEIO de um trecho (item acima), a "cruz" ainda dava 6 vértices num caso específico — o usuário apontou o caminho exato: "adicionando um ramo novo partindo de um vértice (com o ALT pressionado)... naquele ponto deve ter apenas 1 vértice". Segurar ALT perto de uma extremidade força uma emenda nova ali (em vez de continuar aquele pedaço) — e o centro de um "T" já É a extremidade do primeiro ramo (o índice 0 do traçado dele), então ALT-clicar bem ali (o jeito natural de "espetar" um segundo ramo saindo do mesmo ponto) cai nesse caminho, não no do meio-do-trecho. Só que esse caminho só verificava SE havia uma extremidade ali (verdadeiro/falso) e sempre criava um ponto NOVO, solto — mesmo já sabendo, com certeza, qual vértice de verdade tinha sido tocado. Agora ele usa esse vértice de verdade como âncora do ramo novo (o mesmo objeto, achando-se depois onde ele mora na topologia do barramento) — igual ao que já acontecia no clique no meio de um trecho.',
      'Barramento: terceira e última forma do mesmo problema, agora no caminho de "encostar vindo de fora" — pedido do usuário, no mesmo fôlego: "...ou chegando nele (vindo de fora, até mesmo de outro barramento), naquele ponto deve ter apenas 1 vértice, independentemente da quantidade de segmentos que se ligam a ele", com a orientação de como decidir isso: "o mesmo vértice pode ter infinitos segmentos ligados a ele. Use o círculo como área de teste. Clicou ali dentro, então, solda ao vértice existente." Este é o caso de começar um traçado novo num espaço vazio e terminar encostando num barramento já existente (o mesmo que está sendo desenhado, ou outro completamente diferente) — ao contrário dos dois casos já corrigidos nesta versão (clique no meio de um trecho, e ALT numa extremidade), este sempre empurrava uma CÓPIA solta do ponto de encontro para o traçado, e nunca guardava a referência de solda ali na hora — só um reaproveitamento tardio, por proximidade, no primeiro arrasto seguinte, cuidava (só em parte) de religar o vértice certo depois. Como esse reaproveitamento tardio só corrige a REFERÊNCIA de solda (para saber que ali é uma emenda), sem nunca trocar o ponto em si por dentro do traçado do ramo novo, o vértice duplicado continuava lá: um objeto pertencendo ao pedaço tocado, outro — coincidente, mas separado — pertencendo ao ramo recém-criado. Agora, ao encostar em qualquer barramento com um traçado em andamento, a mesma busca por uma quebra existente dentro do círculo de extremidade (busEndpointRadius) entra em ação: se já existe uma ali, o ramo novo solda NELA (mesmo objeto); senão, uma quebra é inserida na hora, exatamente como já acontecia no meio de um trecho — nunca mais uma cópia solta.',
      'Barramento, overlay de debug (F9): pedido do usuário — "inclua essa informação dos pontos (azul e vermelho) no menu do círculo" — o significado das duas cores dos pontos (vermelho = vértice compartilhado por 2+ pedaços, ou seja, uma solda de verdade; azul = vértice usado por um único pedaço, uma ponta livre) agora aparece também como texto dentro do balão de cada vértice, não só como a cor do próprio ponto.',
    ],
  },
  {
    version: '0.184',
    items: [
      'Configurações: nova aba "Sobre", com uma explicação breve do que é este simulador/editor/visualizador de circuitos e os créditos de quem participou da elaboração — incluindo o Claude (Anthropic), colaborador no desenvolvimento junto com quem mantém o projeto.',
      'FPS baixo: "Apenas apresentar a notificação (não ativar sozinho)" passa a vir ATIVADA por padrão — ao detectar FPS baixo, o app só avisa (com um botão de atalho pra ativar na hora); a decisão de aplicar as otimizações automaticamente fica sempre com quem está usando.',
      'Barramento, mover "como fio": arrastar um ramo agora leva a capa dele junto (não só os fios internos) — o clique no corpo do ramo caía sempre no caminho "achou que clicou no tronco" (busBranchAt devolve um envelope {branch,index}, não o ramo em si, e o código comparava o envelope contra os ramos de verdade).',
      'Barramento: todos os pedaços com a mesma quantidade de vias passam a ter EXATAMENTE a mesma largura de capa, sempre — a largura deixou de ser medida em tempo real pela posição dos fios (o que fazia a capa "respirar" durante um arrasto, ou ficar mais fina num ramo cujos fios nasceram levemente tortos) e passou a vir só da CONTAGEM de vias daquele pedaço. É a ponta de cada fio que se posiciona para caber dentro da capa, nunca o contrário.',
      'Barramento, mover "como fio": o pedaço-pai (tronco ou outro ramo) ganha uma quebra de verdade no ponto onde um ramo nasce; arrastar o RAMO leva essa quebra junto, e arrastar o TRONCO (ou outro pedaço-pai) agora também leva junto todo ramo soldado nele — nos dois sentidos, como um nó de fio de verdade compartilhado entre pedaços. O escopo dos FIOS internos arrastados foi corrigido junto: um clique no tronco estava levando os fios de TODOS os ramos (mesmo com a capa deles ficando parada), porque "sem ramo escopado" e "sem escopo nenhum" caíam no mesmo código. A solda também passou a valer quando o arrasto pega diretamente a ÂNCORA do ramo (o pontinho/vértice zero, alvo comum num ramo curto) — esse é um caminho de código separado do clique no corpo, e antes não soldava nada: a capa do tronco ficava parada mesmo com a emenda se movendo.',
      'Barramento: corrigido um desalinhamento no pivô ao começar um ramo novo a partir de OUTRO ramo já existente — a âncora era projetada no traçado cru do ramo tocado, não na linha de centro de verdade da capa dele (a mesma usada para desenhá-la), então a ponta girava alguns pixels fora do eixo certo.',
      'Barramento: o desenho de um RAMO não "salta" mais ao confirmar com Enter — a prévia passou a antecipar o mesmo desvio nominal que a capa de um ramo recém-criado ganha ao nascer (efeito colateral da correção de largura constante, acima).',
      'Barramento: novo seletor "Emenda" no cabeçalho — "Livre" (padrão, sempre perpendicular ao pedaço onde a emenda acontece) ou "Na grade" (a mesma ponta, forçada para a interseção da grade mais próxima quando o pedaço estiver em ângulo horizontal/vertical/45°).',
      'Barramento: "pontos fixos de ancoragem" para a solda de um ramo no pedaço-pai. Antes, cada arrasto reencontrava (ou recriava) o ponto de solda por PROXIMIDADE — comparando a âncora do ramo (que vive na linha de centro, deslocada) contra o traçado CRU do pai, duas contas que quase nunca batiam no mesmo pixel. Isso causava tanto um "espinho" novo na capa a cada arrasto quanto, na criação do ramo, uma emenda que virava 2 vértices em vez de 1 (um da âncora, outro da solda, cada um de uma projeção diferente). Agora existe UM ponto fixo por ramo: ao nascer, o ramo guarda uma referência direta ao próprio ponto {x,y} soldado no pai — nada de busca por posição nunca mais, é sempre o mesmo ponto, o "centro de giro" pedido. Ramos de projetos salvos antes desta versão continuam funcionando: no primeiro arrasto, o ponto é localizado (agora comparando contra a linha de centro certa) e a referência fixa passa a valer dali em diante.',
    ],
  },
  {
    version: '0.183',
    items: [
      'Barramento, mover "como fio": arrastar o PONTO DE INSERÇÃO de um pedaço leva junto a ponta de cada pedaço que nasce ali — e, com ela, tudo que estiver preso adiante. É para isso que a quebra passou a ser criada naquele ponto.',
      'Barramento: o desenho não "salta" mais ao confirmar com Enter. Um pedaço novo já nasce com o traçado sobre o eixo do feixe (a âncora vem projetada na linha de centro), mas a prévia ainda aplicava o deslocamento até esse eixo — duas vezes, portanto. Agora só a continuação do pedaço original, que estende o traçado cru, usa esse deslocamento.',
      'Barramento: fios internos deixando de nascer "um bem longe" ou "muito juntos". Quando a referência tinha menos vias que o trecho novo, o índice era grampeado no último: com 3 vias de referência e 8 no trecho novo, seis vias herdavam o MESMO deslocamento (-35, -25, -15, -15, -15, -15, -15, -15) — nasciam empilhadas, e a correção anti-empilhamento as empurrava para longe uma a uma. Agora a via i emparelha com a via i, e sem referência vale o valor nominal (-35, -25, -15, 0, 10, 20, 30, 40).',
      'Barramento: a ligação de um fio de fora entra no PEDAÇO da via que passa mais perto do clique. A via é escolhida na janela, mas a lista dá só um representante dela — podia ser um trecho lá longe, e era por isso que a ligação acabava caindo em cima de uma emenda de pedaço já feita.',
    ],
  },
  {
    version: '0.182',
    items: [
      'Barramento: a quebra criada ao inserir um pedaço deixou de entortar a capa. O vértice era colocado no ponto da ÂNCORA, que vive na linha de centro — deslocada do traçado cru no pedaço original. O traçado ganhava um bico ali (0,400 → 300,417.5 → 900,400 num barramento reto). Agora o vértice entra projetado sobre o próprio traçado, que continua reto e com a quebra pegável.',
      'Barramento: os terminais e nós de um pedaço pararam de se espalhar. Era o mesmo vértice torto: o primeiro segmento do traçado é a referência para medir o deslocamento de cada via, e parti-lo mudava essa referência para todas elas. Além da projeção correta, o vértice nunca é inserido antes do segundo ponto.',
      'Barramento: "Direto na via" passou a fazer o nó no ponto da via ESCOLHIDA mais próximo de onde se clicou, encaixado na grade. Antes seguia a mesma reta do outro modo e acabava numa posição distante. Exemplo: clique em (520, 415) com a via 7 em y=430 dá o nó em (520, 430).',
    ],
  },
  {
    version: '0.181',
    items: [
      'Barramento: um pedaço colocado em cima de outro agora fecha na mesma linha. As vias de um pedaço novo herdavam os deslocamentos medidos no pedaço de referência, que são contados a partir do traçado CRU dele — e o feixe não está centrado ali (inserir vias de um lado só desloca o conjunto). Como a âncora do pedaço novo nasce na linha de centro, o desvio era aplicado duas vezes: num tronco com três vias inseridas de um lado, o pedaço saía 17,5px para o lado. Agora o centro é descontado, e o traçado de um pedaço derivado passa a SER o eixo do feixe dele — nenhum deslocamento extra é aplicado ao desenhar.',
      'Barramento: nova opção "Ligação" no cabeçalho, para como um fio de fora encosta numa via. "Passando pela quebra" (padrão) é o comportamento atual: o fio vai até o ponto clicado na capa e de lá segue para a via, deixando uma quebra visível. "Direto na via": o fio vai reto até a via, sem essa quebra.',
      'Barramento: inserir um pedaço passou a criar uma quebra de verdade no pedaço tocado, no ponto de onde ele sai. A capa ganha ali um vértice que dá para pegar e mover como qualquer outro — antes não havia quebra nenhuma naquele ponto.',
      'Barramento: mover "como peça única" leva tudo junto, não importa onde se clicou — tronco, pedaço derivado, pedaço de pedaço ou continuação, com os fios internos. O círculo de ponta e as quebras deixaram de ter prioridade nesse modo; elas continuam valendo em "como fio", que é onde servem.',
    ],
  },
  {
    version: '0.180',
    items: [
      'Barramento: não há limite de pedaços encadeados. Três problemas somados faziam a coisa desandar a partir do terceiro pedaço-de-pedaço, e todos foram corrigidos. Testado com 20 pedaços em cadeia (cada um saindo do anterior), com 8 e com 16 vias: capa, contagem de vias, terminais e emendas elétricas corretos em todos os níveis.',
      'Barramento: o deslocamento de um fio passou a ser medido contra o traçado do PEDAÇO A QUE ELE PERTENCE. Media-se sempre contra o pedaço original e, para os fios de um pedaço derivado — que corre noutra direção —, o resultado não queria dizer nada: vários fios davam o mesmo valor, o pareamento fio-a-fio colapsava e dois fios do trecho novo terminavam no mesmo ponto (os "terminais empilhados").',
      'Barramento: a proteção contra terminais empilhados deixou de anular a emenda. Ela reconstruía o traçado inteiro a partir do valor nominal e, com isso, jogava fora o ponto de junção recém-calculado — o começo do fio voltava a ficar a 13~25px do fio alvo, muito além dos 6px de tolerância, e a emenda era recusada em silêncio. Era esta a razão de, no terceiro pedaço encadeado, só 3 das 8 vias se ligarem de verdade.',
      'Barramento: em cadeias longas, quando o encaixe na grade juntava duas pontas vizinhas, a via afasta-se de um espaçamento por vez até achar lugar livre — antes a correção parava na primeira tentativa e a colisão permanecia.',
      'Barramento: a busca pelo pedaço de um fio passou a considerar também o número da via dentro do mesmo pedaço. Sem isso, depois que uma emenda partia um fio, a emenda seguinte procurava o fio original — que já não existe, foi substituído pelas duas metades — e o corte falhava sem aviso.',
    ],
  },
  {
    version: '0.179',
    items: [
      'Barramento: um pedaço novo nasce ancorado na LINHA DE CENTRO do pedaço em que emenda. Girando esse pedaço em torno do pivô, a ponta arredondada dele não transborda o retângulo do outro — como as duas capas têm a mesma espessura, uma ponta redonda de raio "metade da espessura" centrada nessa linha cabe inteira lá dentro, em qualquer ângulo. O clique continua definindo a posição ao longo do traçado; a linha de centro define a posição através dele.',
      'Barramento: a ligação de um fio de fora passou a terminar (ou começar) DIRETO no nó criado sobre a via. Antes havia um nó no ponto clicado e um fio escondido ligando esse nó até a via — duas peças entre o componente e a via, e era aí que a ligação se perdia: um LED ligado à via 2 pela janela não acendia com um Vcc ligado à mesma via 2 direto no barramento. Sem intermediários, o nó elétrico é literalmente o mesmo.',
      'Barramento: a emenda física acontece também quando a ligação COMEÇA pelo barramento (pela janela de escolher a via), e não só ao fechar um fio nele. Sem "de onde o fio vem", a emenda cai na projeção do próprio clique sobre a via escolhida.',
      'Barramento: o hover virou uma faixa preenchida, da largura da capa, em vez de tracejada. O tracejado continua nos componentes e fios comuns.',
    ],
  },
  {
    version: '0.178',
    items: [
      'Barramento: fechar o barramento remove o botão "Ligações do pedaço…" do cabeçalho. Ele vive num grupo próprio, fora do grupo principal, e só este último estava sendo retirado — o botão ficava ativo agindo sobre algo que já não estava aberto.',
      'Barramento: um pedaço que sai de OUTRO pedaço derivado passou a emendar nas vias daquele pedaço, e não nas do original. A referência de emenda era sempre a lista de vias do pedaço original, então um "ramo de ramo" ia buscar as vias longe do ponto clicado.',
      'Barramento: a ligação de um fio de fora agora PARTE a via no ponto de encontro, com um nó de verdade, como qualquer emenda de fio. Antes nascia um nó ao lado amarrado à ponta da via por um fio escondido — e com a capa aberta a ligação continuava com cara de fio solto.',
      'Barramento: a prévia deixou de aparecer deslocada ao continuar por uma ponta. O deslocamento até o eixo do feixe era medido na direção da PRÉVIA; continuando para trás, ela aponta ao contrário do traçado, a normal virava e o deslocamento saía para o lado errado. Agora o vetor vem da direção do barramento na ponta continuada.',
      'Barramento: com a capa translúcida (ou só contorno), selecionar não deixa mais tudo sólido — o halo branco vira contorno e o que está embaixo continua aparecendo.',
      'Barramento: o contorno de hover deixou de saltar para fora do retângulo amarelo. A ponta arredondada projetava meia espessura além do fim do traçado, e a capa termina reto.',
      'Barramento: ficou consistente pegar a quebra de um pedaço para movê-lo. O raio de acerto era 10px fixos, bem menor que o traço grosso — a mesma mira acertava ou errava conforme o zoom e a espessura, e o clique escorregava para o arrasto do barramento inteiro. Agora acompanha a espessura da capa.',
      'Barramento: as cores do pedaço em edição (laranja) e do pedaço de apoio (verde) ficaram bem mais fortes.',
    ],
  },
  {
    version: '0.177',
    items: [
      'Barramento: corrigida a bagunça que começava no SEGUNDO pedaço derivado — capas gigantes e fios internos espalhados. Cada emenda parte o fio em duas metades novas, e elas herdavam quase tudo do original, menos o NÚMERO DA VIA. Sem esse número, a lista de vias deixava de enxergar os fios do pedaço original e passava a devolver os fios dos pedaços derivados, que saem perpendiculares e, medidos contra a direção do traçado original, aparecem a centenas de pixels: a capa de 86px virava 1416px. Como é a mesma lista que serve de referência para posicionar os fios de um trecho novo, os fios internos também nasciam espalhados. Só aparecia do segundo pedaço em diante porque o primeiro ainda encontra os fios originais inteiros — é justamente a emenda dele que os parte.',
      'Barramento: o número da via passou a ser salvo no arquivo do projeto. Sem isso, a largura da capa e a posição dos fios voltariam a se perder ao reabrir.',
      'Barramento: guarda para projetos antigos — se a lista de vias acabar formada só por fios de pedaços derivados (dados gravados antes de o número da via existir, misturados com edições novas), vale o critério anterior em vez de produzir uma capa gigante.',
    ],
  },
  {
    version: '0.176',
    items: [
      'Barramento: corrigido o travamento ao começar um pedaço derivado. Logo depois do primeiro clique o traçado tem UM ponto só, e a função que desloca a prévia até o eixo do feixe devolve nulo nesse caso (precisa de dois pontos para ter direção). O nulo caía direto num acesso a lista dentro do laço de desenho: a exceção estourava a cada quadro, a tela parava de responder e o Enter nunca chegava a ser processado.',
      'Barramento: a espessura da capa virou um teste de extremos puro — do fio mais externo de um lado ao mais externo do outro, mais a margem. Havia um teto calculado com a distância ATUAL entre vias, e com distâncias misturadas (algumas vias a 10, outras a 20, outras a 4) esse teto cortava a medida real: 48px onde a capa precisava de 84px. Os fios de pedaços derivados, que saem perpendiculares e inflavam a medida depois de um Ctrl+Z, agora ficam de fora da conta por outro caminho — só os fios do pedaço original são medidos.',
      'Barramento aberto: passar o cursor sobre um fio interno mostra de qual via ele é e avisa que segurar ALT destaca a via inteira. Sem ALT não havia destaque nenhum, e não havia como descobrir o atalho.',
      'Barramento: a ligação de um fio de fora encosta na via seguindo a reta natural — do último ponto fixo do fio (a última quebra, ou o terminal/nó de onde ele saiu) até onde se clicou na capa, estendida até a via escolhida e encaixada na grade. Antes o ponto era escolhido por uma distribuição ao longo da via, sem relação com onde a pessoa clicou.',
      'Barramento: essa ligação passou a criar um nó VISÍVEL no ponto de encontro. Sem a marca de "visível", o laço de desenho pulava o nó e a ligação ficava com cara de fio solto, sem junção nenhuma.',
    ],
  },
  {
    version: '0.175',
    items: [
      'Barramento: uma "via" passou a ser identificada pelo NÚMERO dela, e não pelo objeto. A via 1 é uma só, atravesse ela quantos pedaços e quantas emendas atravessar. Era isso que fazia um barramento de 8 vias com 2 pedaços derivados aparecer com 24 na hora de ligar um fio de fora (3 pedaços × 8 fios).',
      'Barramento: a capa voltou a cobrir tudo depois de mudar a quantidade de vias. A largura é o teste de extremos — o fio mais externo de um lado ao mais externo do outro, mais a margem — e o limite de segurança contra o Ctrl+Z passou a ser calculado pela quantidade de vias MEDIDA, não pela configurada, então acompanha sozinho qualquer mudança.',
      'Barramento: o pedaço escolhido para edição fica escolhido. Antes bastava soltar o ALT para o botão "Ligações do pedaço…" sumir no meio da interação; agora a escolha só muda ao apontar outro pedaço com ALT, ou ao fechar o barramento.',
      'Barramento: os dois pedaços envolvidos ganharam cores fixas — LARANJA no pedaço que está sendo editado e VERDE no pedaço em que ele se apoia. Com muitos pedaços emendados na tela, dá para ver de relance sobre quais se está trabalhando.',
      'Barramento: o círculo da junção segue agora a regra exata — centro no cruzamento das duas linhas de centro (a do pedaço e a do pedaço em que ele emenda, cada uma paralela ao lado do seu retângulo) e diâmetro igual à espessura da capa.',
      'Barramento: a prévia nasce alinhada ao pedaço que está sendo continuado — mesmo eixo do feixe e mesma espessura dele, em vez do valor padrão.',
      'Barramento: o realce azulado do ALT passou a coincidir com o retângulo daquele pedaço; ele seguia o traçado cru e saía deslocado.',
      'Barramento: as emendas de um trecho novo não se espalham mais pelo traçado. O ponto de junção só é aceito se cair dentro da própria capa a partir do clique; mais longe que isso já não é a seção transversal do clique. E se duas vias fossem terminar no mesmo ponto — os terminais empilhados —, o trecho passa a usar o espaçamento nominal.',
      'Barramento: o círculo na ponta de um pedaço derivado tem prioridade sobre o traço. O círculo é bem maior que a tolerância de "quebra", então clicar dentro dele mas longe do vértice caía no traço inteiro e arrastava o barramento todo em vez daquele pedaço.',
    ],
  },
  {
    version: '0.174',
    items: [
      'Barramento: a ligação que vai de um fio de fora até o barramento voltou a ser desenhada. O laço de desenho pula tudo que está marcado como parte do barramento e não tem a marca de "visível"; a ligação recém-feita não recebia essa marca, então só o hover reagia a ela.',
      'Barramento: os nós das emendas internas também voltaram a aparecer, pelo mesmo motivo — dava para ver os fios com a capa translúcida, mas não as junções entre eles.',
      'Barramento: o contorno de hover dos pedaços derivados passou a cair em cima do retângulo amarelo. Ele seguia o traçado cru, enquanto a capa corre pelo eixo do feixe.',
      'Barramento: o círculo da junção agora encosta nos dois retângulos amarelos ao mesmo tempo. Como as duas capas têm a mesma espessura, basta o centro estar sobre o eixo das duas — e a ponta do pedaço derivado, que nasce ancorada no traçado cru do anterior, passou a ser projetada de volta sobre esse eixo.',
      'Barramento: a prévia (ghost) ficou com a espessura exata do barramento que vai sair dela. A conta usava "nº de fios × distância" em vez de "(nº de fios − 1) × distância", o que deixava a prévia um espaço inteiro mais grossa — 96px onde o barramento tem 86px.',
      'Barramento: as emendas voltaram a encaixar na grade. O nó nasce no ponto de grade mais próximo e o fio novo começa exatamente nele, então os dois continuam coincidindo — era o nó fora da grade que aparecia "um pouco para o lado".',
      'Barramento: Ctrl+Z não deixa mais os retângulos amarelos gigantes. A espessura é medida nos deslocamentos reais dos fios, e um estado restaurado pode chegar sem as marcações que separam fio principal de trecho de emenda — aí entravam na conta fios de pedaços derivados, a centenas de pixels (576px numa capa de 86px). Agora existe um teto: medida acima do que a quantidade de fios permite é descartada em favor do valor nominal.',
      'Barramento: ALT+clique volta a manter a seleção. O teste do ALT vinha depois do teste de fio, então o clique já tinha virado "arrastar este fio", e ao soltar o botão a seleção normal de fio limpava tudo.',
      'Barramento: mover "como fio" leva junto os pedaços que nascem do pedaço arrastado — a cadeia inteira, recursivamente. Antes só a polilinha clicada se movia, e os pedaços emendados nela ficavam ancorados no ar.',
      'Interface: o botão "Fechar barramento" passou a ser o primeiro do grupo, encostado à esquerda. No fim da fila ele era empurrado para o canto direito do cabeçalho, onde ficam os ícones HUD/DBG/MAPA/DBGC — que são fixos e com empilhamento maior.',
    ],
  },
  {
    version: '0.173',
    items: [
      'Barramento: a janela de escolher onde ligar passou a numerar as opções por VIA (Via 1 a Via 8), e não pelo identificador interno do trecho — que dava números salteados (34, 37, 40, 43…) porque cada emenda parte a via em objetos novos. O hover com ALT também identifica pela via: todos os trechos que se destacam juntos são a mesma via, e levam o mesmo número.',
      'Barramento: começar um traçado numa área vazia e fechar num pedaço existente volta a emendar de verdade. O ponto era guardado, mas o barramento não ficava marcado como alvo, então o Enter criava um barramento novo solto encostado no antigo, sem ligação nenhuma.',
      'Barramento: o círculo da emenda/ponta de um pedaço derivado saiu do desencontro. A capa dele era desenhada sobre o traçado cru, enquanto os fios correm pelo eixo do feixe — agora os dois usam o mesmo deslocamento, e o círculo cai em cima do amarelo.',
      'Interface: z-index padrão único para os botões flutuantes, com teste de colisão. Um botão novo que nasça sobre outro do mesmo nível é empurrado para o lugar livre mais próximo, sempre dentro da área visível; ao redimensionar a janela tudo é reconferido. Foi assim que o "Fechar barramento" deixou de nascer atrás dos ícones HUD/DBG/MAPA/DBGC.',
      'Barramento aberto: ALT + clique com o botão esquerdo sobre um fio interno seleciona TUDO que está destacado — todos os trechos da via e as emendas entre eles. A seleção continua depois de soltar o ALT e aceita Delete, mover e o resto, como qualquer seleção. O aviso do atalho aparece no texto do hover.',
    ],
  },
  {
    version: '0.172',
    items: [
      'Barramento: a janela de configurações foi descartada — tudo o que ela fazia já estava no cabeçalho da tela. A única coisa que faltava, o nome, virou um campo lá.',
      'Barramento: começar um traçado numa área vazia e terminar encostando num pedaço existente agora emenda ali, em vez de abrir a janela de configurações.',
      'Barramento: a contagem de fios voltou a ser a real em todo lugar. "9 pedaços de 8 fios" aparecia como 72, e a janela de escolher a via para uma ligação listava dezenas de opções: as duas contavam WireObject, e cada pedaço e cada metade partida por uma emenda entra ali. São 8 fios, e é isso que aparece.',
      'Barramento: o círculo da extremidade passou a coincidir com a ponta do retângulo amarelo. Ele era centrado no traçado original, enquanto a capa corre pelo eixo do feixe, deslocado até o meio dos fios de verdade.',
      'Barramento: continuar por uma ponta não empilha mais os terminais. Os fios precisam da direção ANTIGA da ponta para saber a que distância cada um corre do centro, e essa conta era feita depois de o traçado já ter sido atualizado — numa continuação perpendicular todas as distâncias davam zero e os terminais iam parar no mesmo ponto.',
      'Barramento: a prévia (antes do Enter) também dobra com canto arredondado, igual ao que sai de verdade.',
      'Barramento: em ângulos muito agudos, a quebra dos fios internos fica presa dentro do círculo que arredonda o canto — antes ela era jogada bem longe do vértice (140px onde a capa tem 45px de raio) e o fio aparecia por fora do amarelo.',
      'Barramento aberto: o destaque com ALT agora funciona também com o cursor sobre uma EMENDA. O hover dá prioridade ao nó, então parar em cima de uma junção trocava o alvo e o destaque sumia.',
      'Teclas de controle: apertar e soltar o ALT sozinho, várias vezes, volta a funcionar sempre. Faltava segurar o evento (preventDefault): em vários navegadores o ALT solitário ativa a barra de menus e rouba o foco, e o "keyup" nunca chega — o estado ficava travado em "apertado" e a segunda vez não fazia nada.',
      'Redesenho sob demanda: as respostas visuais do barramento (destaques, círculo de ponta, texto do ALT) não passam mais pelos gatilhos configuráveis das Configurações. Elas usam um redesenho obrigatório próprio, então dá para ligar e desligar cada gatilho e testar o resto do sistema sem que o barramento pare de responder.',
    ],
  },
  {
    version: '0.171',
    items: [
      'Barramento: a distância entre fios definida em "Distância" passou a valer em qualquer ângulo. Nas dobras o deslocamento era feito ao longo da bissetriz sem corrigir o comprimento, então a distância real caía para distância × cos(θ/2) — numa dobra de 90° eram 7,07px onde se pediu 10, e os fios iam se apertando a cada canto. Agora horizontal, vertical, diagonal de 45° e ângulo livre dão exatamente o valor pedido.',
      'Barramento: os cantos da capa ficaram arredondados. Com o encaixe em ponta ("miter") a dobra virava um bico que se projetava bem além da espessura da capa.',
      'Barramento: a bolinha da emenda agora cai exatamente sobre o fio emendado. O nó da emenda era encaixado no ponto de grade mais próximo, e como os fios internos correm deslocados do traçado da capa, esse encaixe empurrava o nó para o lado.',
      'Barramento aberto: no destaque com ALT, todos os fios do caminho ficam com o MESMO realce branco — nenhum deles é "o principal".',
      'Teclas de controle (CTRL, ALT, SHIFT): apertar e soltar quantas vezes quiser volta a funcionar. Três causas: o redesenho passava pelo gatilho "keydown", que pode estar desligado nas Configurações; o "buffer secundário do hover" recolava o destaque antigo por cima, porque só é refeito quando o alvo do hover muda; e o estado das teclas vinha só de keydown/keyup, então bastava um keyup se perder (ALT abrindo o menu do navegador, troca de janela) para ficar preso. Agora existe um rastreador central que se ressincroniza a cada evento de mouse — mexer o mouse conserta sozinho — e o redesenho é obrigatório, não desligável.',
    ],
  },
  {
    version: '0.170',
    items: [
      'Barramento: o contorno de hover voltou a coincidir com o retângulo amarelo. Ele era desenhado sobre o traçado original, enquanto a capa é desenhada sobre o eixo do feixe — que se desloca quando fios são inseridos só de um lado. Agora os dois usam a mesma conta.',
      'Barramento: as opções do cabeçalho (preenchimento, corpo, cantos e cor) valem para TODOS os pedaços. Os pedaços derivados eram pintados à parte, com traço sólido, então marcar "translúcido" só mudava o primeiro.',
      'Barramento aberto: com ALT, passar o cursor sobre um fio interno destaca o caminho elétrico inteiro dele — as duas metades partidas por cada emenda e os fios dos pedaços que emendaram nele —, com uma bolinha em cada junção. O texto ao lado diz quantos trechos e quantas emendas formam esse caminho.',
      'Barramento: apertar e soltar o ALT várias vezes agora atualiza o destaque e o texto todas as vezes. Com o "buffer secundário do hover" ligado, o destaque só era refeito quando o ALVO do hover mudava; apertar ALT não muda o alvo, então o recorte de pixels antigo era recolado por cima e tudo ficava congelado até abrir e fechar o barramento.',
    ],
  },
  {
    version: '0.169',
    items: [
      'Barramento: continuar por uma EXTREMIDADE agora é continuação de verdade. Os fios que já existem apenas ganham uma quebra no traçado e levam os Terminais para a ponta nova — sem fios novos, sem Terminais extras e sem nó de emenda. O resultado fica idêntico a ter desenhado o barramento inteiro de uma vez, como uma polilinha.',
      'Barramento: a região que conta como "ponta" virou um círculo de diâmetro igual à espessura da capa — quanto mais grosso o barramento, maior a ponta. O círculo aparece no hover assim que o cursor entra nele, junto com um texto dizendo o que o clique vai fazer ali.',
      'Barramento: dentro do círculo de ponta, segurar ALT emenda ali como em qualquer outro ponto, em vez de continuar o pedaço. O círculo muda de cor para avisar.',
      'Barramento: a emenda passa a acontecer exatamente onde se clicou. Cada fio procurava o ponto de junção a partir do seu próprio começo nominal, que num "T" fica deslocado ao longo do pedaço antigo — as junções dos 8 fios se espalhavam por 70px de traçado, e as das pontas acabavam caindo em cima das emendas de um pedaço vizinho. Agora todas partem do ponto clicado e caem na mesma seção transversal.',
      'Barramento: o realce que aparece com ALT ganhou a espessura da capa e ficou translúcido, como um marca-texto sobre o pedaço. Antes era uma linha azul fina e opaca por cima do amarelo, que não se lia como destaque.',
      'Barramento: nomenclatura acertada na interface. Tudo é "pedaço de barramento" — o traço original e cada derivação. Chamar um de "tronco" e os outros de "ramos" era só herança de quem foi desenhado primeiro; um pedaço pode ser a origem de outro, e assim por diante.',
    ],
  },
  {
    version: '0.168',
    items: [
      'Barramento: selecionar com um clique passa a destacar o conjunto INTEIRO — tronco e ramos. Antes só o tronco recebia o destaque, e os ramos pareciam ficar de fora da seleção.',
      'Barramento: com ALT segurado, o clique seleciona só o que está sob o cursor — aquele ramo, ou só o tronco —, a mesma divisão que o ALT já fazia na edição pelo cabeçalho.',
      'Barramento: dá para pegar a extremidade (ou qualquer quebra) de um ramo e mover só ela. Os fios internos daquele ramo e a capa acompanham; os outros ramos e o tronco ficam onde estão. Vale para cada ramo de forma independente.',
      'Barramento: emendas de ramos vizinhos deixaram de se atropelar. Cada emenda parte um fio em dois pedaços, e a emenda seguinte usava sempre o primeiro pedaço — que muitas vezes é o do lado errado, fazendo o fio do ramo novo nascer exatamente em cima do nó de emenda do ramo anterior. Agora a emenda vai no pedaço que de fato passa mais perto, e cada ramo fica com as suas próprias emendas.',
      '"Selecionar": a barra volta sozinha para "Selecionar" ao fim de QUALQUER arrasto emprestado para "Mover componente". Faltava a volta em dois caminhos — o arrasto de um nó (que termina na confirmação de sobreposição) e o caso de soltar o botão sem chegar a arrastar nada —, e nesses casos a ferramenta ficava presa em "Mover componente".',
    ],
  },
  {
    version: '0.167',
    items: [
      'Configurações: nova opção "Lembrar preferências neste navegador", DESLIGADA de fábrica. Era por causa dela (ligada implicitamente) que o padrão de fios do Barramento voltava com o valor da sessão anterior sem ninguém ter mandado carregar nada. Desligada, nada é lido nem gravado no localStorage: cada sessão começa nos valores de fábrica, e o arquivo do projeto continua sendo a única forma de levar ajustes adiante.',
      'Barramento: nova opção "Mover" no cabeçalho. "Como peça única" (padrão) é o comportamento de sempre — capa, fios, terminais e ramos andam juntos, como reposicionar um recorte de folha de papel. "Como fio" move cada ramo por conta própria: arrastar um ramo move só ele, arrastar o tronco move só o tronco.',
      'Barramento: a contagem de fios voltou a ser a real. Cada emenda parte um fio em dois, e as duas metades estavam sendo contadas como fios diferentes — um barramento de 8 fios com 3 ramos aparecia com 32. Os fios agora carregam uma identidade lógica que sobrevive às divisões, então 8 continua 8, não importa quantas emendas existam.',
      'Barramento: as emendas dos fios internos agora mostram a bolinha preenchida no ponto de junção, indicando onde a ligação foi feita.',
      'Barramento: o tracejado que aparece ao abrir a capa passou a coincidir exatamente com as retas de cima e de baixo do retângulo amarelo.',
      'Barramento: o ALT agora vale também para o TRONCO — com o cursor fora dos ramos, a edição fica restrita ao tronco, e não ao barramento inteiro.',
      'Barramento: segurando ALT, o ramo (ou o tronco) sob o cursor ganha um destaque próprio, para não haver dúvida sobre o que vai ser editado.',
      'Barramento: o texto de ajuda do ALT agora acompanha a tecla de verdade — antes ele ficava travado no estado da primeira vez que a tecla foi usada.',
      'Barramento: o botão "Ligações do ramo…" deixou de sumir depois do duplo clique sobre o ramo com ALT pressionado.',
    ],
  },
  {
    version: '0.166',
    items: [
      'Barramento: a ligação elétrica da emenda finalmente acontece. A causa era geométrica — num "T", o ramo sai perpendicular ao tronco, então o início de cada fio do ramo caía a dezenas de pixels do fio correspondente do tronco (muito além dos 6px de tolerância de emenda) e a ligação era simplesmente descartada. Agora o início de cada fio do ramo é projetado sobre o fio do tronco, e é ali que o nó de emenda entra.',
      'Barramento: os terminais internos agora nascem alinhados à grade. Os deslocamentos dos fios usavam meios-passos com quantidade par (±5, ±15… para passo 10), o que tirava todos eles da grade; passaram a ser múltiplos inteiros do passo.',
      'Barramento: a capa voltou a cobrir exatamente os fios depois de mudar a quantidade. Ela era sempre centrada no traçado original, mas inserir fios só de um lado desloca o feixe — agora a capa é medida e centrada nos fios de verdade.',
      'Barramento: segurando ALT, o cabeçalho passa a agir só sobre o RAMO sob o cursor — com quantidade de fios própria (pode ser diferente da do tronco) e um mini-menu "Ligações do ramo…" para escolher qual fio do ramo liga em qual fio do tronco (navegável por setas/Enter/Esc, além do mouse).',
      'Barramento: o hover agora identifica o que está sob o cursor — nome do barramento, se é tronco ou ramo, quantos fios tem e o lembrete do atalho ALT. A emenda continua sem desenhar nenhuma "bolinha" no ponto de junção.',
      'Barramento: as quebras dos fios internos numa emenda deixaram de ser presas à grade — é o que mantém a espessura do feixe constante quando a emenda é feita em ângulo.',
    ],
  },
  {
    version: '0.165',
    items: [
      'Barramento: a emenda agora faz a LIGAÇÃO ELÉTRICA de verdade — cada fio do trecho novo é ligado ao fio correspondente do trecho anterior (inserindo um nó nele, a mesma mecânica da ferramenta "Fio"), em vez de só encostar visualmente.',
      'Barramento: emendar não aumenta mais a quantidade de fios mostrada no cabeçalho. Os trechos de emenda passaram a ser marcados como continuação de um fio existente, e não como "mais um fio" — a conta agora usa só os fios principais.',
      'Barramento: a distância "Outro valor" passou a valer de fato ao inserir fios. Antes a posição dos fios existentes era suposta por fórmula (assumindo o espaçamento atual); agora é MEDIDA de verdade, então os novos encostam no passo pedido mesmo que o espaçamento tenha mudado depois da criação.',
      'Barramento: mover a capa agora move o feixe inteiro junto — os fios cobertos, os terminais das pontas e os nós deles. Antes só a capa deslizava e deixava tudo para trás, descoberto.',
    ],
  },
  {
    version: '0.164',
    items: [
      'Barramento: emendar/estender o barramento (clicando nele com a ferramenta Barramento, como se faz com o "Fio") agora cria também os FIOS de verdade do trecho novo, com a mesma quantidade e o mesmo espaçamento dos que já existem — antes só a capa amarela crescia, e o trecho novo aparecia vazio ao ser aberto. A emenda não desenha nenhuma "bolinha" no ponto: quem diz de qual barramento se trata é o hover.',
      'Barramento: nova opção "Distância" no cabeçalho — "Limite mínimo da grade" (o padrão, hoje 10px) ou "Outro valor", com um campo em px. Vale tanto ao criar o barramento quanto ao inserir/remover fios depois, então os fios adicionados ficam sempre com o mesmo espaçamento dos originais.',
      'Barramento: nova opção de preenchimento "Como se estivesse aberto" — a capa mostra os fios como se tivesse sido tirada, mas continua capturando o clique (ainda não dá para mexer no que está embaixo).',
    ],
  },
  {
    version: '0.163',
    items: [
      'Barramento: corrigido o fio SUMIR ao ser emendado com o barramento aberto — emendar divide o fio em duas metades, e as metades herdavam a marca de "pertence ao barramento" mas não a de "pode ser desenhado", então as duas simplesmente deixavam de aparecer.',
      'Barramento: a espessura do retângulo não muda mais ao emendar fios. Ela passou a ser definida SÓ pela quantidade de fios principais — antes vinha do total de fios membros, que cresce sozinho a cada emenda (um fio vira duas metades).',
      'Barramento: mudar a quantidade de fios pelo cabeçalho agora insere/remove fios DE VERDADE (com seus terminais). De 8 para 11 insere três; de 8 para 7 remove um. Nova opção "Mudanças" (abaixo/acima) escolhe de que lado do feixe eles entram e saem — os fios já existentes nunca são movidos.',
      'Barramento: novas opções de aparência no cabeçalho, no espírito da barra da ferramenta "Reta / Curva" do Paint.NET — cor; "Desenho" com três seletores (canto inicial, corpo e canto final: Plano, Seta, Seta preenchida, Arredondado; corpo sólido/tracejado/pontilhado); e "Preenchimento" (Cor sólida, Translúcido, Apenas contorno).',
      'Barramento: o ghost tracejado da ferramenta (o trecho que acompanha o cursor antes do clique) agora tem a mesma espessura do barramento que será criado.',
    ],
  },
  {
    version: '0.162',
    items: [
      'Interface: novo CABEÇALHO de tela inteira, com 30px de altura, fixo no topo. Os ícones de painel (HUD/DBG/MAPA) passaram a morar nele, à direita; os controles do barramento aparecem à esquerda quando há um barramento aberto.',
      'Barramento: desenhar um barramento com a ferramenta agora CRIA de verdade os N fios que a capa representa (N configurável, padrão 8) — fios paralelos ao traçado, espaçados pelo passo da grade, cada um com um componente "Terminal" de verdade em cada ponta. Ao dar duplo clique na capa, eles estão todos lá.',
      'Barramento: a prévia da ferramenta (inclusive o círculo que aparece assim que ela é selecionada) agora mostra a LARGURA REAL da capa que vai nascer, em vez de uma linha fina de espessura fixa.',
      'Barramento: a capa amarela agora cobre também os fios emendados aos fios de baixo — os barramentos passaram a ser desenhados sempre por último, então nenhum fio criado depois "atravessa" o amarelo.',
      'Barramento: corrigido o hover/destaque usando uma área mais estreita que a capa desenhada — agora usa a espessura real (nº de fios x espaçamento + margem).',
      'Barramento: o estado da capa (aberta/fechada) e a quantidade de fios agora sobrevivem a salvar e reabrir a sessão.',
      'Barramento: quantidade de fios editável direto no cabeçalho, com o barramento aberto.',
      'Limpeza: removida a antiga janela de "mini-grade" do barramento (openBusMiniEditorDialog), que já não era chamada por nada desde o redesenho — a própria grade de simulação é o editor do barramento agora.',
    ],
  },
  {
    version: '0.161',
    items: [
      'Barramento: REDESENHADO do zero conforme a especificação do usuário — o barramento agora é literalmente uma CAPA (faixa amarela opaca) desenhada por cima de fios de VERDADE, que continuam na grade, nas posições reais onde foram desenhados. A única coisa que a ferramenta faz é cobrir esses fios, de modo que não seja mais possível clicar neles.',
      'Barramento: duplo clique na capa amarela agora simplesmente TIRA a capa — os fios reaparecem na própria grade de simulação, clicáveis normalmente, com todas as ferramentas de sempre. Não existe mais nenhuma janela/mini-grade separada de "editor do barramento": a grade principal já É o editor. Nada mais na tela muda ao abrir (componentes sem relação com o barramento continuam exatamente onde estão).',
      'Barramento: novo botão "Fechar barramento" na barra superior, visível só enquanto houver algum barramento aberto — recoloca a capa amarela.',
      'Barramento: a largura da capa agora é calculada de verdade a partir da quantidade de fios — (nº de fios) x (espaçamento da grade, 10px por padrão) + margem para cobrir também os terminais das pontas. Um barramento de 20 ou 30 fios fica proporcionalmente mais largo.',
      'Barramento: removida toda a antiga parafernália interna de "vias sintéticas" (fios/nós fantasma criados só para a contabilidade elétrica, em posições sem significado). Nenhum fio é inventado pelo barramento — os fios são sempre os que a pessoa desenhou.',
    ],
  },
  {
    version: '0.160',
    items: [
      '3D (Inspecionar): corrigido o personagem ainda ficando preso ao pular perto do CANTO de uma caixa, com a colisão ligada — o teste de colisão inflava a caixa por "raio" em X e Z independentemente (cantos ainda quadrados), superestimando a área bloqueada bem na quina; agora usa a distância até o ponto mais próximo da caixa (retângulo com cantos arredondados de verdade — a forma correta da soma círculo+retângulo).',
      'Editor de componentes: o flip entre flash cards vizinhos agora dispara bem mais cedo durante o arrasto — o gatilho passou a testar o CENTRO do card sendo arrastado contra o vizinho, em vez do cursor cru (que dependia de onde dentro do card a alça foi agarrada).',
      'Editor de componentes: excluir um flash card agora preserva a posição de rolagem do painel Script (antes sempre voltava para o topo).',
      'Barramento: a ligação real (terminal → nó de emenda) agora sobrevive a salvar/reabrir a sessão como selecionável/deletável sozinha na grade principal (antes perdia essa marca depois de um save/load).',
      'Barramento (agrupado, "selecionar fios e montar"): corrigido um fio azul extra aparecendo entre o ponto de emenda e a ponta esquerda da via — o teste usava o TIPO das pontas do fio pra decidir o que esconder; agora usa a marca explícita da ligação de verdade, sem confundir com o fio interno de contabilidade elétrica.',
      'Barramento: corrigida a emenda de uma via AGRUPADA (fios de verdade) não aparecendo no editor do barramento na 1ª ligação feita a ela — a resolução da âncora exigia um nó, mas a ponta de uma via de verdade é um terminal de componente; agora resolve também nesse caso.',
    ],
  },
  {
    version: '0.159',
    items: [
      '3D (Inspecionar): corrigida a visão em 1ª pessoa aparecendo "tombada" para um dos lados quando a câmera tinha giro (yaw) e inclinação (pitch) ao mesmo tempo — a órbita e o Inspecionar precisam de convenções de rotação DIFERENTES (o Inspecionar é uma câmera de FPS sem "roll", que gira o corpo pelo yaw só DEPOIS de já ter inclinado a "cabeça" pelo pitch); agora um pulo parado fica sempre paralelo ao eixo Y do mundo, não importa a perspectiva.',
      'Editor de componentes: os botões "Cancelar"/"Salvar" da edição de código de um flash card agora são só ícones (✕ e ✓), com o texto aparecendo como dica ao passar o mouse.',
      'Editor de componentes: corrigido o retângulo tracejado do flash card, durante o arrasto, aparecendo às vezes como uma linha em vez de um retângulo — faltava impedir que o layout flexível encolhesse ele quando a lista de cards já precisava rolar (os cards de verdade já tinham essa proteção; o tracejado não).',
    ],
  },
  {
    version: '0.158',
    items: [
      '3D: corrigido o pivô/ponto de referência aparecendo desalinhado da câmera quando o ângulo tinha giro E inclinação ao mesmo tempo — a causa era a ordem das rotações usada para desfazer a transformação da câmera, que precisa ser o INVERSO exato da ordem usada para montá-la (rotações em eixos diferentes não comutam); afeta positivamente todo o desenho 3D nesses ângulos (caixas, arestas, texto), não só o pivô.',
      '3D (Inspecionar): corrigido o personagem ficando "preso no canto" de uma caixa ao descer dela andando, sem pular — a caixa da qual ele acabou de sair agora fica isenta de virar parede lateral durante toda a queda (não só no instante em que os pés cruzam a borda), até ele realmente pousar em outro lugar.',
      'Barramento: o fio (azul) que liga um terminal ao barramento, na grade principal, agora sempre desenha o traçado real feito pelo usuário (com todas as dobras), em vez de ser forçado numa linha reta/vertical — o teste de hover já estava certo, só o desenho que precisava seguir.',
      'Barramento: revisado e confirmado o editor do barramento com dois terminais ligados à mesma via em posições diferentes — cada ligação já nasce com seu próprio par nó/fio internos, então o editor mostra as duas corretamente, sem nenhuma aparecer "ligada em nada".',
      'Editor de componentes: revisado o tamanho do retângulo tracejado que substitui um flash card durante o arrasto — confirmado que já usa exatamente a mesma técnica da barra lateral (largura e altura medidas do card real antes de soltar, aplicadas ao tracejado), para todos os tipos de card (peça, lógica e código à mão).',
    ],
  },
  {
    version: '0.157',
    items: [
      '3D: subdividida a superfície onde o texto é "impresso" em um grid mais fino (em vez de só 2 triângulos), com cada vértice interno projetado com a perspectiva de verdade — reduz bastante o resíduo de distorção que ainda sobrava perto da diagonal em ângulos rasantes.',
      '3D: confirmado e documentado que o pivô, o ponto de referência (centro da tela) e o ponto de vista da câmera já ficam sempre alinhados na mesma reta, por construção da órbita — girar/aproximar move a câmera ao redor do pivô, que permanece fixo na tela.',
      '3D (Inspecionar): corrigido o pulo parar quando se aperta/solta uma tecla de movimento (W/A/S/D) enquanto o Espaço continua pressionado — o pulo agora é controlado por um estado "segurado" persistente, não depende mais do auto-repeat do teclado.',
      '3D (Inspecionar): quando a colisão com objetos está ligada, agora é possível pular em cima de uma caixa/componente e ficar de pé nela — novo campo "Teste 3D" no Menu 3D (o padrão, "Teste 2D", mantém o comportamento de sempre, mais barato).',
      'Barramento: a ligação (fio azul) entre um terminal e o barramento agora pode ser selecionada e excluída sozinha, na grade principal — apagar só o fio não apaga mais o terminal nem desmonta o barramento.',
      'Barramento: redesenhado o editor do barramento — as vias aparecem como linhas horizontais inteiras, cada ligação de verdade feita a uma via mostra um ponto na posição real onde foi ligada (não mais sempre na ponta esquerda), com um trajeto vertical até um terminal rotulado com o nome do componente/terminal de verdade.',
      'Editor de componentes: o retângulo tracejado que substitui um flash card durante o arrasto agora sempre nasce com o tamanho final do card (evita os cards vizinhos "pulando" de lugar assim que o arrasto começa); corrigido o campo de código não conseguir ser redimensionado manualmente ao entrar na edição de uma peça ainda não editada.',
      'Editor de componentes: os botões "Cancelar"/"Salvar" da edição de código de um flash card agora ficam empilhados, logo abaixo do "×" de excluir, com ícones em vez de texto.',
    ],
  },
  {
    version: '0.156',
    items: [
      '3D: corrigido o texto na superfície da caixa parecendo "flutuar"/se mover conforme o ângulo (mais notável no "Inspecionar") — trocado o mapeamento por 1 retângulo (exato só em 3 dos 4 cantos) por um mapeamento em 2 triângulos usando os 4 cantos projetados de verdade, bem mais fiel à perspectiva real.',
      'Magnetizador: corrigido encaixar em até 3 "saltos" visuais separados perto de outra janela — agora cada eixo só tem uma alteração por vez (a borda mais próxima vence). Também não gruda mais uma janela na outra (0px de distância): agora só ALINHA uma borda (esquerda/direita ou topo/base), preservando a distância entre as janelas.',
      'Editor de componentes: revertida a largura fixa em pixels do campo de edição de código de um flash card — a largura volta a acompanhar o tamanho do painel "Script" (mesmo mecanismo do card fora de edição), em vez de um valor travado.',
      'Barramento: corrigido um fio aparecendo sobreposto ao próprio traço grosso do barramento na grade principal — a ligação de um terminal ao barramento agora é sempre desenhada como uma única linha reta do terminal até o traço, sem expor nenhum nó/segmento interno usado só para a contabilidade elétrica.',
    ],
  },
  {
    version: '0.155',
    items: [
      '3D: o texto "impresso" na superfície de cima da caixa agora aparece SEMPRE (inclusive no "Inspecionar") — removido o teste de ângulo (backface) que fisicamente escondia o texto conforme a câmera girava; a legibilidade tem prioridade sobre o realismo aqui.',
      'Magnetizador: reduzida a margem de encaixe de 50px para 30px; corrigido encaixar janelas distantes entre si só por coincidirem numa borda (topo/base ou esquerda/direita) num único eixo — agora também exige proximidade/sobreposição no eixo perpendicular, então uma janela sozinha no meio da tela não "gruda" mais em outra do outro lado.',
      'Editor de componentes: o campo de edição de código de um flash card agora abre com altura calculada pelo próprio conteúdo (número de linhas), animando de 0 até o tamanho certo em vez de saltar instantaneamente; a largura do campo passou a ter um teto próprio, independente do tamanho atual do painel "Script".',
      'Editor de componentes: corrigido o flip por vezes mover DOIS vizinhos de uma vez (acontecia quando o cursor pulava direto para uma célula a mais de uma posição do card sendo arrastado) — agora cada jogada troca só o vizinho imediato, um de cada vez.',
      'Editor de componentes: o texto explicativo da edição inline de código, que antes se repetia dentro de cada flash card, agora aparece uma única vez no cabeçalho do painel "Script".',
      'Barramento: corrigido mais um caminho de fio "fantasma" — uma ligação real feita a uma via cujo nó-âncora interno tinha sido reposicionado pelo layout visual do editor do barramento podia desenhar, na grade principal, um traço indo até essa posição interna/abstrata; agora esse traço sempre encosta no ponto mais próximo do desenho de verdade do barramento.',
    ],
  },
  {
    version: '0.154',
    items: [
      '3D: novas opções no Menu 3D — "Mostrar nomes dos componentes" (liga/desliga por completo) e, como suboção dela, "Imprimir na superfície de cima da caixa" (o nome passa a ser desenhado colado na face de cima de cada caixa, seguindo a perspectiva, em vez de sempre como texto 2D plano na tela).',
      '3D: novo ponto de referência fixo no centro exato da tela (coordenadas de tela, não do mundo — aparece nos modos órbita e Inspecionar), opcional via "Mostrar ponto de referência no centro da tela" no Menu 3D.',
      '3D sólido: confirmado e documentado que o descarte de faces voltadas para trás já garante 1, 2 ou 3 faces visíveis por caixa/cubo (nunca 0, nunca mais que 3) — nenhuma mudança de comportamento necessária.',
      'Magnetizador: corrigida a janela do painel de desempenho, que tinha sua própria implementação de arrasto (não reaproveitava a função compartilhada) e por isso não respeitava o encaixe de 50px; a mesma correção agora estende o magnetizador (e "clicar traz para frente") também às janelas de Configurações, Editor de componentes e catálogo de componentes.',
    ],
  },
  {
    version: '0.153',
    items: [
      '3D "Inspecionar": cursor sem fim confirmado/documentado (mesma Pointer Lock API do arrasto de órbita); nova opção "Distância de renderização" no Menu 3D (corta componentes distantes para aliviar cenas grandes); legenda fixa no canto inferior esquerdo com todas as teclas (WASD, mouse, Espaço, Shift, Esc) enquanto o modo estiver ativo; segurar Shift agora anda mais rápido (2.2x); "Menu 3D..." agora tem movimentação livre (arraste pela barra de título, como qualquer outro painel).',
      '"Adicionar ao projeto existente": corrigido cursor mostrando o ícone de mão mesmo com "Selecionar" ativo (a barra de ferramentas não estava sendo re-sincronizada após a troca automática de ferramenta); o zoom/posição da câmera atual não é mais sobrescrito pela câmera salva no arquivo sendo mesclado.',
      'Configurações: "Apenas apresentar a notificação (não ativar sozinho)" agora fica desabilitada (com um pequeno recuo visual) sempre que "Ativar otimizações automaticamente com FPS baixo" estiver desligada — faz sentido só como suboção dela.',
      'Editor de componentes: corrigido o vizinho "pulando" entre a posição antiga e nova durante um arrasto lento de flash card (afetava principalmente arrastar peças pequenas perto de blocos de código maiores); flash cards de peça ganharam um "×" para excluir a peça de verdade (não só o card); a flag "código à mão" agora fica alinhada à direita, na mesma linha do título; a largura do card fica travada ao entrar no modo de edição inline.',
      'Barramento: corrigido fio desenhado do zero dentro do editor do barramento aparecer também (fantasma) na grade de simulação principal — vias novas criadas ali agora nascem marcadas como internas ao barramento, do mesmo jeito que as vias padrão.',
      'Interface: HUD/painel de depuração/minimapa/"Menu 3D..." agora só calculam a posição inicial (abaixo uns dos outros) UMA VEZ — ligar/desligar qualquer um deles pelo ícone da barra superior não move mais os outros sozinho; clicar em qualquer um desses painéis já traz ele para frente dos demais; arrastar um deles perto de uma borda da tela ou de outro painel (dentro de 50px) agora "magnetiza"/alinha automaticamente; novo registro documentado de todos os z-index do app no topo de style.css, para evitar sobreposições ao adicionar elementos novos no futuro.',
    ],
  },
  {
    version: '0.152',
    items: [
      'Linha (curva): corrigido de vez precisar "reabilitar" a interação a cada soltar do botão do mouse — cada arrasto de alça agora preserva a seleção real ao voltar sozinho para "Selecionar" (a causa era "Mover componente" desmarcando o objeto de verdade nesse retorno automático, não só no visual).',
      '3D: "Menu 3D..." movido para a barra lateral esquerda, junto com os outros botões do cabeçalho.',
      'Barramento: corrigido fio extra visível ao ligar terminais diretamente a um barramento solto (o barramento já representa essa ligação); duplo-clique agora centraliza a câmera na primeira vez que abre, preservando o zoom/posição que o usuário ajustar nas próximas vezes.',
      'Editor de componentes: edição do código de um flash card de peça agora acontece dentro do próprio card (ele se amplia), com a explicação movida para o rodapé e uma flag "código à mão" enquanto edita; arrastar QUALQUER flash card (peça/lógica/código) agora usa a mesma técnica da barra lateral, com flip em tempo real durante o arrasto e sem o cursor "piscando" entre seta e "negado".',
      '"Selecionar": corrigido clicar e arrastar numa área vazia da grade mover a câmera (isso agora é exclusivo da "Mão") — qualquer ferramenta que não seja a "Mão" nunca mais faz pan por engano.',
      'HUD: o botão "Configurar" da mensagem de FPS baixo agora mostra o mesmo ícone da opção correspondente nas Configurações.',
      'Configurações: novo botão "Reverter otimizações", que aparece só quando a otimização automática por FPS baixo estiver ativa e já tiver alterado alguma coisa — clicar retrocede tudo na hora, sem esperar o FPS se recuperar sozinho.',
      '3D "Inspecionar": agora inicia com a perspectiva atual da câmera orbital (caindo até o chão se ela estiver mais alta), preservando a perspectiva do Inspecionar entre entradas/saídas enquanto a câmera não mudar — nova opção no Menu 3D ("Iniciar inspeção com a perspectiva da câmera").',
    ],
  },
  {
    version: '0.151',
    items: [
      '"Adicionar ao projeto existente": corrigido barramentos recém-adicionados não nascerem selecionados junto com o resto (ficavam de fora da seleção múltipla).',
      'Linha (curva): corrigido precisar de um "clique de aquecimento" antes de conseguir arrastar as alças de controle — acontecia logo após inserir a linha e toda vez que trocava de ferramenta e voltava para "Selecionar" (a seleção agora sobrevive à troca de ferramenta, como já acontecia com fio/nó).',
      'Modo 3D: "Menu 3D..." reposicionado para não ficar mais escondido atrás do HUD/painel de desempenho/minimapa (bug de contexto de empilhamento do CSS, corrigido de vez).',
      'Barramento: corrigido terminais de componentes "virarem" nós visualmente ao criar um barramento na grade principal; hover agora também destaca derivações ("branches") recém-inseridas.',
      'Segundo editor ("Redimensionar caixa"): clicar e arrastar em cima do corpo da caixa (fora das alças) agora MOVE a caixa inteira, em vez de não fazer nada.',
      'Editor de componentes: flash card de peça — clicar fora do ícone/título mostra cursor de seta; duplo-clique ali abre um mini-editor de código do desenho daquela peça (peças com desenho próprio: retângulo/reta/elipse/texto/terminal/fonte) — editar converte o card em "código escrito à mão".',
      'Otimização automática por FPS baixo: a mensagem vermelha/verde no próprio HUD agora tem um botão embutido ("Configurar") que leva direto às Configurações, além do botão que já existia na notificação.',
      'Configurações e flash cards de código do 2º editor: arrastar para reordenar agora usa a MESMA técnica da barra lateral de ferramentas (fantasma seguindo o cursor + placeholder), só que numa pilha vertical (1 coluna) em vez da grade 2 colunas da barra.',
      'Modo 3D "Inspecionar": corrigido os sentidos do mouse look (esquerda/direita e cima/baixo estavam invertidos).',
    ],
  },
  {
    version: '0.150',
    items: [
      'Modo 3D: novo botão "Inspecionar" no cabeçalho — modo primeira pessoa de verdade: mouse olha em volta continuamente (sem precisar segurar botão), WASD anda, Espaço pula (com gravidade), grade de referência 16x16 no nível do chão, e Esc sai mostrando um aviso na tela e restaurando exatamente a câmera orbital de antes (posição/rotação/zoom/ortográfico).',
      'Modo 3D ("Menu 3D..."): nova opção "Inspecionar: colisão com objetos" (desligada por padrão) — liga a colisão do "personagem" com as caixas dos componentes (desliga = atravessa tudo, útil pra só passear pela cena).',
      'Modo 3D: confirmado (e reforçado com comentários no código) que o ponto-pivô da câmera orbital já é matematicamente fixo no centro exato da tela em qualquer ângulo/zoom, por construção.',
    ],
  },
  {
    version: '0.149',
    items: [
      'Editor de componentes (aba "Script"): redesenho completo dos flash cards — em vez de um único card "Gerado pelas peças" representando tudo junto, agora CADA peça (terminal, contato, resistor, diodo, porta lógica, fonte, temporizador, retângulo, reta, elipse, texto) ganha seu próprio flash card, com ícone igual ao do botão correspondente na barra de ferramentas.',
      'Editor de componentes: um novo flash card aparece sozinho, logo abaixo do último, assim que uma peça nova é inserida na grade do editor (e some sozinho se a peça for apagada com a Borracha).',
      'Editor de componentes: a ORDEM dos flash cards de peça agora controla a ordem de desenho de verdade na grade principal (retângulo/reta/elipse/texto/terminal/fonte) — arrastar um card para cima ou para baixo muda o que fica desenhado por cima do quê; a ordem é salva junto do componente e restaurada ao reabrir.',
      'Editor de componentes: cada flash card de peça mostra um valor ao vivo (posição, resistência, etc.) que se atualiza sozinho enquanto a peça é arrastada/editada na grade, sem precisar reabrir o painel.',
    ],
  },
  {
    version: '0.148',
    items: [
      'Modos de visualização: botão "Alternar sólido/malha" movido para o lado ESQUERDO do cabeçalho no modo 3D; o mesmo botão agora também existe no "Diagrama de blocos" (ao lado de "Montar componente"), alternando entre caixas preenchidas (padrão, comportamento de sempre) e só contorno.',
      'Editor de barramento (mini-grade): linhas horizontais das vias 3x mais compridas.',
      'Barramento: terminais nas extremidades dos fios agora aparecem de fato — tanto no editor (mini-grade, com o mesmo anel VERDE usado pelos terminais de verdade, em vez de pontinhos azuis fáceis de confundir com nós comuns) quanto na grade principal (ligações reais feitas diretamente ao traço do barramento, antes sem nenhum marcador visível).',
      'Barramento: "continuar um barramento existente" agora funciona clicando em QUALQUER ponto do traço (não só nas duas pontas) — clicar no meio começa uma nova derivação ("branch") ancorada exatamente ali, como uma emenda de fio de verdade.',
      'Barramento: corrigido fios ligados a ele sumindo ao aproximar o zoom em cima de um terminal distante do traço grosso (o cálculo de "está fora da tela" do barramento não considerava essas pontas).',
      'Barramento: corrigido desmontar um barramento removendo de vez os fios ocultos de ligação/emenda — agora eles só deixam de ficar escondidos (viram fios normais, visíveis), preservando a ligação elétrica exatamente como estava, com os fios reaparecendo desenhados.',
      'Segundo editor ("Montar componente"): duas opções novas no cabeçalho — "Redimensionar proporcionalmente" (arrastar um canto mantém a proporção largura/altura) e "Alinhar ao centro" (traz de volta, como opção, o redimensionamento antigo sempre centrado — desligada por padrão, mantendo o comportamento atual de ancorar no lado oposto).',
      'HUD (FPS/zoom/componentes etc.): corrigido ficar escondido atrás dos modos de visualização (Placa/3D/Diagrama de blocos) e do segundo editor/mini-editor do barramento — faltava um "z-index" para ficar por cima desses overlays.',
      '"Adicionar ao projeto existente": confirmado que os itens recém-carregados já entram multi-selecionados (só os que acabaram de entrar em cena), prontos para mover em grupo.',
    ],
  },
  {
    version: '0.147',
    items: [
      'Editor de componentes: removido o botão "JSON" da aba de script (a edição direta do JSON continua existindo internamente, só não é mais acessível pela interface).',
      '"Fio": corrigido não conseguir fechar um laço nele mesmo — desenhar quebras formando um "quadrado" e voltar a clicar no ponto/terminal inicial agora emenda o fio com ele mesmo, em vez de só cancelar o desenho.',
      '"Linha (curva)": os 4 pontos de controle agora se destacam (anel colorido, tamanho maior) ao passar o cursor por cima, indicando que estão prontos para interação; corrigida uma dessincronização da ferramenta "Mover componente" ao ser ativada diretamente pela barra (sem passar por "Selecionar" primeiro), que podia deixar o arrasto dos pontos de controle sem efeito.',
    ],
  },
  {
    version: '0.146',
    items: [
      'Modo de visualização 3D: novo "Menu 3D..." no cabeçalho (mesmo visual do painel "Depuração de desempenho"), com a opção "Mostrar pivô" (liga/desliga o desenho da mira do ponto-pivô); o nome/título de cada caixa também passou a ser desenhado de verdade no modo 3D (antes só existia o dado, nunca era desenhado na tela).',
      'Segundo editor ("Montar componente"): ícone da ferramenta "Terminal" agora tem a MESMA forma do terminal verde de sempre (círculo com anel colorido) — só que azul, preservando a cor já usada neste editor.',
      'Segundo editor: corrigido redimensionar a caixa sempre esticando os dois lados a partir do centro — agora, ao arrastar um canto ou borda, só aquele lado se move em relação à grade; o lado/canto OPOSTO permanece parado, como esperado.',
    ],
  },
  {
    version: '0.145',
    items: [
      'Editor de barramento (duplo-clique): as vias agora se apresentam HORIZONTALMENTE por padrão (antes, verticalmente) — terminal da via à esquerda, terminal externo à direita.',
      'Editor de barramento: terminais de toda via/fio membro agora SEMPRE aparecem (nova camada desenhada por cima de tudo, garantida, em vez de depender só do desenho individual de cada nó).',
      'Editor de barramento: botão "Fechar" renomeado para "Concluir".',
      'Barramento: quando 2+ ligações são feitas na MESMA via, cada uma agora ganha um ponto de emenda distinto, disposto verticalmente a partir do traço da via — antes, todas convergiam visualmente no mesmo ponto.',
      'Barramento: agora dá para mover as "quebras" do traço PRINCIPAL do barramento individualmente (clicar e arrastar um vértice do traço), do mesmo jeito que já era possível no "Fio".',
      'Barramento: nova forma de "continuar" um traçado já existente — com a ferramenta "Barramento" selecionada, clicar num barramento já desenhado na grade agora começa a estender o traçado dele a partir da ponta mais próxima do clique (antes, sempre abria o diálogo de detalhes).',
      'Barramento: corrigida espessura visual aparentemente inconsistente entre barramentos diferentes com o mesmo valor configurado (variação de antialiasing por posicionamento subpixel) — espessura e posição do traço agora arredondadas ao pixel inteiro mais próximo.',
    ],
  },
  {
    version: '0.144',
    items: [
      'Configurações: corrigido texto de subgrupo e campos desabilitados usando "opacity" para ficarem mais apagados — isso forçava o navegador a compor esses elementos numa camada de GPU separada, que atrasava um quadro durante rolagem rápida (por isso "alguns textos se moviam mais rápido que outros"); agora usam cor sólida, junto com o resto da tela.',
      'Corrigido: os testes de "o mouse está em cima de quê" (hover/realce/clique) continuavam rodando sobre a grade de simulação mesmo com o cursor em cima de um botão ou janela da interface (que fica visualmente por cima da grade, mas não faz parte dela) — agora é sempre um OU outro: o que estiver "por baixo" não recebe mais o toque do cursor.',
      'Componente montado ("Montar componente"): título configurável (menu "Título da caixa...") agora também aparece centralizado nos modos de visualização Placa, 3D e Diagrama de blocos, não só no 2D normal.',
      'Componente montado: quando nenhum título foi definido (ou foi deixado vazio), a caixa mostra um nome padrão incremental (ex.: "Componente agrupado 2"), igual ao de qualquer outro componente — antes não aparecia nome nenhum nesse caso. Esse número agora é fixado na criação da caixa e persistido na sessão salva, então não muda de uma abertura para outra.',
      'Modo de visualização 3D: o nome/título de cada caixa agora é desenhado por cima dela (antes só existia o dado internamente, sem nunca ser desenhado na tela).',
    ],
  },
  {
    version: '0.143',
    items: [
      'Barramento: fio membro de verdade (agrupado a partir de "agrupar fios existentes") não fica mais com o traçado original desenhado por conta própria — ele "se transforma" no barramento: o que permanece visível são os dois terminais originais e um traço SÓLIDO (não mais tracejado) ligando CADA um deles ao traço grosso do barramento.',
      'Barramento: corrigido o mini-editor (duplo-clique) não mostrar os terminais de fios membros ligados a componentes reais — só o traçado do fio aparecia antes.',
      'Barramento: corrigido bug em que os fios ocultos de encadeamento de ligações reais (conectores internos) eram incorretamente misturados na lista de vias a cada sincronização do mini-editor, fazendo fios parecerem "ligados em outro lugar" depois de fechar o editor.',
      'Barramento: botão "Detalhes..." do mini-editor agora aparece na hora (antes só ficava visível depois de fechar o editor — diálogo nascia atrás dele, por causa do z-index).',
      'Modo de visualização 3D: novo ponto-pivô (mira) sempre no centro da câmera orbital, com distância inicial de 2x a largura do canvas.',
      'Segundo editor ("Montar componente"): ícone da ferramenta "Terminal" trocado de verde para azul (mesmo estilo já usado em "Redimensionar caixa"/"Mover terminal (borda)"); redimensionar a caixa por uma alça de BORDA (não canto) agora muda só aquele eixo, permitindo formas não quadradas/não proporcionais (antes a caixa sempre mudava largura E altura juntas, mesmo arrastando só uma borda) — persistido na sessão salva.',
    ],
  },
  {
    version: '0.142',
    items: [
      'Configurações: cada seção agora mostra uma faixa de botões 30x30, um por opção da seção (entre o subtítulo e a linha fina) — clicar num botão rola até aquela opção e a destaca, reaproveitando o mesmo ícone já usado nos indicadores do HUD quando existe um, ou um ícone genérico quando a opção não tinha nenhum próprio.',
      'Configurações: opções das seções "Desempenho" e "Desempenho avançado" ganharam subcabeçalhos por função (ex.: "Qualidade de desenho", "Redesenho sob demanda", "Simulação", "Buffer de zoom (pan)", "Circuito e desenho em lote", "Cache e resolução", "Índice espacial", "Formas e memória", "Depuração e textos") — agrupamento só visual, nenhuma opção mudou de comportamento ou de seção.',
    ],
  },
  {
    version: '0.141',
    items: [
      'Editor de barramento: reconstruído do zero como uma mini-grade DE VERDADE (nova instância do motor, exclusiva para o barramento) — Mão/Selecionar/Mover/Fio/Terminal, exatamente iguais à grade de simulação principal; cada via é literalmente um fio com 2 terminais, com todas as interações de sempre (mover, Ctrl+clique multi-seleção, excluir). Não existe mais um passo de "Salvar" à parte: qualquer edição já vale na hora.',
      'Barramento: fios membros de verdade (agrupados a partir de "agrupar fios existentes") agora mostram um fio-guia fino ligando o traço grosso do barramento até a ponta mais próxima de cada um — antes ficavam visíveis, mas sem nenhuma pista visual de que estavam de fato ligados ao barramento.',
      'Modos de visualização (Placa/3D/Diagrama de blocos): a posição da câmera e o zoom agora são preservados por modo — trocar de modo e voltar depois mantém exatamente onde a câmera tinha ficado.',
      'Painel de depuração de desempenho: nova linha "Itens selecionados", contando tudo que está marcado na grade, mesmo fora da área visível da câmera.',
      'Configurações: cada seção ganhou um subtítulo explicativo e uma linha fina colorida separando o título do conteúdo; "Otimizar projetos simples" foi movida para a seção "Desempenho avançado" (não é um gatilho, ficava perto demais dos gatilhos); arrastar uma seção para reordenar agora anima (flip) as outras em tempo real, não só ao soltar; o título "Configurações" virou a alça de arrastar a janela (removido o "pixel" de pontinhos do canto).',
    ],
  },
  {
    version: '0.140',
    items: [
      'Diagrama de blocos: corrigido o cabeçalho (com Mãozinha/Selecionar/Mover/etc.) aparecendo ATRÁS dos botões HUD/DBG/MAPA/DBGC — agora fica sempre por cima.',
      'Diagrama de blocos: a multi-seleção por clique agora usa Ctrl (ou Cmd), não mais Shift — mesmo padrão da grade principal.',
      'Diagrama de blocos: nova opção "Alinhar à grade" para a ferramenta "Mover" (Configurações → Diagrama de blocos) — desligada por padrão; ligada, encaixa cada caixa arrastada na mesma grade da simulação principal.',
      'Minimapa: reposicionado para iniciar logo abaixo do painel de depuração de desempenho, no lado direito da tela (antes nascia no canto inferior esquerdo) — continua se colando ali dinamicamente enquanto não for arrastado à mão.',
      'Barramento: corrigido o nome padrão de um barramento "desenhado livre" — mostrava sempre "Barramento (0 fios)", mesmo já nascendo com a quantidade padrão de vias (ex.: 8); agora reflete a quantidade real.',
      'Barramento (mini-grade do editor): corrigido o zoom (roda do mouse) para ficar ancorado no cursor, em vez de sempre centralizado no meio da mapinha.',
      'Barramento (mini-grade do editor): enquanto esta janela estiver aberta, a grade de simulação principal para de responder a mouse/teclado (ex.: Delete não apaga mais nada que estivesse selecionado atrás dela) — reaproveita o mesmo mecanismo de suspensão já usado pelo editor de "Montar componente".',
    ],
  },
  {
    version: '0.139',
    items: [
      'Barramento (mini-grade do editor): removida a antiga seleção "retangular" (largura ocupando a mini-grade toda) usada para "Remover fio selecionado" — agora seleciona-se SÓ NO TERMINAL (bolinha), igual a um nó de verdade na grade de simulação, com Ctrl+clique escolhendo vários de uma vez. Excluir terminal(is) selecionado(s) remove a(s) via(s) correspondente(s) do barramento (ex.: 8 vias → 7).',
      'Barramento (mini-grade): novo botão "Desenhar fio novo" — adiciona mais uma via ao barramento (fica pendente, em verde, até "Salvar"; Ctrl+Z desfaz depois se precisar).',
      'Barramento: ao montar um barramento a partir de fios já existentes, os fios membros de verdade agora continuam aparecendo desenhados normalmente (por baixo/ao lado do traço grosso) — antes simplesmente desapareciam da grade, sem nenhuma pista visual de que ainda estavam ligados.',
      'Grade: fios pegos pela seleção retangular (marquee) agora ficam destacados de verdade (branco), igual a qualquer outro item selecionado — antes entravam na seleção múltipla "por baixo dos panos" (dava pra mover/excluir em grupo) mas nunca apareciam destacados.',
      'Grade: Ctrl+clique (ou Shift+clique) num fio agora soma/tira ele da seleção múltipla, item a item — mesmo padrão que já existia para nó, barramento e componente; antes só funcionava por seleção retangular.',
      'Painel de "Configurações" respondido: os gatilhos individuais de "Redesenhar sob demanda" (ex.: "mover o mouse") realmente funcionam — o efeito só não fica perceptível sozinho porque outros gatilhos combinados (hover, encaixar na grade, cursor sobre a interface) continuam disparando redesenho em cenários comuns de teste (mouse sobre um componente, ou com uma ferramenta de desenho ativa). Nenhum bug encontrado nessa checagem.',
      'Padronizado o tamanho do "×" de fechar do HUD, painel de depuração de desempenho e minimapa — os três usavam a mesma caixa, mas o glifo variava de tamanho por herdar a fonte de cada janela; agora fixo em 12px nos três.',
    ],
  },
  {
    version: '0.138',
    items: [
      'Barramento: agora dá para mover o barramento inteiro (arrastar pelo traço), igual a qualquer outro componente — clique e segure para arrastar (clique rápido só seleciona); as vias que já tinham fios reais ligados se movem junto, mantendo os pontos de conexão exatamente onde foram feitos.',
      'Configurações: corrigido o reordenamento das seções (flash cards) — a setinha de recolher (que mora dentro do cabeçalho) e o conteúdo da seção agora animam JUNTOS durante o "flip"; antes só o cabeçalho tinha a animação e o conteúdo pulava direto para o lugar novo, dando a impressão de que a setinha se movia antes do resto.',
      '"Redesenhar sob demanda" agora também funciona nos modos de visualização Placa, 3D e Diagrama de blocos — antes só a grade 2D normal respeitava essa opção; os outros 3 modos desenhavam sem parar, a todo quadro, mesmo com a opção ligada e nada acontecendo na tela.',
      'Diagrama de blocos: agora tem sua própria barrinha de ferramentas no cabeçalho — Mãozinha, Selecionar, Mover, Desfazer, Refazer, Histórico, Configurações e "Ativar simulação" (as únicas ferramentas que fazem sentido nesta visualização). "Mover" permite arrastar uma caixa selecionada para reposicionar o componente DE VERDADE na grade, sem precisar voltar ao modo 2D.',
      'Diagrama de blocos: a "animação" deste modo (por enquanto) é a ativação das linhas que ligam as caixas — ficam verdes enquanto a simulação estiver rodando e houver tensão de verdade passando por aquela ligação. Nova opção em Configurações → "Diagrama de blocos" para ligar/desligar.',
    ],
  },
  {
    version: '0.137',
    items: [
      'Botões "×" de fechar (segundo editor, HUD, notificações, apresentação): adicionado "appearance: none" em todos, para evitar resquício do desenho padrão do navegador em cima do estilo customizado.',
      'Janela de Configurações agora sempre aparece na FRENTE das barras lateral/inferior/superior (z-index próprio, bem mais alto que qualquer barra).',
      'Notificações de FPS baixo/FPS recuperado (auto-otimização) ganharam um botão "Abrir configuração" que leva direto à opção correspondente, igual às demais notificações desse tipo.',
      'Novo gatilho de "Redesenhar sob demanda": "Gatilho: cursor sobre a interface (barras/janelas)" — mover/interagir o cursor sobre a barra lateral, inferior, superior, ou qualquer janela flutuante (Configurações, HUD, etc.) forçava redesenho da grade sem necessidade; agora é um gatilho próprio, configurável, ligado por padrão (mesmo comportamento de sempre) mas desligável separadamente.',
    ],
  },
  {
    version: '0.136',
    items: [
      'Barramento: destaque de seleção agora é um halo branco bem visível ao redor do traço grosso (antes era só uma linha branca fina em cima, quase imperceptível) — corrige "ao selecionar, não fica destacado".',
      'Barramento: redesenhado com um número FIXO de "vias" internas (padrão 8, configurável na própria janela do barramento, em "Quantidade de vias de um novo barramento" — só afeta barramentos criados depois de salvar) — ligar um fio novo nunca mais cria/divide fios internos; só pergunta em qual via conectar, reaproveitando-a sempre. O desenho do fio novo agora também permanece exatamente onde foi clicado no traço do barramento (antes "pulava" para o meio do fio interno escolhido).',
      'Barramento: removida a opção "Adicionar fio existente" da mapinha do editor — incompatível com o novo modelo de vias fixas.',
      'Barramento/desenho livre: corrigido Shift não restringir a horizontal/vertical/diagonal (a ferramenta "Barramento" nunca lia o estado do Shift em nenhum lugar — agora usa a mesma restrição de 45° do "Fio").',
      'Novo atalho Ctrl+A: seleciona todos os componentes/nós/barramentos da grade principal, sem disparar a seleção de texto nativa do navegador nos botões da interface (barras lateral/inferior/superior).',
    ],
  },
  {
    version: '0.135',
    items: [
      'Barramento: agora é selecionável pelo retângulo de seleção (marquee) e por clique direto no traço, e pode ser excluído (tecla Delete ou menu "Excluir") como qualquer componente — a exclusão devolve os fios membros ao normal (visíveis/clicáveis de novo) em vez de deixá-los escondidos para sempre.',
      'Barramento: duplo-clique abre o editor de fios não importa qual ferramenta esteja ativa no momento (antes só funcionava com "Selecionar"/"Mover"/"Barramento" selecionadas).',
      'Barramento: a "mapinha" no topo da janela do editor de fios agora é uma mini-grade de verdade (canvas com pan/zoom/seleção por clique) — uma linha por fio membro, com um terminal em cada ponta e o rótulo no meio — em vez dos cartões arrastáveis de antes.',
    ],
  },
  {
    version: '0.134',
    items: [
      'Roteamento automático de fios ("Organizar traçado de fios"): quando o cotovelo em ângulo reto da orientação natural não consegue escapar de ficar em cima de outro fio já existente, agora também tenta a orientação OPOSTA (H-V-H ↔ V-H-V) antes de desistir e cortar na diagonal — mais chance de evitar sobreposição sem deixar de ser ortogonal.',
      'Benchmark "desenho direto vs minibuffer": os níveis de zoom testados agora cobrem a faixa INTEIRA que a roda do mouse alcança na grade principal (0.1x a 10x), não só um punhado de valores no meio. Além disso, roda em LOTES (um nível de zoom por vez, com a tabela de resultados sendo preenchida progressivamente) em vez de travar a aba inteira até o fim de todos os testes.',
    ],
  },
  {
    version: '0.133',
    items: [
      'Segundo editor ("Montar componente"), ferramenta "Redimensionar caixa": agora dá para agarrar qualquer um dos 4 cantos OU dos 4 pontos médios das bordas para mudar o tamanho (antes só funcionava no canto inferior-direito). Segurando Shift durante o arraste, o tamanho encaixa na grade em vez de ficar livre.',
      'Segundo editor: botão "Terminal" renomeado para "Terminal (liga-se ao pino externo)" — mais claro sobre o que a ferramenta faz. Passando o cursor sobre um terminal/nó (anel verde) na grade aninhada, aparece uma dica de texto: "ligar ao pino externo" se ainda não exposto, ou "desligar do pino externo" se já estiver.',
    ],
  },
  {
    version: '0.132',
    items: [
      'Modos "Placa" e "Diagrama de blocos": corrigido o zoom da roda do mouse para ficar centrado no CURSOR (antes crescia/encolhia sempre a partir do centro da tela, não de onde o mouse estava).',
      'Diagrama de blocos: agora dá para clicar numa caixa para selecioná-la (Shift+clique escolhe várias) e usar o novo botão "Montar componente" no cabeçalho para agrupá-las numa única caixa — a mesma função de "Montar componente" já usada na grade 2D normal, só que disparada direto do diagrama.',
      'Componente montado ("Montar componente"): novo item "Título da caixa..." no menu de botão direito — define um texto que aparece bem no centro do desenho da caixa colapsada, com tamanho de fonte configurável; é salvo/restaurado junto com a sessão.',
    ],
  },
  {
    version: '0.131',
    items: [
      'Modo de visualização 3D: o giro (arrastar segurando o botão do meio) agora troca ao vivo para "deslocar" (Shift) ou "aproximar/afastar" (Ctrl) assim que a tecla é pressionada/solta durante o próprio arraste — antes o modo ficava travado no que valia no instante do clique inicial, igual no Blender.',
      'Modo de visualização 3D: habilitado o "cursor sem fim" durante o arraste (via Pointer Lock do navegador) — o cursor do sistema não fica mais preso nas bordas da tela ao girar/deslocar/aproximar, continua "andando" infinitamente como no Blender.',
      'Modo de visualização 3D (sólido): corrigido um bug em que, de certos ângulos, dava para ver através de uma face sólida as faces internas da caixa (a ordem de desenho não descartava as faces voltadas para dentro) — agora usa descarte de faces traseiras (backface culling) de verdade antes de desenhar.',
      'Modo de visualização 3D: corrigido o botão "Alternar sólido/malha" ficando escondido atrás da barra superior em janelas mais estreitas — o cabeçalho agora quebra em 2 linhas quando necessário (flex-wrap) e a área do desenho sempre começa exatamente onde o cabeçalho de verdade termina, medindo a altura real dele em vez de usar um valor fixo.',
    ],
  },
  {
    version: '0.130',
    items: [
      'Configurações: o checkbox do "Modo simplificado" só aparece quando o modo simplificado está de fato ligado — fora dele, volta a mostrar só o "Sim"/"Não" de sempre (antes os dois apareciam juntos fora do modo simplificado).',
      'Novo ícone "DBGC" na barra superior de 30x30 (a mesma do HUD/painel de depuração/minimapa): abre o Depurador de circuito direto, sem precisar entrar em Configurações primeiro.',
    ],
  },
  {
    version: '0.129',
    items: [
      'Novo botão "Adicionar ao projeto existente" (ao lado de "Abrir sessão"/"Salvar sessão"): em vez de substituir a grade, soma o conteúdo do arquivo escolhido numa região livre à direita de tudo que já existe — e já troca para a ferramenta "Mover" com todo o conteúdo recém-adicionado selecionado, pronto para reposicionar.',
    ],
  },
  {
    version: '0.128',
    items: [
      'Barramento: duplo-clique agora abre a mini-grade de fios DIRETO, sem precisar marcar nenhum checkbox antes. O formulário de nome/cor/espessura/desmontar de sempre continua existindo, agora atrás de um botão "Detalhes do barramento..." dentro da própria mini-grade.',
      'Barramento: cada cartão ganhou um terminal de verdade no rodapé — clicar nele move a câmera da grade de simulação até aquele fio com um movimento suave (antes era um pulo instantâneo, atrás de um botão de texto "Câmera"). A faixa de cartões agora tem fundo pontilhado e pode ser arrastada pelo vazio (clica e arrasta), como uma mini grade de simulação de verdade.',
    ],
  },
  {
    version: '0.127',
    items: [
      'Configurações (aba "Opções"): novo "Modo simplificado" — as opções sim/não passam de "rótulo em cima, seleção embaixo" para "checkbox de verdade à esquerda, rótulo à direita" (mais rápido de ver o que está ligado/desligado de relance); as opções que não são sim/não (ex.: "Perfil de desempenho", campos numéricos/de cor) ficam compactas, lado a lado com o rótulo, na mesma linha. Vem LIGADO por padrão; um botão no topo da aba alterna para o modo detalhado de sempre e volta, lembrado entre aberturas.',
    ],
  },
  {
    version: '0.126',
    items: [
      'Configurações: a primeira seção (as opções gerais do topo, que não tinha título nenhum) agora também recolhe/expande e pode ser reordenada — ganhou o título "Geral" só para isso, do mesmo jeito que as três seções de baixo. Total de quatro seções reordenáveis, todas em uma coluna só.',
      'Configurações: a alça de arrastar (o "gradeado de pontos", mesmo desenho usado no HUD/painéis flutuantes) agora é um elemento próprio no fim de cada título de seção — não o título inteiro — para não confundir clicar (recolher/expandir) com arrastar (reordenar). Reordenar agora também tem o mesmo efeito de "flip" (animação suave) usado nos flash cards do editor de componentes/barramento.',
    ],
  },
  {
    version: '0.125',
    items: [
      'Modo de visualização "3D": navegação reformulada para seguir o Blender de verdade (pesquisado especificamente para isso). Arrastar sozinho (botão esquerdo ou do meio) gira a câmera em torno do alvo; Shift+arrastar move o alvo (pan); Ctrl+arrastar aproxima/afasta (dolly); a roda do mouse continua fazendo zoom. Numpad 1/3/7 (+ Ctrl para o lado oposto) pulam direto para as vistas de frente/trás, direita/esquerda e topo/baixo; Numpad 4/6/8/2 giram em passos de 15°; Numpad 5 alterna entre perspectiva e uma projeção "ortográfica" de verdade (mesma escala pra cena inteira, sem objetos mais perto parecerem maiores); Numpad "." enquadra tudo que existe na grade automaticamente.',
    ],
  },
  {
    version: '0.124',
    items: [
      'HUD, painel de depuração de desempenho e minimapa: os três agora são "janelas" de verdade — clicar/arrastar em cima de qualquer um deles não afeta mais a grade de simulação por baixo (antes, arrastar "por cima" movia a grade junto). O antigo "pontinho" pequeno para arrastar foi substituído por uma barra de título inteira no topo de cada janela (clica em qualquer ponto dela, arrasta e solta) — o gradeado de pontos usado antes fica guardado para uma funcionalidade futura.',
      'As três janelas ganharam um "x" na barra de título para fechar. Uma nova barra de ícones 30x30 apareceu no canto superior direito da tela (um ícone "HUD", um "DBG" e um "MAPA", lado a lado) — clicar em um ícone liga/desliga a janela correspondente; fechar pelo "x" ou pelo ícone dá no mesmo (ligado a appSettings.showHud/showPerfDebugOverlay/showMinimap). Nova opção "Mostrar HUD" nas Configurações, igual à já existente "Mostrar minimapa".',
    ],
  },
  {
    version: '0.123',
    items: [
      'Editor de componentes: removido o botão "Lógica" (painel separado) — a lógica do componente (Regras/Script que decidem ligações dinâmicas, ex.: bobina de relé) virou só mais um "flash card" dentro do painel "Script", editável por duplo-clique.',
      'Editor de componentes: a aba "Script" não é mais dividida em "gerado (só leitura)" em cima / "escrito à mão" embaixo — agora é um fluxo único de "flash cards" (o card gerado automaticamente pelas peças, e o card de Lógica) intercalados livremente com blocos de código escrito à mão, todos reposicionáveis por arrastar-e-soltar (com efeito de "flip" ao trocar de posição). Duplo-clique no card gerado ou no de Lógica abre um mini-editor; o botão "↻ Gerar novamente" descongela o card gerado depois de editado à mão.',
    ],
  },
  {
    version: '0.122',
    items: [
      'Novo "Perfil de funções" (Configurações, botão "Ver perfil de funções"): lista TODAS as funções do projeto, descobertas automaticamente por diferença com um instantâneo do escopo global capturado antes de qualquer script nosso carregar (nada mantido à mão — nunca fica desatualizado à medida que o projeto cresce), agrupadas por assunto (Barramento, Fios e nós, Sessão, Configurações, Motor/render, etc.) num "submenu" recolhível por grupo. Quem já está sendo medida de verdade pelo "Modo de depuração" (PerfProfiler) ganha uma etiqueta verde com o tempo médio por quadro; as demais aparecem marcadas como "não monitorada". Implementado em function-profile.js, módulo isolado à parte.',
    ],
  },
  {
    version: '0.121',
    items: [
      'Nova barra inferior de "Modos de visualização" (estilo alternador de modo do Blender), com 4 opções: "2D" (o normal, de sempre), "Placa" (visual estilo placa de circuito impresso — fundo verde FR4, trilhas de cobre, pads e serigrafia branca), "3D" (cada componente vira uma caixa extrudada; câmera orbital controlada por arrastar/roda do mouse; botão para alternar entre malha/contornos e sólido com faces sombreadas) e "Diagrama de blocos" (cada componente vira uma caixa rotulada, ligada por linhas conforme a ligação elétrica real, ignorando o desenho esquemático). O modo 3D usa só matemática pura (rotação/projeção/recorte no plano próximo), sem nenhuma biblioteca nem link externo — mesma técnica dos três arquivos de referência enviados (um visualizador .obj do Blender feito à mão), adaptada para desenhar as caixas dos componentes em vez de um modelo carregado de arquivo. Todos os modos são só visualização (nunca escrevem na grade de verdade) e vivem isolados em view-modes.js — um erro num modo específico fecha só aquele overlay, sem afetar os outros nem o resto do app.',
    ],
  },
  {
    version: '0.120',
    items: [
      'Novo "Montagem de slides reutilizáveis" (Configurações, botão "Montar sequência de slides"): monte o circuito na grade normal, com todas as ferramentas de sempre, e vá "fotografando" cada estado como um slide com legenda própria — os cartões são arrastáveis para reordenar, dá para renomear/atualizar/remover cada slide, pré-visualizar um slide na grade real sem sair do diálogo, e salvar a sequência inteira num arquivo .json PRÓPRIO (separado da sessão do projeto), reaberto depois em qualquer projeto. "Apresentar esta sequência" reproduz os slides direto na grade de verdade (Anterior/Próximo/Encerrar), restaurando o projeto exatamente como estava antes ao encerrar. Implementado em slide-builder.js, módulo isolado à parte — reaproveita as mesmas funções já testadas de sessão/desfazer (buildSessionData/restoreSceneSnapshot) em vez de inventar um formato novo.',
    ],
  },
  {
    version: '0.119',
    items: [
      'Novo "Depurador de circuito" (Configurações, botão "Abrir depurador de circuito"): janela com uma pergunta em texto livre ("por que o relé não pega?", "o LED está invertido?" etc.) que é respondida lendo o estado da simulação já calculado a cada quadro (tensão/flutuação por terminal) — sem recalcular nada por conta própria, então nunca diverge da simulação real. Também traz um "Diagnóstico automático" sempre visível, que varre relés, LEDs, lâmpadas etc. do projeto inteiro e lista só os que têm algum problema real (tensão insuficiente, terminal flutuando, polaridade invertida). Implementado em circuit-debugger.js, módulo isolado à parte.',
    ],
  },
  {
    version: '0.118',
    items: [
      'Novo mini-editor de fios do barramento (bus-editor.js, módulo isolado): checkbox "Abrir editor de fios" no diálogo do barramento (duplo-clique) abre uma janela com um cartão por fio agrupado — terminais fictícios representativos, arrastável para reordenar, botão "Câmera" que centraliza a grade de verdade naquele fio, botões de remover/adicionar (com cor de aviso laranja/verde) que só valem de verdade ao clicar em "Salvar", e um seletor para adicionar outro fio solto da grade ao barramento.',
    ],
  },
  {
    version: '0.117',
    items: [
      'Novo ui-prefs.js: um único item de localStorage, usado SÓ para preferências de interface (seções recolhidas/reordenadas das Configurações, por enquanto) — nunca para o projeto/sessão (que continua 100% no arquivo .json, ver session.js/history.js). Falha silenciosamente (sem quebrar nada) se localStorage não estiver disponível.',
      'Configurações: seções agora são recolhíveis (clique no título recolhe/expande, com uma setinha indicando o estado) e reordenáveis (arraste o título para outra posição) — estado lembrado entre aberturas via ui-prefs.js. Abrir as Configurações a partir de um ícone do HUD (que destaca uma linha específica) expande automaticamente a seção certa, mesmo que estivesse recolhida.',
    ],
  },
  {
    version: '0.116',
    items: [
      'Novo "Minimapa geral" (Configurações, ligado por padrão): painel no canto inferior esquerdo com o retângulo crescente de tudo que já existiu na grade (só cresce, nunca encolhe) e, dentro dele, a área realmente visível na tela agora. Módulo isolado (minimap.js), com temporizador próprio (250ms) separado do loop de desenho principal.',
    ],
  },
  {
    version: '0.115',
    items: [
      'Novo botão "Rodar benchmark: desenho direto vs minibuffer" (Configurações, junto de "Ver log de alterações"): mede, para cada componente cadastrado e 4 níveis de zoom (0.5x/1x/2x/4x), o tempo de desenhar direto no canvas várias vezes seguidas contra desenhar uma vez num canvas pequeno à parte e só copiar (drawImage) — mostra os resultados numa tabela, indicando qual método venceu em cada caso. Implementado em benchmark.js, um módulo isolado à parte: só é acionado sob demanda pelo botão, nunca automaticamente, então um erro ali não afeta o resto do app.',
    ],
  },
  {
    version: '0.114',
    items: [
      'Nova opção "Buffer de canvas por nível de zoom (com margem)" (Configurações → Desempenho avançado, desligada por padrão): tira uma "foto" (canvas fora da tela) da área visível + margem configurável, e reutiliza um simples drawImage deslocado durante o pan, em vez de redesenhar tudo a cada quadro — a foto só é refeita quando o zoom muda, o pan sai da margem, ou algo na cena muda de verdade. Fundo sempre preto. Só entra em ação com "Ativar animação" desligado (evita "congelar" relé em trânsito/LED/destaque de fio). Isolada e autodesligável: qualquer erro inesperado desativa a opção sozinha e cai no desenho normal, sem travar o resto do app. Painel de depuração de desempenho ganhou um contador de reconstruções.',
    ],
  },
  {
    version: '0.113',
    items: [
      'Nova opção "Simulação: atualização sob demanda" (Configurações → Desempenho avançado, desligada por padrão): equivalente ao "Redesenhar sob demanda", só que do lado da LÓGICA — com o circuito assentado (nenhum relé com a haste em trânsito, nada mudou desde o último quadro), os 13 tipos relevantes (fonte, chave, Vcc, GND, lâmpada, LED, relé, terminal, diodo, resistor, portas E/OU/NÃO) não são mais recalculados a cada passo fixo só para "confirmar" que nada mudou. Volta a rodar normalmente assim que algo muda (clicar numa chave, editar um componente, relé entrando em transição, Ctrl+Z, carregar sessão). Painel de depuração de desempenho ganhou um contador de quadros pulados por esse motivo.',
    ],
  },
  {
    version: '0.112',
    items: [
      'Trocado o mecanismo do "Buffer secundário para o hover": em vez de um segundo <canvas> empilhado por cima (que só valia depois de recarregar a página, e podia ficar fora de sincronia com o principal), agora é um recorte ("patch") de pixels no PRÓPRIO canvas principal (getImageData/putImageData) — corrige o bug relatado de o destaque só aparecer durante os ~250ms de graça do "redesenhar sob demanda", passa a valer na hora (sem F5), e continua correto mesmo depois de qualquer redesenho completo da grade (o recorte é descartado e refeito por cima do que acabou de ser desenhado). Renomeada para "Buffer secundário para o hover (recorte do canvas)" e reposicionada logo abaixo do gatilho combinado "hover mudou de alvo" (as duas opções são mutuamente exclusivas e ficam vizinhas, pra não confundir).',
      'Detecção de dispositivo móvel (toque + ponteiro grosso): com um celular/tablet detectado, o buffer secundário do hover fica travado em "Não" (opção desabilitada, com aviso), já que o hover não existe do mesmo jeito em telas de toque.',
      'Novo gatilho "Redesenhar sob demanda: ao carregar um projeto" — garante que o desenho final da sessão recém-carregada apareça mesmo com o redesenho sob demanda ligado e nenhum outro gatilho disparando logo em seguida.',
      'Novo gatilho combinado "Encaixar na grade" (aproximação: redesenha durante o arrasto de qualquer ferramenta com prévia/fantasma) — corrige o fantasma de componente/fio/barramento sumindo com o redesenho sob demanda ligado.',
      'Painel de depuração de desempenho: nova linha "Gatilho: hover mudou de alvo" com contador de quantas vezes o alvo do hover mudou de verdade (não a cada mousemove).',
      '"Redesenhar sob demanda" agora vem LIGADO por padrão (antes, desligado) — com os gatilhos de mais alta frequência (mover o mouse) já desligados por padrão desde a v0.110, o ganho de desempenho supera o risco de esquecimento.',
      'Nova subopção "Apenas apresentar a notificação" em "Ativar otimizações automaticamente com FPS baixo" (padrão "Não"): com "Sim", detectar FPS baixo por tempo suficiente não liga mais as otimizações sozinho — só mostra um aviso com o caminho pra ativar na mão, já com um botão de atalho ("Ativar agora", com o mesmo ícone da opção) para ativar na hora, direto da notificação.',
      '"Organizar traçado dos fios (ângulos retos)" virou opção de verdade (agora com "Desligado" como padrão) — antes vinha sempre ligado, sem interruptor pra desligar.',
      'Nova opção "Encaixe na grade" (Configurações, padrão "Sim"): com "Não", os pontos de fio, barramento e a posição de componentes inseridos ficam soltos, sem encaixar em nenhuma grade. Nova opção "Distância de encaixe na grade" (padrão 10) torna configurável o espaçamento que antes era fixo no código.',
      'Corrigido bug real de Ctrl+Z/Ctrl+Shift+Z com Barramento: o barramento (BusBundleObject) nunca era gravado no instantâneo de desfazer/refazer nem no arquivo de sessão — um bundle já existente sobrevivia a um Ctrl+Z apontando para fios/nós que tinham acabado de ser destruídos/recriados, e desfazer um "Barramento desmontado" nunca trazia o barramento de volta. Agora o traçado, aparência, fios agrupados e as ligações de um barramento "solto" (nó-âncora, nós de ligação e fios ocultos de encadeamento) são gravados e reconstruídos corretamente em Salvar/Abrir sessão e em Ctrl+Z/Ctrl+Shift+Z.',
    ],
  },
  {
    version: '0.111',
    items: [
      'Nova opção "Buffer secundário para o hover (camada separada)" (Configurações → Desempenho avançado, desligada por padrão): o destaque de "hover" passa a ser desenhado num SEGUNDO canvas, empilhado por cima do principal via CSS — atualizá-lo (trocar de alvo, mover a câmera) nunca mais precisa redesenhar a grade inteira, só esse canvas pequeno e quase sempre vazio. Mutuamente exclusiva com o gatilho combinado "hover mudou de alvo": ligar uma desliga a outra automaticamente. Só tem efeito no próximo recarregamento da página (F5), como "Desabilitar transparência do canvas".',
    ],
  },
  {
    version: '0.110',
    items: [
      'Redesenhar sob demanda: "Gatilho: mover o mouse" (o de maior frequência de todos) agora vem DESLIGADO por padrão — sozinho, ele praticamente devolvia o custo de desenhar todo quadro só de o cursor passear pela grade sem clicar em nada.',
      'Novo gatilho combinado "Clicar e arrastar": mesmo com "mover o mouse" desligado, um arrasto de verdade (câmera, ponto, prévia de ferramenta) continua atualizando a tela em tempo real — sem ele, a tela "congelaria" durante o arrasto.',
      'Novo gatilho combinado "Hover mudou de alvo": o destaque de "isto é clicável" (tracejado branco) agora só força um redesenho quando o item sob o cursor MUDA de verdade, não a cada movimento do mouse por cima do mesmo item — o teste de hover em si passou a rodar a cada mousemove (é barato), mas o redesenho da grade inteira só é pedido quando o alvo realmente troca.',
    ],
  },
  {
    version: '0.109',
    items: [
      'Redesenhar sob demanda: cada gatilho que força um redesenho (pressionar/mover/soltar o mouse, clique duplo, menu do botão direito, tecla, roda do mouse, redimensionar a janela, simulação ativa) agora tem seu próprio interruptor "Sim/Não" logo abaixo da opção geral, em vez de só um interruptor único para todos — todos ligados por padrão, desabilitados enquanto a opção geral estiver desligada.',
    ],
  },
  {
    version: '0.108',
    items: [
      'Corrigido: selecionar o Barramento (ou qualquer ferramenta com desenho em andamento, como Fio) DENTRO da apresentação e depois encerrar a apresentação deixava o próximo traçado dessa mesma ferramenta no projeto de verdade "puxado" para um ponto distante — a ferramenta é compartilhada com a barra lateral real e seu estado de desenho (pontos já marcados) não era zerado ao trocar de motor/câmera de volta, só ao trocar de FERRAMENTA. Agora é zerado ao encerrar a apresentação.',
      'Nova opção "Redesenhar sob demanda" (Configurações → Desempenho avançado, desligada por padrão): o canvas só é desenhado de novo em resposta a uma entrada real (clique, mover o mouse, roda, tecla, redimensionar) ou enquanto a simulação estiver ativa — com a grade parada e nada acontecendo, o navegador continua "batendo" ~60 quadros por segundo (quase de graça), mas o desenho de verdade fica parado. Inspirada num exemplo enviado pelo usuário (canvas-wheel.html), que mostra que "quadros por segundo" e "trabalho de desenho" são coisas bem diferentes. Aparece um indicador no HUD enquanto ligada.',
    ],
  },
  {
    version: '0.107',
    items: [
      'Corrigido o gargalo real relatado com 1500 relés SEM "Ativar animação" ligado: os passos de lógica (avaliar relé/lâmpada/LED/chave, até 30x por quadro) continuavam rodando para todos os componentes mesmo com a animação desligada — só o cálculo da rede elétrica em si era pulado. Agora, enquanto "Ativar animação" nunca foi ligado (ou já faz tempo que foi desligado), nenhum passo de lógica roda — custo zero, exatamente "mover uma imagem estática". Uma janela de 1 segundo de graça depois de desligar deixa qualquer relé armado terminar de descer a haste suavemente antes de parar de vez.',
      'Novo indicador no HUD para o "Modo de depuração (perfil de funções)", junto dos demais indicadores de desempenho.',
      'Configurações: "Desenho sempre simplificado (qualquer zoom)" e "Simplificar desenho em zoom bem afastado" trocadas de posição (a mais abrangente primeiro), e a segunda agora fica desabilitada enquanto a primeira estiver ligada (ligar as duas ao mesmo tempo era incoerente).',
    ],
  },
  {
    version: '0.106',
    items: [
      'Nova opção "Desabilitar transparência do canvas" (Configurações → Desempenho avançado): avisa o navegador, já na criação do canvas, que nenhum pixel dele jamais ficará parcialmente transparente — ele pode pular a etapa de compor o canvas com o fundo da página a cada quadro, sem nenhuma mudança visual. Só tem efeito a partir do próximo recarregamento da página (F5).',
      'Apresentação do projeto: corrigido o destaque de botão da barra lateral que ficava "aceso" para sempre depois de encerrar a apresentação (só o TIMER que apagaria era cancelado, não a marcação em si).',
      'Apresentação do projeto: corrigido o aviso amarelo do Barramento (ferramenta) ficando escondido atrás do cabeçalho da apresentação — o cabeçalho agora publica sua própria borda de baixo, e qualquer aviso fixo desse tipo passa a aparecer sempre abaixo dele.',
      'Barramento: agora dá pra FECHAR um fio em desenho em cima de um barramento já existente (antes só dava pra COMEÇAR um fio novo a partir de um clique nele) — barramento agrupado pede a qual fio membro ligar de verdade; barramento "solto" liga direto no ponto tocado.',
      'Fios agora têm um identificador estável (ex.: "Fio 7", nunca muda mesmo apagando outros fios) e um nome opcional editável (janela do fio, "Nome") — usados no lugar da posição na lista em qualquer lugar que precise listar um fio, inclusive no seletor "a qual fio deste barramento ligar".',
      'Corrigido um bug relacionado: dividir um fio que fazia parte de um barramento agrupado (ao inserir uma ligação nele) fazia as duas metades "escaparem" do grupo — agora o agrupamento é repassado corretamente para as duas metades.',
    ],
  },
  {
    version: '0.105',
    items: [
      'Novo "Modo de depuração (perfil de funções)" (Configurações → Desempenho avançado): mede de verdade, com performance.now(), quanto tempo cada trecho do código gasta a cada quadro (desenho por tipo de componente, reconstrução da camada estática, cada etapa do cálculo da rede elétrica, aplicação da lógica de relé/lâmpada/LED/chave) e mostra um RANKING (mais caro primeiro) no painel de desempenho, com barra de proporção e um minigráfico (sparkline) por item — feito para responder "onde está o gargalo?" sem precisar adivinhar, mesmo com cache estático/Path2D/desenho simplificado já ligados (esses só evitam REDESENHAR; não evitam a simulação elétrica rodar de novo a cada passo de lógica). Desligado por padrão (tem um custo próprio); botão "Zerar" no painel reinicia o histórico.',
    ],
  },
  {
    version: '0.104',
    items: [
      'Desenho monocromático virou bicolor: agora são duas cores independentes, "Cor do traço" (contorno/linhas/terminais/texto) e "Cor do fundo/preenchimento" — antes as duas eram a mesma cor, então os componentes viravam uma caixa lisa sem nenhum traço visível de identificação.',
      'Apresentação do projeto: corrigida uma nova sobreposição entre o cabeçalho e a barra lateral (o cabeçalho, ao virar filho direto do <body>, passou a cobrir visualmente o topo da barra) — corrigido de vez com separação de LAYOUT (o cabeçalho agora começa depois do fim da barra lateral, nunca mais ocupando o mesmo espaço na tela), em vez de só arbitrar por z-index.',
      'Apresentação do projeto: o "cursor" animado agora é opcional (Configurações → aba "Apresentação e ajuda") — desligado, os botões reais continuam sendo destacados normalmente, só sem o ícone deslizante.',
      'Nova opção "Interagir com a apresentação" (Configurações → aba "Apresentação e ajuda"): ligada, a barra lateral de verdade passa a controlar a grade isolada da apresentação — dá pra usar qualquer ferramenta (Fio, componentes, Barramento, Montar componente...) para mexer no circuito de demonstração ou montar um novo do zero, sem que nenhuma ação apareça no histórico de desfazer nem afete o projeto real (que continua suspenso enquanto a apresentação está aberta).',
    ],
  },
  {
    version: '0.103',
    items: [
      'Novo indicador no HUD: aparece sempre que a grade tiver pelo menos um Resistor, Diodo ou porta lógica (E/OU/NÃO) — clicável, leva direto à opção "Otimizar projetos simples" nas Configurações, já que é justamente a presença de um desses três que desliga aquela otimização.',
    ],
  },
  {
    version: '0.102',
    items: [
      'Configurações: os três itens que ficavam soltos no rodapé da janela (Apresentação do projeto, "Ver como a simulação funciona" e "Ver log de alterações") agora moram numa segunda aba, "Apresentação e ajuda" — a aba "Opções" continua com todos os campos de sempre. Um aviso no topo da nova aba recomenda iniciar a apresentação sem nenhum projeto sendo editado no momento.',
      'Apresentação do projeto: os botões de verdade da barra lateral ficam TOTALMENTE clicáveis durante (e depois d)a apresentação — antes ficavam travados ("pointer-events: none") o tempo todo. Corrigido também um bug em que o início do texto do cabeçalho da apresentação ficava escondido atrás da barra lateral (causa: o cabeçalho era filho do overlay em tela cheia, então seu z-index só valia comparado a outros elementos DENTRO desse overlay, nunca contra a barra — que é trazida pra frente à parte).',
      'Apresentação do projeto: um "cursor" de mentirinha desliza suavemente até o botão real destacado (ou até o ponto da grade isolada onde uma peça está sendo colocada/ligada) a cada passo do roteiro — muda de ícone conforme a ação (seta simples para um clique, mãozinha para um arraste como desenhar um fio/barramento).',
      'Roteamento automático de fios: além do cotovelo em ângulo reto (H-V-H/V-H-V), agora tenta ativamente desviar de fios/cotovelos JÁ EXISTENTES na grade antes de aceitar um traçado — testa alguns espalhamentos diferentes do ponto de dobra e, se nenhum escapar da sobreposição, corta direto numa DIAGONAL (permitida de propósito nesse caso) em vez de ficar "colado" em cima de outro fio.',
    ],
  },
  {
    version: '0.101',
    items: [
      'Desenho monocromático (Configurações → "Desenhar monocromático"): reescrito do zero — a cor deixou de ser só preto/branco, agora é configurável (seletor de cor próprio) e é atribuída UMA ÚNICA VEZ para tudo que é desenhado (nunca mais troca fillStyle/strokeStyle por elemento). O "ctx.filter" usado antes (que travava tudo com vários componentes de script na tela — LED, relé, lâmpada, portas lógicas) foi removido; esses componentes agora desenham como silhueta lisa (a mesma rotina já usada no zoom bem afastado), sem rodar o script de desenho nem nenhum filtro.',
      'Configurações: campo "Escala de renderização" — o passo do botão de incrementar mudado de 0,1 para 0,05, corrigindo um caso em que o botão nunca alcançava exatamente 1,0 (parava em 0,95).',
      'Nova opção "Desconsiderar margem de corte" (Configurações → Desempenho avançado): liga/desliga a folga de ~120px além da borda da tela usada pelo corte por visibilidade — ligada, corta bem em cima do limite visível, sem essa margem de segurança (mais desempenho, risco pequeno de "pop" na borda).',
      'Tooltip de "Otimizar projetos simples" reescrita, explicando com mais detalhe o caminho rápido (fastComponentInternalConnections) usado quando nenhum componente da grade tem Resistor/Diodo/porta lógica.',
    ],
  },
  {
    version: '0.100',
    items: [
      'Corrigido: com a "Escala de renderização" abaixo de 1, o corte por visibilidade (viewport culling) cortava componentes que ainda estavam dentro da área visível da câmera. Causa: o cálculo do retângulo visível aplicava a escala de renderização DUAS VEZES (uma vez implicitamente, outra explicitamente) ao converter de pixels de tela para coordenadas do mundo.',
      'Melhorada a organização do traçado automático dos fios: além do cotovelo horizontal-vertical-horizontal de sempre, agora escolhe entre esse formato ou o espelhado (vertical-horizontal-vertical) conforme qual eixo do deslocamento entre os dois terminais for maior — evita uma "diagonal escondida" apertada quando os terminais estão bem mais distantes na vertical do que na horizontal.',
      'Apresentação do projeto: reformulada para destacar os BOTÕES DE VERDADE da barra lateral (em vez de uma réplica cosmética à parte) e ganhou vários módulos novos cobrindo praticamente todos os recursos do simulador — incluindo uma demonstração AO VIVO de "Montar componente" e do segundo editor, com fechamento automático. O histórico de notificações fica sem efeito prático durante a apresentação (a barra inteira ficava travada, de brinde).',
    ],
  },
  {
    version: '0.99',
    items: [
      'Novo desenho poligonal simplificado para formas de anotação (Seta, Linha (curva), Retângulo, Elipse) no modo de desenho simplificado — em vez de uma caixa cinza genérica, cada uma mantém uma silhueta reconhecível (polígono/linha aproximada) mesmo simplificada.',
      'Corrigido: formas grandes parcialmente visíveis (parte dentro, parte fora da câmera) podiam ser cortadas por inteiro pelo corte de visibilidade mesmo com uma parte real ainda na tela — agora o teste usa a caixa delimitadora (AABB) de verdade da instância, não mais um raio genérico por tipo.',
      'Painel de depuração de desempenho: ligado por padrão; todas as opções de desempenho (inclusive as avançadas) agora são persistidas de verdade ao salvar a sessão/projeto.',
    ],
  },
  {
    version: '0.98',
    items: [
      'HUD: o contador de reconstruções do cache de camada estática agora conta só enquanto a opção está LIGADA (antes contava desde o início do projeto, mesmo com a opção desligada) — e passou a ficar claro no texto que o contador é por sessão, não acumulado entre projetos.',
      'Configurações: a opção de mostrar o overlay do índice espacial (grade tracejada) agora fica desabilitada automaticamente quando o próprio índice espacial está desligado, em vez de continuar marcável sem efeito nenhum.',
      'Explicado melhor, na tooltip da margem de corte (viewport culling), o que o contador de componentes cortados representa e por que existe uma folga de ~120px além da borda da tela por padrão.',
    ],
  },
  {
    version: '0.97',
    items: [
      'Implementado de verdade o "Agrupar formas iguais num único desenho (Path2D batching)" também no desenho DETALHADO (normal) — antes só funcionava no modo simplificado. Cada componente agora agrupa, num Path2D só, todos os retângulos/retas/elipses ESTÁTICOS (sem quadro-chave de animação) por estilo de cor/traço, reconstruído só quando a peça muda de verdade.',
      'Investigada e corrigida a queda de FPS relatada no modo monocromático: a causa raiz era um filtro CSS (grayscale) aplicado no <canvas> inteiro a cada quadro, reprocessado proporcionalmente ao TAMANHO do canvas (não ao conteúdo) — substituído por cores fixas reaproveitadas, sem filtro nenhum no canvas.',
    ],
  },
  {
    version: '0.96',
    items: [
      '"Otimizar projetos simples" deixou de exigir uma lista fixa de tipos de componente (Vcc/GND/chave/relé/fonte) — agora qualquer projeto sem nenhum Resistor, Diodo ou porta lógica usa o caminho rápido, mesmo com componentes criados pelo próprio usuário.',
    ],
  },
  {
    version: '0.95',
    items: [
      'Corrigido: o cursor do mouse (cruz/mão) ficava piscando entre dois estilos ao arrastar a alça de mover/redimensionar do HUD ou do painel de depuração de desempenho — agora um overlay transparente cobre a tela inteira durante o arrasto, fixando o cursor certo.',
      'Corrigido (de vez): a posição de rolagem das Configurações não era mantida ao reabrir a janela por certos atalhos (ex.: clicar num ícone do HUD) — causa: o despacho genérico de ações da barra lateral sempre passa o objeto "engine" como parâmetro, e a checagem antiga tratava esse valor como se fosse um campo a destacar.',
    ],
  },
  {
    version: '0.94',
    items: [
      'O nome do projeto carregado (ver HUD, 0.86) agora também aparece no título da aba do navegador, junto do título original ("Grade de Pontos — arquivo.json") — atualiza tanto ao abrir quanto ao salvar uma sessão. Sem nenhum projeto carregado, o título fica só o original de sempre.',
    ],
  },
  {
    version: '0.93',
    items: [
      'Desabilitado por enquanto o colar entre abas (ver 0.84): rodando por "file://", abrir o menu de botão direito já disparava um pedido de permissão de área de transferência do navegador, mesmo pra quem não ia colar em outra aba. Copiar/recortar/colar dentro da MESMA aba continuam funcionando normalmente (nunca dependeram disso); só colar em outra aba fica sem efeito até essa parte ser reativada.',
    ],
  },
  {
    version: '0.92',
    items: [
      'Grade de simulação: girar com o clique do meio agora só acontece na SUBIDA do botão (mouseup), e só se o botão tiver sido solto praticamente no mesmo lugar em que foi pressionado (sem arrasto perceptível). Antes, girava já na descida (mousedown), o que podia disparar um giro indesejado bem no início de um clique-e-arrasto do meio pra mover a grade inteira (pan). Arrastar o botão do meio continua só movendo a câmera, como sempre — nunca mais gira nada nesse caso.',
    ],
  },
  {
    version: '0.91',
    items: [
      'Editor de componentes: o Temporizador agora gira de verdade com o clique do meio — os ponteiros do ícone (símbolo de relógio) rotacionam 90° a cada clique. Antes (0.90) ele era tratado como peça "sem geometria própria" e não tinha efeito visual nenhum; a orientação (piece.rotation) é salva/carregada junto com a definição do componente e sobrevive a copiar/colar.',
    ],
  },
  {
    version: '0.90',
    items: [
      'Editor de componentes: o clique do meio pra girar (ver 0.88) agora funciona com QUALQUER peça selecionada, não só caixa/reta/elipse. Um contato (fio do editor) com pontos de quebra no traçado gira esses pontos em volta do meio entre seus dois terminais/nós; resistor, diodo e porta lógica não têm traçado próprio, então nada muda visualmente; terminal, nó, temporizador, fonte e texto são pontos únicos (sem orientação), então girar também não muda nada — mas em todos os casos o clique do meio é "tratado" (não cai mais no pan da câmera do editor) enquanto houver exatamente uma peça selecionada, seja qual for o tipo.',
    ],
  },
  {
    version: '0.89',
    items: [
      'Adicionado um botão de play/pause ao lado do controle "Velocidade" (HUD): pausa congela o relógio da simulação por completo (nada muda até despausar), diferente de baixar a velocidade (que ainda deixa o tempo passar, só bem devagar) e diferente de "Ativar animação" (que não desliga energia nenhuma, só para o tempo).',
    ],
  },
  {
    version: '0.88',
    items: [
      'Girar 90°: descartado o gatilho "Ctrl + clique do meio" — agora é só clique do meio simples, sem precisar de Ctrl, tanto na grade de simulação quanto no editor de componentes.',
      'Grade de simulação: além de girar a prévia de colocação (como antes), o clique do meio agora também gira o componente já colocado na grade que estiver SELECIONADO ("Selecionar" ou "Mover componente") — sem precisar recolocar do zero pra corrigir a orientação.',
      'Editor de componentes: com a ferramenta "Selecionar" ativa e exatamente UMA peça com geometria própria selecionada (caixa, reta ou elipse), o clique do meio gira ela 90° em volta do próprio centro. Peças de ponto único (terminal, nó, texto, temporizador, fonte) não têm nada pra girar visualmente, então nesse caso (ou com outra ferramenta ativa, ou nada selecionado) o clique do meio continua só movendo a câmera do editor, como sempre.',
    ],
  },
  {
    version: '0.87',
    items: [
      'Nova janela "Sobre a simulação" (Configurações → "Ver como a simulação funciona"): explica o passo de tempo fixo (por que a lógica não depende do FPS), histerese/tempo de ativação do relé, terminal flutuando, resistores/diodos/portas lógicas, o cache de topologia e o controle de velocidade abaixo.',
      'Novo controle "Velocidade" no HUD (abaixo de Mouse/Zoom/FPS/Componentes): de 5% a 100%, deixa a simulação em câmera lenta — útil pra acompanhar a olho um relé ativando/desativando ou um estado lógico mudando. Não pausa nada (isso continua sendo "Ativar animação"), só faz o tempo andar mais devagar dentro da simulação, sem afetar a corretude da lógica.',
    ],
  },
  {
    version: '0.86',
    items: [
      'HUD (Mouse/Zoom/FPS/Componentes): adicionado "Projeto", com o nome do arquivo carregado por "Abrir sessão" (ou do último "Salvar sessão") — sem nenhum dos dois ainda nesta aba, fica em branco.',
      'Corrigido: desabilitar um componente na barra lateral (janela "Componentes"), salvar a sessão e reabrir fazia TODAS as instâncias já colocadas na grade desse componente desaparecerem (ex.: as chaves de um circuito sumiam). Causa: salvar a sessão só gravava a definição dos componentes que TINHAM botão na barra lateral naquele momento — um componente desabilitado perdia o botão, então sua definição não era salva, e reabrir o arquivo não achava mais o modelo de nenhuma instância desse tipo. Agora a definição de um componente é salva sempre que ele tiver botão na barra OU tiver pelo menos uma instância na grade — desabilitar "aparecer na barra lateral" volta a afetar só a barra, nunca o que já está colocado.',
    ],
  },
  {
    version: '0.85',
    items: [
      'Corrigido: com muitos componentes na grade (FPS baixo), relés que deveriam desligar podiam "travar" ligados. Causa: a lógica do circuito era recalculada só 1x por quadro renderizado, então uma cadeia de vários relés em série (contato de um alimentando a bobina do próximo) levava "1 quadro renderizado por elo" para propagar — com FPS baixo, cada elo passava a custar o dt inteiro daquele quadro (podendo ser 200-300ms), e um pulso de desarme com duração real fixa podia nunca terminar de propagar a tempo. Agora a lógica roda em passos de tempo FIXO (~16,7ms, equivalente a 60fps), simulados internamente quantas vezes forem necessárias a cada quadro para cobrir o tempo real decorrido — a 60fps ou mais isso é exatamente 1 passo por quadro (nenhum custo extra); com FPS baixo, vários passos rodam de uma vez, então a lógica continua se comportando como se estivesse a 60fps mesmo que o desenho na tela esteja mais lento.',
      'Otimização: a montagem da rede elétrica (quem está ligado a quem) reconstruía tudo do zero — fios, contatos, barramento de GND/Vcc — a cada recálculo, mesmo sem nada ter mudado na grade. Agora essa parte (que só muda quando um componente/fio é adicionado ou removido, ou uma definição é editada) fica em cache, refeita automaticamente só quando a topologia muda de verdade — cada passo de simulação só recalcula a parte que realmente muda a cada instante (relé, chave, lógica). Reduz o custo por passo, especialmente relevante agora que a correção acima faz a lógica rodar bem mais vezes por segundo em quedas de FPS.',
    ],
  },
  {
    version: '0.84',
    items: [
      'Colar (Ctrl+V ou "Colar" do menu de botão direito) agora funciona entre DUAS ABAS diferentes, ambas com a página do projeto carregada: Copiar/Recortar também manda o conteúdo pra área de transferência de verdade do sistema operacional (além de guardá-lo nesta aba, como antes); Colar lê de lá primeiro, então um Ctrl+C numa aba aparece disponível pra colar na outra. Depende da permissão de área de transferência do navegador — se for negada, ou a página estiver rodando de um jeito que bloqueie isso (comum em algumas configurações de "file://"), colar continua funcionando normalmente dentro da MESMA aba, só não atravessa pra outra.',
    ],
  },
  {
    version: '0.83',
    items: [
      'HUD (canto superior direito, onde já aparecem Mouse/Zoom/FPS): adicionado "Componentes", com a quantidade de componentes colocados na grade agora (não conta fios nem nós).',
    ],
  },
  {
    version: '0.82',
    items: [
      'Colar (Ctrl+V) com a câmera olhando para outro lugar: antes, o grupo colado sempre aparecia na posição original (mais o deslocamento de cada Ctrl+V repetido), mesmo que isso caísse fora da área visível da câmera — dava a impressão de "sumir" (na verdade só ficava fora da tela). Agora, se o ponto onde colaria estiver fora do que a câmera está enquadrando, o grupo cola encostado no canto da tela mais perto de onde ele teria caído — a câmera continua parada (nunca se move ao colar).',
    ],
  },
  {
    version: '0.81',
    items: [
      'Corrigido: o teste de colisão refinado (usado quando dois ou mais componentes ficam sobrepostos na grade) exigia acertar o pixel exatamente em cima de um contorno fino (ex.: os fios de chumbo do Diodo, o ziguezague do Resistor) para contar como clique no componente — bastava errar por pouquíssimo e o clique "vazava" para outro componente ou para a grade vazia. Agora o teste aceita qualquer tinta numa pequena área ao redor do ponto clicado, não só o pixel exato — vale para todo componente com contorno fino, não só o Diodo.',
      'Ícone da chave liga/desliga: revertido para o viewBox padrão (igual a todos os outros ícones), que na verdade estava sendo o problema — a tentativa anterior (versão 0.80) de aumentar a folga só deixou o desenho pequeno demais dentro de uma borda maior, dando a impressão de estar cortado/incompleto ao lado dos ícones vizinhos, bem preenchidos no mesmo espaço.',
    ],
  },
  {
    version: '0.80',
    items: [
      'Corrigido: o ícone da chave liga/desliga aparecia cortado. O desenho (terminais + traços de chumbo + alavanca) já ficava bem perto da borda do ícone — mesmo com a folga adicionada antes (versão 0.79), a ponta arredondada de cada traço (que se estende um pouco além de onde a linha "termina") tinha pouquíssima margem sobrando. Aumentada a área ao redor do desenho (mesmas posições internas de sempre, só com mais espaço reservado nas bordas), garantindo folga de verdade em qualquer situação.',
    ],
  },
  {
    version: '0.79',
    items: [
      'Corrigido: selecionar o Diodo na grade quando ele está sobreposto a outro componente. O símbolo dele é montado só com retas soltas (as laterais + a base do triângulo, sem nenhum preenchimento de verdade — assim mesmo que um diodo é desenhado num esquema elétrico, isso não muda), então o teste de colisão refinado (ver versão 0.71) só achava "tinta" bem em cima dessas linhas finas — clicar no MEIO do triângulo (uma área bem maior, claramente parte do símbolo) não contava como acertar o Diodo. Agora esse teste também considera um clique DENTRO do triângulo como um acerto, mesmo sem tinta de verdade ali — só para fins de seleção, o desenho continua exatamente igual (vazado, só contorno).',
      'Ícone da chave liga/desliga: terminais um pouco mais próximos, haste um pouco mais comprida, e os traços de chumbo corrigidos — a ponta arredondada deles estava sendo cortada pela borda do ícone (o traço terminava bem em cima do limite do desenho, e a parte arredondada da ponta ficava parcialmente fora, cortada); agora terminam um pouco mais para dentro, com folga suficiente pra ponta arredondada aparecer inteira.',
    ],
  },
  {
    version: '0.78',
    items: [
      'Ícone da chave liga/desliga: adicionado um traço horizontal saindo de cada terminal (fio de chumbo), pra fora do ícone — antes os dois pontos de contato ficavam "soltos", sem fio nenhum.',
    ],
  },
  {
    version: '0.77',
    items: [
      'Seta/Reta: agora dá pra escolher a cor, no diálogo de duplo-clique (campo "Cor", entre Comprimento e Espessura) — antes era sempre branca. Por instância, como o tipo/espessura/tamanho/comprimento — cada "Seta" colocada pode ter a sua própria cor, sem afetar as demais nem o botão da barra lateral.',
    ],
  },
  {
    version: '0.76',
    items: [
      'Ícone da chave liga/desliga: de volta ao formato original (dois terminais + alavanca aberta entre eles), com as proporções corrigidas — terminais bem mais afastados um do outro e a alavanca bem mais curta (antes tinha ficado comprida demais, quase encostando no terminal oposto, com os dois terminais próximos demais entre si).',
    ],
  },
  {
    version: '0.75',
    items: [
      'Ícone do relé: a haste vermelha agora aponta para o outro lado (contato NF, à esquerda, em vez do NA).',
      'Ícone da chave liga/desliga refeito de novo: agora é uma alavanca de báscula ("toggle") — trilha em pílula com a bolinha encostada num lado —, o mesmo ícone universal de liga/desliga usado em configurações de interface hoje em dia.',
    ],
  },
  {
    version: '0.74',
    items: [
      'Ícone do relé (vale pra "Relé2 (ícone)" e demais variantes) refeito de novo: em vez do símbolo genérico de livro-texto (bobina em caixa + contato de chave), agora segue a MESMA composição visual do desenho de verdade do "Relé2 (ícone)" — bobina ondulada (bronze) embaixo, dois contatos (NF/NA, verdes) em cima, e a haste (vermelha) saindo do comum na diagonal até um dos contatos.',
      'Ícone da chave liga/desliga refeito de novo: agora é o símbolo universal de "ligar/desligar" (círculo aberto no topo + traço vertical entrando pela abertura) — o mesmo usado em botões de ligar de aparelhos em geral, mais reconhecível de cara do que o símbolo elétrico de chave usado antes.',
    ],
  },
  {
    version: '0.73',
    items: [
      'Ícone do resistor: o ziguezague agora tem 3 pontas pra cima e 3 pra baixo (antes eram só 2 e 2).',
      'Ícones do relé (vale pra "Relé2 (ícone)" e qualquer outra variante — todas usam o mesmo símbolo) e da chave liga/desliga refeitos: elementos maiores e traços mais grossos, ocupando quase todo o ícone, pra ficarem reconhecíveis de longe em vez de uma miniatura apertada num canto.',
    ],
  },
  {
    version: '0.72',
    items: [
      'Ícones da barra lateral redesenhados à mão para todo componente com um "kind"/tipo reconhecido — em vez de tentar encolher o desenho de verdade dele (que virava um borrão sem pistas do que é, em 20x20), cada um agora usa o símbolo elétrico CLÁSSICO correspondente, reconhecível de longe: relé (bobina + contato tipo chave — vale pra qualquer variante: Relé, Relé (ícone), Relé2/Relé3 (ícone), Relé (reconstruído)), chave liga/desliga (dois contatos + alavanca aberta), lâmpada (círculo com X), LED (diodo + setinhas de luz), diodo (triângulo + barra), resistor (ziguezague), Vcc (seta pra cima), GND (hastes decrescentes), fonte (par de traços de pilha/bateria) e terminal (ponto de conexão). Portas E/OU/NÃO ganharam o formato clássico delas (D/escudo/triângulo+bolinha) também no ícone, não só no desenho da grade. Componentes sem um símbolo assim conhecido continuam com o desenho genérico a partir das próprias peças (já com contornos mais grossos, ver versão 0.70).',
    ],
  },
  {
    version: '0.71',
    items: [
      'Melhorado: selecionar/clicar num componente quando há dois ou mais SOBREPOSTOS na mesma região. Antes, ganhava sempre o que estava mais em cima pela CAIXA inteira (retangular — muitas vezes bem maior que o desenho de verdade), então clicar exatamente em cima do desenho de um componente "de baixo", numa parte vazia da caixa do "de cima", sempre selecionava o de cima, sem jeito de acertar o de baixo. Agora, só quando a caixa de MAIS DE UM componente é atingida pelo clique ao mesmo tempo, o teste é refinado: verifica, do mais em cima para o mais embaixo, qual deles tem alguma parte REALMENTE DESENHADA (não vazia) bem embaixo do cursor — e escolhe o primeiro que tiver. Se nenhum tiver "tinta" ali (o clique caiu só na parte vazia da caixa de todos), volta ao resultado de sempre (o mais em cima), para nunca ficar sem selecionar nada.',
    ],
  },
  {
    version: '0.70',
    items: [
      'Novo botão "Componentes" na barra lateral: abre uma janela com TODOS os componentes já conhecidos (de fábrica ou criados/carregados depois), cada um com uma prévia de verdade (o mesmo desenho que aparece na grade, inclusive os feitos só de script — Lâmpada/LED/Relé2/portas lógicas) e um checkbox para escolher se ele aparece na barra lateral ou não — marcar/desmarcar tem efeito na hora. Ficam habilitados por padrão: Seta, Texto, Fonte, Chave liga/desliga, Vcc, GND, Lâmpada, LED, Relé2 (ícone), Terminal, Diodo, Resistor, Porta E, Porta OU e Porta NÃO (nessa ordem); os demais (Relé, Relé (ícone), Relé3 (ícone), Relé (reconstruído) e duas peças internas de teste) ficam só no catálogo, disponíveis para habilitar quando quiser — evita ficar com componentes demais na barra o tempo todo.',
      'Corrigido: os ícones dos componentes na barra lateral ficavam com contornos quase invisíveis em componentes maiores (a mesma espessura de linha, em unidades do componente, virava uma fração minúscula de pixel real ao encolher para caber no ícone de 20x20). Agora a espessura/raio do ícone é proporcional ao tamanho do componente, mantendo um contorno sempre bem visível.',
      'Ícone da "Seta" e do "Texto": em vez de tentar encolher o desenho de verdade (que ficava ilegível — o "Texto" virava a palavra inteira minúscula, a "Seta" de fábrica é uma reta horizontal só), agora usam um ícone PRÓPRIO, desenhado à mão: a letra "T" em negrito, e uma seta na diagonal apontando para cima.',
    ],
  },
  {
    version: '0.69',
    items: [
      'Seta: agora se coloca como se desenha uma reta de verdade — aperta o botão esquerdo (1ª extremidade), arrasta (uma prévia acompanha o ponteiro) e solta (2ª extremidade), em QUALQUER ângulo (não só nos 4 passos de 90° dos outros componentes). Um clique rápido, sem arrastar, continua colocando a peça de fábrica (horizontal), como antes. A direção/comprimento do arrasto fica guardada na própria instância (ArrowDrawTool/lineOverride) e é preservada mesmo editando depois pelo diálogo de duplo-clique.',
      'Corrigido: a edição do NOME de cada "Seta" estava desabilitada (o diálogo próprio dela — tipo/espessura/tamanho/comprimento — não tinha esse campo, e ele substitui inteiramente o diálogo genérico que tem "Nome"). Agora o diálogo da Seta também tem o campo "Nome", igual a qualquer outro componente.',
    ],
  },
  {
    version: '0.68',
    items: [
      'Novo componente: "Seta". Igual em espírito ao "Texto" — anotação pura, sem terminais nem função elétrica (não entra na simulação) — só que desenha uma reta ou uma reta com ponta de seta. Duplo-clique numa já colocada na grade abre um diálogo próprio para escolher o tipo (Reta ou Seta), a espessura da linha, o tamanho da ponta (só habilitado quando o tipo é "Seta") e o comprimento total. Gira nos mesmos passos de 90° de qualquer outro componente (Ctrl + clique do meio, antes de inserir). Tudo isso (tipo/espessura/tamanho/comprimento) é por INSTÂNCIA — cada "Seta" colocada pode ter o seu próprio, sem afetar as demais nem o botão da barra lateral — e sobrevive a salvar/reabrir a sessão e a copiar/colar, exatamente como o "Texto".',
    ],
  },
  {
    version: '0.67',
    items: [
      'Corrigido: colar (Ctrl+V ou "Colar" no menu) sempre gerava um nome NOVO para cada componente colado, em vez de manter o nome do original — perdendo tanto um nome customizado (renomeado pela caixa de informações, instanceLabel) quanto o próprio número automático (ex.: colar uma cópia de "Relé 2" virava "Relé 4"/o próximo livre, em vez de continuar "Relé 2"). Copiar/recortar agora também guardam o nome (customizado ou o número automático) de cada instância, e colar reaplica esse mesmo nome na cópia.',
    ],
  },
  {
    version: '0.66',
    items: [
      'Novo: indicador de terminal "flutuando". Antes, um terminal sem ligação a nenhuma fonte de verdade (GND, Vcc, fonte, ou saída de porta lógica) aparecia como "0V" na grade (durante a simulação) e no diálogo do fio — igual a uma ligação real à terra, sem diferença visível. Agora esse caso mostra "flutuando" (em cinza, na grade) ou a mensagem "Flutuando (não ligado a nenhuma fonte...)" (no diálogo do fio) em vez de um valor numérico, para não confundir com um 0V calculado de verdade (ex.: um pull-down ou um GND de fato). O comportamento da simulação em si não muda (um terminal flutuante continua sendo tratado como 0V para efeito de relé/lâmpada/resistor/porta lógica, como sempre) — só a exibição passou a diferenciar os dois casos.',
    ],
  },
  {
    version: '0.65',
    items: [
      'Corrigido: colar um circuito com nós (novidade da versão 0.63) parecia continuar "grudado" no original — ao tentar mover a cópia colada, ela ficava ligada em vários nós, esticando fios. Causa: os NÓS novos (criados por pasteClipboardWires) não entravam na seleção resultante do colar, só os componentes — arrastar o grupo recém-colado pela ferramenta "Mover componente"/"Selecionar" então só movia os componentes, deixando os nós novos parados no lugar (o "Colar" já suportava mover nó+componente juntos numa seleção múltipla, desde que os dois estejam selecionados — só faltava incluir os nós aqui). Agora pasteClipboard/pasteClipboardAt incluem os nós novos na seleção junto com os componentes, e mover o grupo logo depois de colar move tudo junto, como esperado.',
    ],
  },
  {
    version: '0.64',
    items: [
      'Porta lógica: o checkbox "Aplicar a todas as portas lógicas da grade" agora é uma sincronização GLOBAL persistente do projeto (engine.gateVoltageSync, engine.js), não só uma ação "aplicar uma vez". Marcado e salvo, o modo (valor próprio/seguir o Vcc) e o valor escolhidos passam a valer automaticamente para QUALQUER porta lógica colocada depois (pela barra lateral ou colando), sem precisar marcar de novo — e o próprio checkbox reflete esse estado ao reabrir a caixa de informações de qualquer porta, na mesma sessão ou numa sessão salva e reaberta depois. Desmarcar desliga a sincronização para portas futuras (as já existentes mantêm o valor que tinham).',
    ],
  },
  {
    version: '0.63',
    items: [
      'Corrigido: copiar/recortar e colar vários componentes ainda perdia fios quando a ligação entre eles passava por um NÓ (ponto de ramificação, GridNode) — a versão anterior só reconstruía um fio direto de componente a componente, nunca um que passasse por um nó (mesmo que os dois lados dele fossem componentes copiados). Agora, ao copiar/recortar, qualquer nó que faça parte da fiação INTERNA à seleção (inclusive uma cadeia de vários nós em série, ou um ponto de ramificação com 3+ fios) entra na área de transferência junto, na mesma posição relativa aos componentes — e todo fio com as duas pontas dentro desse escopo (componente-componente, componente-nó ou nó-nó) é reconstruído ao colar. Um nó com algum fio saindo para fora da seleção continua incluído mesmo assim (só aquele fio específico, para fora, fica de fora — mesma regra de sempre para um componente parcialmente ligado a algo não copiado).',
    ],
  },
  {
    version: '0.62',
    items: [
      'Diálogos de formulário ganharam suporte a campo "checkbox" (showFormDialog, dialog.js). Porta lógica (E/OU/NÃO): novo campo "Aplicar a todas as portas lógicas da grade" — marcado, o modo de tensão de saída (valor próprio ou seguir o Vcc do circuito) e o valor escolhidos são aplicados de uma vez a TODAS as portas já colocadas na grade, em vez de precisar abrir a caixa de informações de cada uma separadamente.',
    ],
  },
  {
    version: '0.61',
    items: [
      'Diálogos de formulário (showFormDialog, dialog.js) ganharam suporte a campo "disabledWhen": um campo pode ficar desabilitado (visualmente e de verdade) enquanto outro campo do mesmo formulário estiver com um valor específico, reagindo em tempo real. Primeiro uso: o campo "Valor próprio (V)" da porta lógica (E/OU/NÃO) agora fica desabilitado sempre que "Seguir o Vcc do circuito" estiver selecionado — evita a confusão de editar um valor que não estava sendo usado naquele modo.',
    ],
  },
  {
    version: '0.60',
    items: [
      'Porta lógica (E/OU/NÃO): a caixa de informações (duplo-clique na grade) ganhou o campo "Tensão de saída (nível alto)", com duas opções — "Valor próprio" (um número fixo, editável, 5V de fábrica) ou "Seguir o Vcc do circuito" (a porta passa a usar dinamicamente a tensão do componente Vcc colocado na mesma grade, em vez de um valor travado — útil em projetos de 12V, por exemplo). A escolha é POR INSTÂNCIA (obj.gateVoltageMode/obj.gateVoltageOverride, tools.js), como a resistência do Resistor: cada porta colocada pode ter a sua própria, sem afetar as demais nem o modelo da barra lateral. Sem nenhum Vcc na grade, "Seguir o Vcc" cai no valor próprio, para nunca ficar sem tensão de saída nenhuma.',
    ],
  },
  {
    version: '0.59',
    items: [
      'Motor: porta lógica (E/OU/NÃO) agora enxerga corretamente uma entrada alimentada por um divisor de tensão (dois resistores), não só uma ligação direta a Vcc/GND/chave/saída de outra porta. Antes, as portas eram avaliadas ANTES do cálculo de resistores/diodos, então uma entrada vinda só de um divisor sempre parecia "0V" (nível baixo) na hora de decidir a saída. Agora computeCircuitNets intercala as duas etapas (avaliar portas, resolver resistores/diodos) em algumas rodadas dentro do mesmo quadro, até nenhuma porta mudar de saída mais — cobre até encadeamentos "porta -> divisor -> porta -> divisor" de vários níveis.',
    ],
  },
  {
    version: '0.58',
    items: [
      'Editor de componentes: novas ferramentas "Porta E", "Porta OU" e "Porta NÃO" (class GatePiece), ao lado do Resistor/Diodo na barra de peças — clique nas entradas (2 para E/OU, 1 para NÃO) e depois na saída para ligar; clicar de novo no 1º ponto cancela. Cada porta vira uma entrada em definition.gates ({type, inputs, output}), avaliada a cada quadro pelo motor de simulação (evaluateLogicGates, tools.js): a saída assume o nível lógico alto (tensão configurável, 5V de fábrica) ou 0V, dependendo do estado das entradas (E: todas altas; OU: pelo menos uma alta; NÃO: entrada invertida). Portas encadeadas (saída de uma alimentando a entrada de outra) são resolvidas dentro do mesmo quadro. Dá para colocar quantas portas quiser no mesmo componente — a "quantidade" não é um número fixo, é só continuar clicando.',
      'Novos componentes prontos "Porta E", "Porta OU" e "Porta NÃO" na barra lateral, com o símbolo clássico de cada uma (E: corpo "D"; OU: corpo curvo com ponta; NÃO: triângulo + bolinha de inversão) e a lógica já pronta (definition.gates).',
    ],
  },
  {
    version: '0.57',
    items: [
      'Corrigido: a sincronização de componentes de fábrica ao abrir uma sessão (novidade da versão 0.56) estava jogando fora tensão de trabalho/tempo de ativação configurados pelo usuário (ex.: Vcc ajustado para 12V voltava para o padrão de fábrica, 5V, ao reabrir o projeto) — a versão de fábrica era usada por INTEIRO no lugar da cópia salva, em vez de só nos campos visuais/estruturais. Agora só os campos de "correção de fábrica" (desenho, formato, cor etc.) vêm da versão atual do componente; workingVoltage (Vcc/Lâmpada/LED) e activationMs (tempo de ativação do relé) — que são escolhas do projeto, não bugs de fábrica — continuam vindo sempre da cópia salva.',
    ],
  },
  {
    version: '0.56',
    items: [
      'Motor: relé (kind "relay"/"impulse-relay", quando não tem logicRules próprio) ganhou histerese de acionamento/retenção, como um relé eletromecânico de verdade: só ARMA (energiza) quando a bobina alcança 80% da tensão nominal (ex.: 9,6V num relé de 12V) — abaixo disso o campo magnético é fraco demais para vencer a mola —, mas continua ATRACADO com bem menos tensão depois de armado, até 50% da nominal (6V num relé de 12V); abaixo disso, desarma. Antes, o limiar de ligar e desligar era o mesmo (a tensão nominal cheia).',
      'Corrigido: um componente de fábrica (ex.: "Relé2 (ícone)") corrigido/ajustado depois de um projeto já salvo (ex.: cor da haste) não aparecia atualizado ao reabrir esse projeto — o arquivo de sessão guarda uma cópia própria de cada definição usada, e essa cópia fica "congelada" na versão de quando foi salva. Agora, ao abrir uma sessão, qualquer componente cujo id bate com um dos carregados em window.BUNDLED_COMPONENTS (ver os arquivos component-toolbar-*.js) usa a versão ATUAL desse componente, não a cópia salva — então correções em componentes de fábrica passam a valer também para projetos antigos. Um componente feito do zero no editor (sem bater com nenhum de fábrica) continua usando normalmente a cópia salva.',
    ],
  },
  {
    version: '0.55',
    items: [
      'Corrigido: valores de tensão exibidos (rótulo amarelo sobre o terminal durante a simulação, e a caixa de informações do fio) podiam aparecer com ruído de ponto flutuante do JavaScript, tipo "10.500000000000002V" em vez de "10.5V". Causa: a análise nodal (solveResistiveNetwork/solveLinearSystem, novidade da versão 0.53) faz divisões e eliminação gaussiana, que acumulam erro de arredondamento IEEE-754 na 13ª/14ª casa decimal — sem nenhum efeito no cálculo em si, mas visível quando o número é mostrado cru. Criada formatVoltage() (tools.js), que arredonda para 2 casas decimais só na hora de EXIBIR (o valor interno usado pelo solver continua com a precisão total); aplicada nos dois lugares que mostravam a tensão sem formatação.',
    ],
  },
  {
    version: '0.54',
    items: [
      'Corrigido: copiar/colar (ou recortar/colar) vários componentes ligados entre si perdia os fios — a área de transferência só guardava os componentes, nunca os fios. Agora, ao copiar/recortar, qualquer fio com as DUAS pontas dentro da seleção (ligando dois componentes que também estão sendo copiados) é reconstruído ao colar, ligando as instâncias novas correspondentes. Um fio com uma ponta fora da seleção continua ficando de fora (não tem como adivinhar a que ele se ligaria no destino) — e um fio passando por um nó (GridNode) de ramificação também, por enquanto.',
      '"Relé2 (ícone)": cor da haste trocada de azul para vermelho.',
    ],
  },
  {
    version: '0.53',
    items: [
      'Motor: cálculo de circuito refeito com lei de Ohm de verdade (análise nodal — solveResistiveNetwork/solveLinearSystem, tools.js), no lugar da simples propagação de tensão de antes. Resistores agora formam divisores de tensão de verdade (tensão calculada considerando TODOS os resistores/diodos alcançáveis ao mesmo tempo, não só copiando o primeiro lado alcançado) e têm CORRENTE calculada (I = V/R). Diodo ganhou queda de tensão configurável (0,7V de fábrica) e passou a ser modelado como bloqueado/conduzindo de verdade (modelo linear por partes, resolvido por iteração a cada quadro), com corrente própria também.',
      'Resistor e Diodo: a resistência (ohms) e a queda de tensão passaram a ser POR INSTÂNCIA — cada um colocado na grade tem o seu próprio valor (editável na caixa de informações dele, junto com a corrente calculada), sem mudar os demais nem o modelo da barra lateral (esse continua só como valor de fábrica para instâncias novas). Antes, mudar um mudava todos os do mesmo modelo.',
    ],
  },
  {
    version: '0.52',
    items: [
      'Corrigido: desenho à mão (drawScript) de componentes como "Relé2 (ícone)" e "Lâmpada" podia sumir (ex.: a haste do relé) só depois de reabrir um projeto salvo. Causa: drawComponentCustomScript (tools.js) só recompilava o script quando "_compiledDrawSource" (string) era diferente de "drawScript" — mas um arquivo salvo podia ter essa string igual à atual e mesmo assim vir SEM a função compilada de verdade ("_compiledDraw", que o JSON não serializa), fazendo o código tentar chamar undefined() e cair, em silêncio, no desenho vazio padrão. Reforçada a checagem (recompila também se "_compiledDraw" não for uma função) e o salvamento de sessão (session.js) agora tira qualquer campo interno (começado com "_") da definição antes de gravar o arquivo, pra não guardar esse cache por engano.',
    ],
  },
  {
    version: '0.51',
    items: [
      'Editor de componentes: nova ferramenta "Diodo" (class DiodePiece), ao lado do "Resistor" na barra de peças — mesmo mecanismo (não funde as duas redes elétricas; entra em "diodes" na exportação), mas numa via só: propaga tensão do 1º ponto clicado (ânodo) para o 2º (cátodo), nunca o contrário. Cobre todo o mesmo ciclo do Resistor: clique/duplo-clique, arrasto em grupo, seleção, desfazer/refazer, salvar/reabrir, "Aplicar" no painel JSON, exportação (diodePieces + diodes mesclados). Símbolo próprio (triângulo + barra) nos três lugares onde o Resistor desenha o zigue-zague (canvas do editor, prévia do diálogo, ícone do componente).',
    ],
  },
  {
    version: '0.50',
    items: [
      'Novo componente na barra lateral, ao lado do "Resistor": "Diodo" (component-toolbar-diodo.js) — dois terminais (ânodo/t1, cátodo/t2) e o símbolo clássico (triângulo + barra) montado só com retas, sem drawScript, igual ao Resistor. Motor de simulação (computeCircuitNets, tools.js) ganhou um campo novo, "definition.diodes" ([{a, b}]), com a mesma propagação de tensão do "resistors" só que numa via só (do ânodo para o cátodo, nunca o contrário) — é isso que dá a lógica de diodo (deixa passar corrente/nível num sentido, bloqueia no outro).',
    ],
  },
  {
    version: '0.49',
    items: [
      'Novo arquivo de projeto "registrador-logica.json": um circuito de pulso (borda de subida só, sem soluço na descida) para o "registrador.json" enviado pelo usuário — reaproveita exatamente o circuito já validado na Abordagem 3 (Detector + Trava + Saída), montado duas vezes: uma para "ler/escrever" (disparada pela switch 39) e outra para "apagar" (disparada pela switch 12). Não mexe no barramento nem no registrador do projeto original — é um bloco à parte, com instruções (em um texto dentro do próprio arquivo) de quais dois fios remover da "tentativa de lógica" antiga e onde ligar a saída de cada bloco novo (terminais 48 e 47).',
    ],
  },
  {
    version: '0.48',
    items: [
      'Novo componente na barra lateral: "Relé3 (ícone)" — mesmo ícone e proporções do "Relé2 (ícone)", desta vez montado inteiramente com peças do editor "Criar componente" (terminais, uma reta com quadros-chave para a haste, três elipses para a bobina, logicRules), sem nenhum drawScript à mão. Como o editor só desenha elipse inteira (não meio-círculo), a bobina virou 3 bolinhas emendadas em vez dos meios-círculos do Relé2. "Relé (ícone)" e "Relé2 (ícone)" continuam exatamente como estavam.',
    ],
  },
  {
    version: '0.47',
    items: [
      'Ajustado de novo o "Relé2 (ícone)": "aumentar a haste" agora significa ultrapassar de verdade os terminais NF/NA (indo de baixo para cima, como quem atravessa), continuando um pouco além da lateral interna deles, em vez de só parar mais longe. O contato comum voltou a ficar mais perto dos contatos da bobina (não tão afastado quanto na versão anterior).',
    ],
  },
  {
    version: '0.46',
    items: [
      'Corrigido "Relé2 (ícone)": a ponta da haste estava encostando na lateral EXTERNA de NF/NA (passando por fora deles) — agora encosta na lateral INTERNA (voltada para o centro), como deveria desde o início. Haste bem mais comprida (o comum foi reposicionado mais abaixo para isso). Cor da bobina destacada (bronze, em vez do cinza neutro de antes).',
    ],
  },
  {
    version: '0.45',
    items: [
      'Mais ajustes no "Relé2 (ícone)": haste maior (passa um pouco de NF/NA, em vez de parar bem na borda); contato comum agora fica um pouco abaixo dos contatos da bobina; removido o contorno claro/vazado que aparecia em volta de NF/NA (só a bolinha preenchida de sempre); bobina redesenhada como 3 meios-círculos (elipses) emendados direto um no outro, em vez do zigue-zague anterior.',
    ],
  },
  {
    version: '0.44',
    items: [
      'Ajustado "Relé2 (ícone)": a ponta da haste agora encosta na LATERAL dos terminais NF/NA (lado direito do NF, lado esquerdo do NA), não no centro deles nem "por baixo". A bobina virou 3 montanhas de verdade, emendadas direto uma na outra (sem nenhum trecho reto entre os picos) — antes eram só 2 picos com um trecho mais plano no meio.',
    ],
  },
  {
    version: '0.43',
    items: [
      'Novo componente na barra lateral: "Relé2 (ícone)" — variante do "Relé (ícone)" mais fiel ao desenho original: a haste parte do centro do terminal comum (desenhado por cima dela, não por baixo), encosta de verdade nos terminais NF/NA (por cima dos círculos vazados, em vez de sumir atrás deles), e a distância entre os terminais da bobina é bem menor que entre NF e NA. O "Relé (ícone)" anterior continua como estava, sem nenhuma alteração.',
    ],
  },
  {
    version: '0.42',
    items: [
      'Novo componente na barra lateral: "Relé (ícone)" — mesma função do "Relé" (bobina + comum/NF/NA), com a representação enxuta pedida pelo usuário: haste azul na diagonal (contato móvel, anima entre NF e NA junto com a bobina) e bobina em espiral, sem a caixa/retângulo grande dos outros relés. NF fica em cima à esquerda, NA em cima à direita, os dois contatos da bobina embaixo nos cantos e o comum embaixo no meio.',
    ],
  },
  {
    version: '0.41',
    items: [
      'Motor: novo "kind" de componente, "impulse-relay" (relé biestável/de impulso) — ao contrário do relé comum (que segue o nível da bobina, trocando de posição toda vez que ela liga OU desliga), este só troca de posição na borda de SUBIDA da bobina (0V→tensão de trabalho) e fica travado ali até a próxima subida, ignorando qualquer descida — igual a um relé de impulso de verdade (ex.: interruptor de escada).',
      'Três arquivos de sessão novos (Abrir sessão) com a lógica "AP liga → ENER solta e refaz a ligação com o Vcc; AP desliga → nada acontece; repetível sem desligar o circuito", cada um numa abordagem diferente: caixa-ap-ener-v1.json (3 relés comuns, soluço em forma de piscada dupla), caixa-ap-ener-v2.json (1 relé biestável novo, soluço único e limpo) e caixa-ap-ener-v3.json (3 relés com temporizadores ajustados, mostrando por que o "detector" e a "trava" não corem risco de dessincronizar). Cada um já vem com uma chave para simular AP e uma lâmpada para ver o soluço na prática.',
    ],
  },
  {
    version: '0.40',
    items: [
      'Grade: ao inserir um componente novo, se algum de seus terminais cair bem em cima do traçado de um fio já existente, agora aparece um diálogo perguntando "conectar terminal <nome> no fio já existente <nome>?" — Sim insere um nó ali (dividindo o fio em dois) e liga o terminal a ele; Não deixa o componente ali sem ligar nesse terminal (dá para ligar à mão depois, com a ferramenta "Fio").',
      'Componente "Resistor" renomeado para component-toolbar-rstor.js (o nome anterior passava do limite de tamanho de nome de arquivo em algumas máquinas). O cálculo de resistência (valor em ohms entrando de fato na simulação) ainda não foi implementado — por enquanto é só um valor de referência.',
    ],
  },
  {
    version: '0.39',
    items: [
      'Corrigido: a caixa de seleção/clique de um "Texto" colocado na grade não acompanhava o tamanho real do texto (tamanho da fonte, negrito, conteúdo) — agora é calculada medindo o texto de verdade, então clicar/selecionar/arrastar funciona certinho no espaço que ele realmente ocupa.',
      'Corrigido, no editor de componentes: ao arrastar um pedaço de texto para uma nova posição, ele "pulava" para ficar centrado no mouse (só ficava certo se o clique inicial fosse exatamente no meio do texto). Agora o arrasto respeita o ponto onde o clique realmente pegou o texto.',
      'Pedaços de texto têm um id estável (ex.: "t2") usado para referenciá-los depois — agora aparece como campo somente leitura no diálogo de edição, tanto no editor de componentes (id do pedaço) quanto na grade principal (nome da instância "Texto", ex.: "Texto 3").',
    ],
  },
  {
    version: '0.38',
    items: [
      'Corrigido: um fio desenhado por cima de um componente (ex.: um relé) não conseguia ser selecionado sozinho — o componente sempre "roubava" o clique primeiro, mesmo caindo bem em cima do traçado do fio. Agora o fio tem prioridade quando o clique cai perto o bastante da sua linha; fora dela, o componente continua sendo selecionado normalmente.',
      'Novo componente na barra lateral: "Resistor" — dois terminais e o símbolo clássico em zigue-zague. Usa o mecanismo de "resistor" que o motor de simulação já tinha (definition.resistors, em computeCircuitNets): ao ligar um lado a uma tensão definida (Vcc/GND) e o outro a algo que ficaria flutuando (ex.: uma chave aberta), esse outro lado passa a ter um nível lógico sempre bem definido (alto ou baixo) em vez de indeterminado — a "garantia de nível lógico" de um resistor de pull-up/pull-down. Duplo-clique edita a resistência (ohms, só um valor de referência — não entra em nenhuma conta da simulação).',
    ],
  },
  {
    version: '0.37',
    items: [
      'Novo componente na barra lateral: "Texto" — só texto mesmo, sem terminais nem função elétrica, para anotar a grade (nomes de trechos, observações, títulos). Duplo-clique num "Texto" já colocado abre um diálogo próprio para editar texto, tamanho, cor, negrito, itálico e alinhamento — cada instância colocada tem seu próprio conteúdo, editável sem afetar as demais nem o modelo da barra lateral. Preservado ao copiar/colar, girar, salvar/reabrir a sessão e desfazer/refazer.',
    ],
  },
  {
    version: '0.36',
    items: [
      'Grade: arrastar um nó bem em cima de outro já existente (com "Mover componente" ou "Fio") agora pergunta "Conectar os nós sobrepostos?" — Sim funde os dois num só (ligando tudo que estava em qualquer um deles); Não desfaz o arrasto, voltando o nó para onde estava.',
      '"Salvar sessão": ao usar a janela nativa "Salvar como" (navegadores com suporte à File System Access API), o app agora lembra a última pasta usada NESTA aba e abre a próxima "Salvar como" já nela, em vez de sempre voltar para a pasta padrão. Só dura enquanto a aba não é recarregada/fechada — nada é gravado em disco para isso, mesma filosofia "sem localStorage" do resto do app.',
      'Corrigido (de vez): ao desenhar um fio novo segurando Shift e fechar/ramificar em cima do TRAÇADO de outro fio já existente, o nó entrava exatamente no ponto clicado, ignorando o alinhamento — mesmo a prévia tracejada já mostrando o traçado alinhado corretamente. Agora usa a mesma posição alinhada da prévia para decidir onde o nó entra.',
      'Grade: com um nó selecionado sozinho (fica branco — ver versão anterior), a tecla Delete agora faz a remoção certa direto, sem precisar do menu de botão direito: funde os dois fios (2 ramos) ou apaga o nó e todos os fios ligados a ele (1 ou 3+ ramos) — mesmas duas opções já existentes nesse menu.',
    ],
  },
  {
    version: '0.35',
    items: [
      'Grade: clicar num nó (sem Shift) agora o seleciona de verdade, ficando "ativo" (branco) até outra coisa ser selecionada — igual a um fio ou componente selecionado. Antes um clique simples num nó nunca deixava rastro visual nenhum.',
      'Grade: menu de botão direito num nó ganhou opção de remoção — "Remover apenas o nó" quando ele tem exatamente 2 ramos (funde os dois fios num só, mantendo a ligação); "Remover nó" quando tem 1 ou 3+ ramos (apaga o nó e todos os fios ligados a ele, já que não há como fundir sem ambiguidade).',
      'Corrigido: ao segurar Shift e clicar em cima de um fio já selecionado para começar uma nova ligação dali, o ponto ficava exatamente embaixo do cursor, ignorando o alinhamento horizontal/vertical/45° do Shift (que já funcionava no resto do desenho de fios).',
    ],
  },
  {
    version: '0.34',
    items: [
      'Grade: nós (GridNode) de fio agora participam da seleção múltipla — dá para incluí-los num retângulo de seleção ("Selecionar") ou somar/tirar um de cada vez com Shift/Ctrl+clique, junto com componentes. Antes um nó nunca entrava no grupo dessa forma (só se movia "de brinde" quando ficava totalmente por dentro de um grupo de componentes selecionados); agora também dá para arrastar e apagar (tecla Delete/menu de botão direito) um grupo que inclua nós diretamente selecionados.',
    ],
  },
  {
    version: '0.33',
    items: [
      'Editor: layout reformulado em duas colunas redimensionáveis (estilo Blender) ocupando o editor inteiro, de cima a baixo — coluna 1 com nome/canvas/peças/rodapé, coluna 2 com Script/JSON (aberta pelo botão "Script/JSON"). O campo de nome do componente encolheu para caber só na coluna 1 em vez de ocupar a largura toda.',
      'Editor: aba "Script" ganhou uma segunda divisória (também arrastável) entre os campos "Gerado pelas peças" e "Escrito à mão" — corrigido também um bug em que essa divisória ficava impossível de arrastar (estava permanentemente invisível).',
      'Editor: cada coluna tem agora seu próprio botão "x" — o da coluna 1 fecha o editor inteiro, o da coluna 2 (na aba de Script/JSON ou de Lógica) fecha só aquela coluna, igual a apertar o botão "Script/JSON" de novo. Antes um "x" só ficava sobreposto ao outro quando a coluna 2 abria.',
    ],
  },
  {
    version: '0.32',
    items: [
      'Corrigido: apagar um componente (ex.: "LED 1", com "LED 2" e "LED 3" também na grade) fazia os outros do mesmo tipo "subirem" de número (LED 2 virava LED 1, etc.). O número automático agora é fixado na hora em que o componente é inserido e nunca mais muda, mesmo apagando outro do mesmo tipo depois — preservado também ao copiar/colar e ao salvar/reabrir a sessão.',
      'Corrigido: o campo "Quando" de uma animação com condição OU (ex.: a bobina do Relé reconstruído) aparecia como "voltage(\'undefined\') == undefined [...]" ao reabrir o componente no editor, em vez do texto certo (ex.: "voltage(\'coilA\') == 12 [...]"). Uma cópia rasa das condições desfazia o agrupamento OU-de-E ao carregar a animação; corrigido para preservar o agrupamento.',
      'Editor: corrigido o campo de código da aba "Script" (CodeMirror) ficando sobreposto pelo campo de texto antigo por trás dele.',
    ],
  },
  {
    version: '0.31',
    items: [
      'Editor: botão "Cancelar" corrigido de vez — cada peça (mesmo caixa/elipse/fonte, que não tinham) ganhou um id estável, gravado só quando o editor é aberto ("grupo baseline"). Antes, um Desfazer seguido de Cancelar apagava o componente inteiro (não só o que tinha sido adicionado), porque o mecanismo antigo comparava por referência de objeto, e Desfazer sempre recria objetos novos — agora compara por id, que sobrevive a qualquer Desfazer/Refazer.',
      'Grade: com um componente selecionado para colocar (prévia/ghost visível), segurar Ctrl e clicar com o botão do meio do mouse gira a prévia 90° no sentido horário a cada clique — o componente entra na grade já na posição girada. A rotação é preservada ao editar o componente depois, ao copiar/colar, e ao salvar/reabrir a sessão.',
    ],
  },
  {
    version: '0.30',
    items: [
      'Editor: destaque de sintaxe no código da aba "Script", usando CodeMirror (carregado via CDN — cai de volta num campo de texto comum sem internet no momento de abrir a página).',
      'Prévia de duplo-clique numa peça: o "ícone do componente" agora é o desenho de verdade do componente (o mesmo usado na grade principal), em tamanho real — antes era um SVG à parte, incompleto (não desenhava Temporizador/Resistor nem script customizado).',
      'Relé (reconstruído): as duas animações "Energizado (A)"/"Energizado (B)" (uma para cada polaridade da bobina) viraram uma só, "Energizado" — usa uma condição OU (bobina numa polaridade OU na outra), novidade que agora também é aceita em qualquer campo "Quando" e em "logicRules".',
      'Unificado o jeito de testar tensão de terminal: tanto o campo "Quando" (animação) quanto o Script de Lógica agora aceitam a mesma sintaxe sem prefixo — voltage(id)/state(chave)/connect(a, b) — em vez do Script de Lógica exigir "api.voltage(...)" (que continua funcionando, como sinônimo).',
      'Editor: aba "Script" dividida em dois painéis — "Gerado pelas peças" (somente leitura, mostra sempre o que sairia das peças atuais) e "Escrito à mão" (editável, só o que o usuário de fato digitou) — antes os dois ficavam misturados no mesmo campo, causando confusão sobre o que estava realmente em vigor.',
    ],
  },
  {
    version: '0.29',
    items: [
      'Editor: botão "Cancelar" refeito do zero, com uma lógica bem mais simples e confiável — agora ele guarda quais peças já existiam quando o editor foi aberto (um "grupo" só) e, ao cancelar, remove só as peças ADICIONADAS depois disso (outro "grupo"), em vez de comparar o componente inteiro por JSON (abordagem antiga, que quebrava de formas sutis). Corrigido também o resíduo de "linha pontilhada" que ficava na grade depois de cancelar uma reta recém-inserida.',
    ],
  },
  {
    version: '0.28',
    items: [
      'Editor: texto curto ao lado das abas JSON/Script avisando o estado de sincronização atual ("sincronizado com as peças" ou "sincronização desativada, só o desenho da aba Script é mostrado") — antes não havia nenhuma pista de que escrever/aplicar um script à mão desligava o acompanhamento automático das peças.',
    ],
  },
  {
    version: '0.27',
    items: [
      'Corrigido: se o nome do componente fosse digitado a qualquer momento no editor, o botão "Cancelar" nunca mais desativava (mesmo depois de cancelar de verdade) — clear() não repunha o nome de quando o componente foi aberto.',
      'Corrigido componente "Terminal": tinha área de clique/arrasto zero (um único pixel) na grade principal, então um fio ligado a ele quase sempre "roubava" o clique em vez de deixar mover o terminal. Agora reserva uma pequena área ao redor, sem desenhar nenhum contorno.',
    ],
  },
  {
    version: '0.26',
    items: [
      'Segurar Ctrl (além de Shift, que já funcionava) agora também soma/tira peças da seleção múltipla — tanto por clique quanto por retângulo (marquee) — na grade principal e no editor de componentes. Dá para repetir o gesto várias vezes (clique a clique ou várias marquees), sempre agrupando à seleção anterior.',
    ],
  },
  {
    version: '0.25',
    items: [
      'Corrigido: o botão "Cancelar" do editor podia continuar desativado mesmo depois de uma alteração de verdade (ex.: mover uma peça) — só era reavaliado no início de uma ação seguinte, nunca no fim da alteração atual.',
      'Novo componente embutido "Terminal": só um ponto de conexão solto, sem nenhum desenho ao redor.',
    ],
  },
  {
    version: '0.24',
    items: [
      'Editor: ferramentas "Resistor" (clique em área vazia) e "Temporizador" ganharam prévia (ghost) mostrando onde a peça vai cair antes do clique — antes só o Contato e o Terminal tinham essa pista visual.',
      'Corrigido efeito "paralaxe" ao mover uma seleção múltipla no editor: quando um nó estava selecionado ao mesmo tempo que a peça dona dele (Temporizador/Fonte/Contato/Resistor), ele levava o deslocamento do arrasto DUAS vezes por passo e "corria na frente" do resto do grupo.',
    ],
  },
  {
    version: '0.23',
    items: [
      'Editor: a ferramenta "Selecionar" agora move QUALQUER peça já colocada na grade (terminal, fio/Contato, Resistor, nó, temporizador, fonte, caixa, reta, elipse, texto), sem precisar trocar para a ferramenta específica dela primeiro. Mover um Contato/Resistor pela "Selecionar" desloca só as pontas que forem um nó livre (pontas presas a um terminal de verdade ficam paradas).',
      'Corrigido: o desenho de um script feito à mão (aba "Script") só era aplicado de verdade quando o mouse voltava para a grade do editor — agora o botão "Aplicar" já atualiza o desenho na hora.',
      'Corrigido "paralaxe" entre os terminais e o desenho de script no editor (a câmera do editor estava sendo aplicada duas vezes ao desenhar o script).',
      'Abas "Script" e "JSON" do editor ganharam destaque de cor igual ao dos botões Circuito/Desenho (JSON, por tratar de tudo, ficou meio verde meio azul).',
      'Botões Desfazer/Refazer/Histórico do editor agora mostram só o ícone, sem texto.',
      'Botão "Cancelar" do editor fica desativado quando não há nenhuma alteração pendente para descartar.',
    ],
  },
  {
    version: '0.22',
    items: [
      'Corrigido: apagar uma seleção múltipla (Delete, Recortar, ou "Excluir" do menu de botão direito) aparecia no Histórico como vários "Componente excluído" em sequência, um por item — agora aparece como uma ÚNICA ação de grupo ("Seleção múltipla excluída"/"recortada").',
    ],
  },
  {
    version: '0.21',
    items: [
      'Editor: novo botão "Cancelar" — descarta as alterações feitas desde que o componente foi aberto, sem apagar tudo como o "Limpar" faz.',
      'Resistor: clicar numa área vazia agora coloca um resistor pronto (com dois nós próprios, para ligar depois via Contato), em vez de só funcionar ligando dois terminais/nós já existentes. O 1º clique numa ligação direta terminal-a-terminal também ganhou destaque visual (linha tracejada seguindo o cursor) — antes não dava nenhuma pista de que tinha "pegado".',
      'Editor: o desenho de um componente com script escrito à mão (ex.: Lâmpada, LED) agora aparece na própria grade do editor, não só na simulação.',
    ],
  },
  {
    version: '0.20',
    items: [
      'Mover uma seleção múltipla agora leva junto as quebras e os nós que fiquem inteiramente "por dentro" do grupo — antes ficavam para trás, esticando o fio.',
      'Cantos de fio em ângulo fechado (nas quebras) não ficam mais pontudos, na grade de simulação.',
      'Nova janela "Histórico" (grade principal e editor de componentes): lista TODAS as ações feitas na sessão, com nome (Componente movido, Fio criado, Seleção feita...) — clicar numa ação pula direto para ali (vários desfazer/refazer de uma vez). Ações desfeitas ficam escurecidas na lista, mas continuam clicáveis para refazer.',
      'Desfazer/Refazer passou a cobrir também "Seleção feita" (marcar/desmarcar componente(s)) como uma ação própria.',
    ],
  },
  {
    version: '0.19',
    items: [
      'Lâmpada refeita à mão (rosca, bulbo de vidro e filamento desenhados direto em código, com brilho pulsante), sem depender das peças do editor.',
      'Novo componente "LED", com polaridade de verdade — só acende no sentido correto (anodo/catodo).',
      'Editor: nova peça "Resistor" (ao lado do "Contato entre terminais"), com resistência configurável por duplo-clique — dá para colocar vários na mesma grade.',
      'Editor: pan com o botão do meio do mouse e zoom com a roda, na grade do próprio editor (igual à grade principal).',
      'Editor: corrigido o desenho de reta que era criado só com um clique (sem arrastar) — agora precisa mesmo de clicar, arrastar e soltar; um arrasto insignificante não cria mais uma reta de comprimento zero.',
    ],
  },
  {
    version: '0.18',
    items: [
      'Seleção múltipla por retângulo (arrastar em área vazia com "Selecionar" — grade principal e editor), Shift+clique soma/tira peças, e arrastar uma peça já selecionada move o grupo inteiro junto.',
      'Copiar/Recortar/Colar (Ctrl+C/Ctrl+X/Ctrl+V) da seleção atual, na grade principal e no editor — cada um com sua própria área de transferência.',
      'Menu de botão direito próprio (Copiar/Recortar/Colar/Excluir), na grade principal e no editor — o menu do navegador não abre mais ali.',
      'Barra lateral: a parte de cima (ferramentas) agora também é uma grade 2 colunas, igual à parte de componentes.',
      'Botão do meio do mouse (roda) sempre move só a câmera/grade inteira, não importa a ferramenta ativa nem o que estiver embaixo do cursor.',
    ],
  },
  {
    version: '0.17',
    items: [
      'Componente "Lâmpada" (2 terminais, sem polaridade), com tensão de trabalho configurável por duplo-clique numa instância já colocada na grade — igual ao Vcc.',
      'Prévia do duplo-clique no editor ganhou, abaixo do desenho, o ícone do componente sozinho (o mesmo que aparece na barra de peças).',
      'Desfazer/Refazer do editor de componentes: histórico PRÓPRIO (Ctrl+Z/Ctrl+Shift+Z/Ctrl+Y e botões "Desfazer"/"Refazer" no rodapé), totalmente separado do desfazer/refazer da grade principal — cada um só mexe no que foi feito no seu próprio lugar.',
    ],
  },
  {
    version: '0.16',
    items: [
      'Desfazer/Refazer (Ctrl+Z / Ctrl+Shift+Z ou Ctrl+Y, e botões na barra) para colocar/mover/apagar componente, criar/apagar fio, arrastar nó/quebra — grava um instantâneo da cena antes de cada ação (só em memória, não sobrevive a recarregar a página).',
      'Editor de componentes: fechar e reabrir (tanto "Criar componente" quanto "Editar componente") agora mantém o que já tinha sido feito, em vez de reiniciar do zero.',
      'Botão "Contato" do editor ganhou a bolinha de "não aparece na simulação" (já não aparecia mesmo, só faltava o indicador).',
      'Botão de ajuda (?) ao lado do campo "Quando", explicando a sintaxe aceita e com exemplos.',
      'Duplo-clique num terminal, contato, fonte ou temporizador no editor agora mostra um desenho do componente inteiro, com o nome de cada terminal, destacando a peça que está sendo editada.',
    ],
  },
  {
    version: '0.15',
    items: [
      'Ligação com atraso por Temporizador generalizada (tools.js): qualquer par de terminais com um Temporizador entre eles agora liga só depois do tempo dele, com quebra momentânea antes (break-before-make) — não é mais exclusivo do relé com "kind" fixo.',
      'Relé (reconstruído) refeito com DOIS temporizadores próprios: um para o tempo de comum-NA, outro para comum-NF — cada lado pode ter seu próprio tempo de ativação.',
    ],
  },
  {
    version: '0.14',
    items: [
      'Fio/nó do circuito (contatos e nós do editor) não aparecem mais na grade de simulação — só o desenho da fonte é igual, só terminais e fontes continuam visíveis ali.',
      'Botões de olho na barra de peças do editor: ligam/desligam a exibição de "Circuito" e "Desenho", só como filtro visual do editor (não afeta o que é salvo nem a simulação).',
      'Fonte de tensão ganhou dois nós próprios (polo + e −), como o temporizador — liga cada um, via Contato, ao terminal de verdade que deve receber aquela tensão. Fontes salvas antes disso continuam funcionando (migração automática ao reabrir no editor).',
    ],
  },
  {
    version: '0.13',
    items: [
      'Retas muito pequenas (quase um ponto) agora ficam destacadas com um círculo ao passar a borracha por cima, mesmo sem a ferramenta "Reta" estar selecionada — antes, ficavam quase invisíveis e difíceis de apagar.',
      'Log de alterações (esta janela), acessível pela janela de Configurações.',
    ],
  },
  {
    version: '0.12',
    items: [
      'Campo "Quando" das animações passou a aceitar uma condição escrita em JavaScript (ex.: coilA == 0 && coilB == 12) em vez de JSON cru.',
      'Novo parser de expressões JavaScript (js-expr-parser.js), reaproveitável em outras partes do projeto.',
    ],
  },
  {
    version: '0.11',
    items: [
      'Nova marcação visual (bolinha no canto do botão) para o que só aparece no editor e não aparece na simulação.',
    ],
  },
  {
    version: '0.10',
    items: [
      'Temporizador virou uma peça posicionável na grade do editor, com dois nós próprios (permite vários temporizadores no mesmo componente).',
    ],
  },
  {
    version: '0.9',
    items: [
      'Agrupamento visual dos botões do editor em "Circuito" (verde) e "Desenho" (azul).',
    ],
  },
  {
    version: '0.8',
    items: [
      'Editor ajustado para caber na tela sem precisar rolar.',
      'Botão de temporizador com tempo de ativação configurável.',
    ],
  },
  {
    version: '0.7',
    items: [
      'Nova janela de Configurações (barra lateral): opção de salvar a sessão automaticamente ao fechar.',
    ],
  },
  {
    version: '0.6',
    items: [
      'Relé original (bobina em zigue-zague azul) reconstruído inteiramente pelo editor de componentes.',
      'Componente "switch" também construído via editor, sem precisar de script à parte.',
    ],
  },
  {
    version: '0.5',
    items: [
      'Elementos de desenho (retângulo/reta/elipse) com cor e largura de traço editáveis.',
      'Caixa de texto editável adicionada ao editor, com todas as características de texto configuráveis.',
    ],
  },
  {
    version: '0.4',
    items: [
      'Suporte a múltiplas animações por componente, cada uma com sua própria condição "Quando".',
    ],
  },
  {
    version: '0.3',
    items: [
      'Nó de ramificação/quebra no fio da grade principal — dá para arrastar, ramificar e ligar mais de dois fios num mesmo ponto.',
    ],
  },
  {
    version: '0.2',
    items: [
      'Editor de componentes ganhou quadros-chave de animação: reproduzir, repetir e arrastar para qualquer ponto do tempo (scrub).',
    ],
  },
  {
    version: '0.1',
    items: [
      'Primeira versão do editor de componentes: barra de elementos de desenho e captura de posição por quadro-chave.',
    ],
  },
];

/** Mostra o log de alterações numa janela somente-leitura (lista por versão). */
function showChangelogDialog() {
  return new Promise((resolve) => {
    const overlay = document.createElement('div');
    overlay.className = 'choice-dialog-overlay';

    const panel = document.createElement('div');
    panel.className = 'choice-dialog-panel ce-changelog-panel';

    const titleEl = document.createElement('div');
    titleEl.className = 'choice-dialog-title';
    titleEl.textContent = '🗒️ Log de alterações';
    panel.appendChild(titleEl);

    const list = document.createElement('div');
    list.className = 'ce-changelog-list';

    CHANGELOG_ENTRIES.forEach((entry) => {
      const versionEl = document.createElement('div');
      versionEl.className = 'ce-changelog-version';
      versionEl.textContent = `Versão ${entry.version}`;
      list.appendChild(versionEl);

      const itemsEl = document.createElement('ul');
      itemsEl.className = 'ce-changelog-items';
      entry.items.forEach((item) => {
        const li = document.createElement('li');
        li.textContent = item;
        itemsEl.appendChild(li);
      });
      list.appendChild(itemsEl);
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
