# Relé × simuladores de circuito do mercado

Detalhamento feito na versão 0.192. A pesquisa na web retornou sobretudo resenhas e comparativos de terceiros, não a documentação oficial de cada produto — as características abaixo servem de orientação, não de especificação. As fontes estão no fim.

## O que cada programa faz de melhor

**Falstad / CircuitJS** roda no navegador e é animado: tensões e correntes aparecem no próprio desenho enquanto o circuito funciona, e dá para sondar qualquer nó ao vivo. É o parente mais próximo do Relé em proposta. **EveryCircuit** segue a mesma linha, com formas de onda ao vivo ao lado dos rótulos animados de tensão e corrente. **Tinkercad Circuits** é o ponto de entrada para iniciantes e o único do grupo com Arduino. **LTspice** e **Multisim Live** são simuladores SPICE: análise transitória, varredura de parâmetros, diagramas de Bode — o nível profissional.

No desenho de placas, **Altium** oferece cinco modos de canto de trilha (45°, 45° com arco, 90°, 90° com arco e ângulo livre) e largura de trilha vinda de uma regra com mínimo, preferido e máximo. **Pulsonix** distingue canto em chanfro (mitre) de canto em arco (fillet). No **KiCad**, segundo um tópico do fórum, o roteador interativo trabalha em múltiplos de 45°, com canto arredondado e modo de ângulo livre como opções.

## Onde o Relé já está em pé de igualdade

O Relé já tem simulação ao vivo com animação (relés, chaves, LEDs), trilha energizada em destaque, sentido da corrente, análise nodal com resistores e diodos, editor de componentes próprio, sessão/desfazer, minimapa, depurador de circuito e benchmark. A partir desta versão tem também voltímetro, amperímetro e osciloscópio, níveis lógicos 0/1 sobre as trilhas no 3D, pausa e continuação valendo para todas as visualizações, espessura e canto de trilha configuráveis e autotestes do motor.

O 3D navegável com os componentes na placa é algo que nenhum dos simuladores didáticos citados oferece.

## O que entrou na 0.192 por causa da comparação

| Prática do mercado | De onde vem | No Relé 0.192 |
| --- | --- | --- |
| Instrumentos de medida no próprio circuito | Multisim, Tinkercad, EveryCircuit | Voltímetro, Amperímetro e Osciloscópio no catálogo |
| Sondagem de tensão ao vivo | Falstad, EveryCircuit | Níveis 0/1 flutuando sobre trilhas e relés (3D/Placa) |
| Pausar e continuar a simulação de qualquer tela | todos | Botões Simular e Pausar no rodapé |
| Largura de trilha configurável | Altium, KiCad | Botão "Trilhas…" → Espessura |
| Estilo de canto da trilha | Altium (5 modos), Pulsonix (mitre/fillet) | Arredondado, chanfrado ou reto |
| Verificação do próprio motor | prática de engenharia de software | Botão "Testes" (Ohm, Kirchhoff, Thévenin, Wheatstone) |

## O que entrou na 0.195

| Faltava | No Relé 0.195 |
| --- | --- |
| Componentes reativos e tempo | Capacitor e Indutor, com valor próprio em cada peça |
| Fontes variáveis | Gerador de onda quadrada, Fonte CA (senoide); qualquer fonte pode ser contínua, senoidal, quadrada ou triangular |
| Canto a 45° no traçado | SHIFT trava o ângulo em fios, desenhos e barramento |
| Roteamento automático | Roteador com desvio de obstáculos e jumpers, no botão da barra lateral, no menu do fio e, se ligado, nos fios novos |
| Verificação de regras | Curto-circuito avisado no HUD; o depurador (DBGC) diz por quais peças ele passa e por que um relé, LED ou lâmpada não funciona |
| Sondas soltas | No 3D, a mira mostra tensão e corrente do que está apontado; no 2D, o menu do fio mostra a tensão dele |

## O que ainda falta, em ordem de retorno

1. **Semicondutores ativos** — transistor (BJT/MOSFET) e amplificador operacional. Dependem de um solucionador não linear iterativo (hoje só o diodo é tratado assim).
2. **Largura de trilha por rede** — classes de rede com mínimo/preferido/máximo (Altium/KiCad). Hoje a espessura é uma só para o projeto.
3. **Exportação** — lista de materiais, netlist SPICE, imagem/PDF do esquema.
4. **Varredura de parâmetro e gráfico** — variar um resistor e plotar a tensão resultante (Multisim Live).
5. **Microcontrolador** — fora do escopo de um simulador de relés; é o diferencial do Tinkercad.

## Como o motor resolve o circuito (para conferência)

Ligações ideais (fio, contato fechado, regra de lógica) unem terminais numa mesma rede. Vcc, GND e fontes fixam a tensão de suas redes. As demais redes alcançáveis por resistor ou diodo viram incógnitas de um sistema linear de condutâncias — a soma das correntes em cada nó é zero (Kirchhoff das correntes), e cada ramo obedece V = R·I (Ohm). O diodo é uma queda fixa mais uma pequena resistência, ligado ou desligado por iteração. Como o sistema é linear, Thévenin vale por construção; o botão "Testes" confere isso com números.

Capacitor e indutor (0.195) entram como um resistor e uma fonte equivalentes, recalculados a cada passo de tempo.

Limitações conhecidas: fontes são ideais (sem resistência interna); todos os Vcc da grade compartilham a mesma tensão.

## Fontes

- [30 free circuit simulators lightly reviewed — Hackaday](https://hackaday.com/2022/08/04/30-free-circuit-simulators-lightly-reviewed)
- [The Beginner's Guide to Circuit Simulators — TechEnclave](https://techenclave.com/threads/the-beginner%E2%80%99s-guide-to-circuit-simulators-from-easy-to-advanced.223915/)
- [Top 10 Best Circuit Simulator Software of 2026 — Gitnux](https://gitnux.org/best/circuit-simulator-software/)
- [Alternatives to EveryCircuit — StartupOG](https://startupog.com/everycircuit-alternatives)
- [Best free analog circuit simulators — Design World](https://www.designworldonline.com/best-free-analog-circuit-simulators/)
- [Working with Tracks & Arcs — Altium](https://www.altium.com/documentation/altium-designer/pcb/tracks-arcs)
- [Routing options — Pulsonix](https://pulsonix.com/docs/14.0/options/idh_options_routing)
- [Routing with shortest distance possible — fórum do KiCad](https://forum.kicad.info/t/routing-with-shortest-distance-possible/40978)
