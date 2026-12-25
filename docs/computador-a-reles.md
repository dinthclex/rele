# Computador a relés

Abra `assets/exemplos/computador-a-reles.json` (ou arraste o arquivo para a grade). Ele já começa funcionando e mostra a sequência de Fibonacci no display, em hexadecimal. Nada é "de mentira": são 658 relés, diodos, LEDs e um motor, e quem calcula é o simulador elétrico, contato por contato.

## Partes

| Bloco | O que faz |
|---|---|
| Memória RAM | 16 palavras de 8 bits. Cada bit são dois relés e um LED, como no `reg3.4 - completo` |
| MAR | endereço da palavra escolhida na memória |
| PC, PC2 | posição da próxima instrução e o circuito que soma 1 |
| IR | instrução atual: os 4 bits de cima dizem o que fazer, os de baixo são o operando |
| A, B, R | acumulador, segundo número e resultado da ULA |
| ULA | soma, subtração, E, OU, XOR, NÃO, deslocamento para a esquerda e para a direita |
| Unidade de controle | árvores de relés decodificam a instrução; a matriz de diodos diz quais linhas de controle cada tempo aciona |
| Relógio | motor com tambor de cames: uma volta é uma instrução, em 6 tempos |
| Saída | registrador O, decodificador e display de 7 segmentos |

## Painel

- **Rodar**: liga o motor. **Passo**: executa uma instrução. **Reset**: volta para a instrução 0 e sai do HLT.
- Com o motor parado dá para programar à mão: ponha o endereço nas chaves D3 a D0 e aperte **Gravar endereço**; ponha o valor em D7 a D0 e aperte **Gravar dado**. **Ler memória** mostra a palavra escolhida nos LEDs do barramento.
- O controle **Velocidade** (HUD) acelera a simulação.

## Instruções

| Código | Instrução | Efeito |
|---|---|---|
| 0 | NOP | nada |
| 1 | LDA x | A ← memória[x] |
| 2 | LDI x | A ← x |
| 3 | STA x | memória[x] ← A |
| 4 | OUT | display ← A |
| 5 | JMP x | vai para x |
| 6 | JZ x | vai para x se A = 0 |
| 7 | HLT | para o motor |
| 8, 9 | ADD x, SUB x | A ← A ± memória[x] |
| A, B, C | AND x, OR x, XOR x | operação bit a bit com memória[x] |
| D, E, F | NOT, SHL, SHR | inverte A, desloca para a esquerda, desloca para a direita |

## Escrever um programa

Edite o campo `programa` do arquivo `.json`. Cada linha é uma palavra da memória; um nome seguido de `:` vira um rótulo, e uma linha só com número é um dado.

```json
"programa": ["laco: LDA n", "OUT", "SUB um", "STA n", "JZ fim", "JMP laco", "fim: HLT", "n: 9", "um: 1"]
```

`enderecos` é o número de bits de endereço: 4 dá 16 palavras de 8 bits; 6 dá 64 de 10 bits (1953 relés); 7 dá 128 de 11 bits (3787 relés).

## Como um valor passa de um registrador para outro

1. Janela "a" do tempo: a linha `CLR` do destino abre a alimentação que segura os relés dele, e ele se apaga.
2. Janela "b": as linhas `ACC` da origem e do destino ligam os dois ao barramento. Os relés do destino armam com o que está nele e passam a se segurar sozinhos.
