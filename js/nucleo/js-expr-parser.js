/**
 * js-expr-parser.js
 *
 * Parser genérico de um SUBCONJUNTO de expressões JavaScript (comparações,
 * "&&", "||", "!", parênteses, chamadas de função com argumentos simples) —
 * pensado para ser reaproveitado em qualquer lugar do projeto que hoje pede
 * para o usuário escrever JSON cru para descrever uma condição (ex.: o campo
 * "Quando" de uma animação, no editor de componentes — ver component-editor.js).
 *
 * Uso típico:
 *   const ast = parseJsExpression("coilA == 0 && coilB == 12");
 *   const when = compileConditionExpression("coilA == 0 && coilB == 12");
 *   // when = [{ terminal: "coilA", op: "==", value: 0 }, { terminal: "coilB", op: "==", value: 12 }]
 *
 * O QUE É SUPORTADO (de propósito, um subconjunto pequeno — o bastante para
 * descrever condições simples, não uma linguagem de verdade):
 *   - Números, strings ('...' ou "..."), true/false
 *   - Identificadores soltos (ex.: coilA) e chamadas de função com até 1
 *     argumento (ex.: terminal('coilA'), state('on'), voltage('coilA'))
 *   - Comparações: == === != !== < > <= >=
 *   - "&&" (E) e "||" (OU) para combinar várias comparações — ver
 *     compileConditionExpression (abaixo): só "&&" vira uma lista simples de
 *     condições (formato de sempre); com "||" no meio, vira uma lista de
 *     GRUPOS (um OU entre eles, cada grupo um E) — ver matchesConditions,
 *     tools.js. "!" é reconhecido pelo parser (parseJsExpression), mas ainda
 *     não tem como virar o formato "when" — usá-lo gera um erro claro em vez
 *     de um resultado errado.
 *   - Parênteses, para agrupar
 *
 * O QUE NÃO é suportado: operadores aritméticos (+, -, *, /), atribuição,
 * chamadas com mais de um argumento, template strings, etc. — o objetivo é
 * cobrir bem o caso de uso de "condição simples", não virar uma linguagem de
 * programação completa.
 */

/** Erro de sintaxe do parser — mensagem já pronta para mostrar ao usuário. */
class JsExprSyntaxError extends Error {
  constructor(message, position) {
    super(position !== undefined ? `${message} (posição ${position})` : message);
    this.name = 'JsExprSyntaxError';
    this.position = position;
  }
}

/** Divide o texto em tokens (números, strings, identificadores, operadores, pontuação). */
function tokenizeJsExpression(source) {
  const tokens = [];
  let i = 0;
  const n = source.length;

  const isDigit = (c) => c >= '0' && c <= '9';
  const isIdentStart = (c) => /[A-Za-z_$]/.test(c);
  const isIdentPart = (c) => /[A-Za-z0-9_$]/.test(c);

  while (i < n) {
    const c = source[i];

    if (c === ' ' || c === '\t' || c === '\n' || c === '\r') { i++; continue; }

    if (isDigit(c) || (c === '.' && isDigit(source[i + 1]))) {
      let start = i;
      while (i < n && isDigit(source[i])) i++;
      if (source[i] === '.') { i++; while (i < n && isDigit(source[i])) i++; }
      tokens.push({ type: 'number', value: parseFloat(source.slice(start, i)), pos: start });
      continue;
    }

    if (c === '"' || c === "'") {
      const quote = c;
      let start = i;
      i++;
      let str = '';
      while (i < n && source[i] !== quote) {
        if (source[i] === '\\' && i + 1 < n) { str += source[i + 1]; i += 2; }
        else { str += source[i]; i++; }
      }
      if (source[i] !== quote) throw new JsExprSyntaxError('String sem fechar (aspas faltando)', start);
      i++; // consome a aspa de fechamento
      tokens.push({ type: 'string', value: str, pos: start });
      continue;
    }

    if (isIdentStart(c)) {
      let start = i;
      i++;
      while (i < n && isIdentPart(source[i])) i++;
      const word = source.slice(start, i);
      if (word === 'true' || word === 'false') {
        tokens.push({ type: 'boolean', value: word === 'true', pos: start });
      } else {
        tokens.push({ type: 'ident', value: word, pos: start });
      }
      continue;
    }

    // operadores de 3/2/1 caracteres, do maior para o menor
    const three = source.slice(i, i + 3);
    if (three === '===' || three === '!==') {
      tokens.push({ type: 'op', value: three, pos: i });
      i += 3;
      continue;
    }
    const two = source.slice(i, i + 2);
    if (['==', '!=', '<=', '>=', '&&', '||'].includes(two)) {
      tokens.push({ type: 'op', value: two, pos: i });
      i += 2;
      continue;
    }
    if ('<>!(),'.includes(c)) {
      tokens.push({ type: 'op', value: c, pos: i });
      i++;
      continue;
    }

    throw new JsExprSyntaxError(`Caractere inesperado: "${c}"`, i);
  }

  tokens.push({ type: 'eof', value: null, pos: n });
  return tokens;
}

/** Recursive-descent parser: tokens -> AST. Gramática documentada no topo do arquivo. */
function parseJsExpression(source) {
  const tokens = tokenizeJsExpression(source);
  let pos = 0;

  const peek = () => tokens[pos];
  const next = () => tokens[pos++];
  const expectOp = (value) => {
    const t = peek();
    if (t.type !== 'op' || t.value !== value) {
      throw new JsExprSyntaxError(`Esperava "${value}"`, t.pos);
    }
    return next();
  };

  function parseOr() {
    let left = parseAnd();
    while (peek().type === 'op' && peek().value === '||') {
      next();
      const right = parseAnd();
      left = { type: 'Logical', op: '||', left, right };
    }
    return left;
  }

  function parseAnd() {
    let left = parseUnary();
    while (peek().type === 'op' && peek().value === '&&') {
      next();
      const right = parseUnary();
      left = { type: 'Logical', op: '&&', left, right };
    }
    return left;
  }

  function parseUnary() {
    if (peek().type === 'op' && peek().value === '!') {
      next();
      return { type: 'Unary', op: '!', argument: parseUnary() };
    }
    return parseComparison();
  }

  const COMPARISON_OPS = ['==', '===', '!=', '!==', '<=', '>=', '<', '>'];

  function parseComparison() {
    const left = parsePrimary();
    if (peek().type === 'op' && COMPARISON_OPS.includes(peek().value)) {
      const op = next().value;
      const right = parsePrimary();
      return { type: 'Binary', op, left, right };
    }
    return left;
  }

  function parsePrimary() {
    const t = peek();

    if (t.type === 'number') { next(); return { type: 'Literal', value: t.value }; }
    if (t.type === 'string') { next(); return { type: 'Literal', value: t.value }; }
    if (t.type === 'boolean') { next(); return { type: 'Literal', value: t.value }; }

    if (t.type === 'op' && t.value === '(') {
      next();
      const expr = parseOr();
      expectOp(')');
      return expr;
    }

    if (t.type === 'ident') {
      next();
      if (peek().type === 'op' && peek().value === '(') {
        next();
        const args = [];
        if (!(peek().type === 'op' && peek().value === ')')) {
          args.push(parsePrimary());
          while (peek().type === 'op' && peek().value === ',') {
            next();
            args.push(parsePrimary());
          }
        }
        expectOp(')');
        return { type: 'Call', callee: t.value, args };
      }
      return { type: 'Identifier', name: t.value };
    }

    throw new JsExprSyntaxError('Esperava um valor, identificador ou "("', t.pos);
  }

  const ast = parseOr();
  if (peek().type !== 'eof') {
    throw new JsExprSyntaxError(`Sobrou texto inesperado a partir de "${source.slice(peek().pos)}"`, peek().pos);
  }
  return ast;
}

/**
 * Converte uma expressão JS (subconjunto suportado) numa lista de condições
 * no formato "when" já usado pelo motor de simulação (ver matchesConditions
 * em tools.js). Dois formatos de saída, dependendo se há "||" na expressão:
 *   - só "&&" (ou uma condição só): [{ terminal|state, op, value }, ...] —
 *     lista de cláusulas, sempre um E implícito (formato de sempre).
 *   - com "||": [[...], [...]] — lista de GRUPOS (cada um no formato acima),
 *     um OU entre eles (ex.: "coilA==0 && coilB==12 || coilA==12 && coilB==0").
 * Texto vazio/só espaços = [] (sempre bate, "senão").
 *
 * Lança JsExprSyntaxError (com mensagem pronta para mostrar ao usuário) se a
 * expressão usar algo fora do que dá pra representar nesse formato (ex.:
 * "!", uma referência sem comparação).
 */
function compileConditionExpression(source) {
  const trimmed = (source || '').trim();
  if (!trimmed) return [];

  const ast = parseJsExpression(trimmed);

  const OP_MAP = { '==': '==', '===': '==', '!=': '!=', '!==': '!=', '<': '<', '>': '>', '<=': '<=', '>=': '>=' };
  const FLIP_OP = { '<': '>', '>': '<', '<=': '>=', '>=': '<=', '==': '==', '!=': '!=' };

  const referenceOf = (node) => {
    if (node.type === 'Identifier') return { kind: 'terminal', name: node.name };
    if (node.type === 'Call') {
      const argLiteral = node.args[0];
      if (!argLiteral || argLiteral.type !== 'Literal' || typeof argLiteral.value !== 'string') {
        throw new JsExprSyntaxError(`"${node.callee}(...)" precisa de um único argumento em texto (ex.: ${node.callee}('coilA'))`);
      }
      // 'state(...)' lê estado; qualquer outro nome de função (voltage(...),
      // terminal(...), ou outro nome à escolha) lê tensão de terminal — os
      // dois são só sinônimos, unificado com a mesma leitura usada na aba
      // Script/Lógica (ver runComponentLogicScript, tools.js).
      const kind = node.callee === 'state' ? 'state' : 'terminal';
      return { kind, name: argLiteral.value };
    }
    return null;
  };

  // Uma cláusula sozinha (um "E" entre comparações, sem nenhum "OU").
  const compileAndGroup = (node) => {
    const flat = [];
    (function flattenAnd(n) {
      if (n.type === 'Logical' && n.op === '&&') {
        flattenAnd(n.left);
        flattenAnd(n.right);
        return;
      }
      flat.push(n);
    })(node);

    return flat.map((n) => {
      if (n.type !== 'Binary' || !OP_MAP[n.op]) {
        throw new JsExprSyntaxError(
          'Só são aceitas comparações simples combinadas com "&&" e "||" (ex.: coilA == 0 && coilB == 12) — "!" ainda não tem como virar condição aqui.',
        );
      }

      let { left, right, op } = n;
      let ref = referenceOf(left);
      let literal = right;
      if (!ref) {
        // tenta o lado invertido (ex.: 12 == coilA)
        ref = referenceOf(right);
        literal = left;
        if (ref) op = FLIP_OP[op] || op;
      }
      if (!ref || literal.type !== 'Literal') {
        throw new JsExprSyntaxError(
          'Cada comparação precisa ter um terminal/estado de um lado (ex.: coilA, voltage(\'coilA\'), state(\'on\')) e um valor fixo do outro (número, texto ou true/false).',
        );
      }

      return { [ref.kind]: ref.name, op: OP_MAP[op], value: literal.value };
    });
  };

  // Grupos separados por "||" (nível mais alto da expressão) — sem nenhum
  // "||", isto vira uma lista com 1 elemento só, e o resultado final é
  // simplesmente esse grupo (formato antigo, sem aninhar array dentro de
  // array à toa).
  const orGroups = [];
  (function flattenOr(node) {
    if (node.type === 'Logical' && node.op === '||') {
      flattenOr(node.left);
      flattenOr(node.right);
      return;
    }
    orGroups.push(node);
  })(ast);

  const compiledGroups = orGroups.map(compileAndGroup);
  return compiledGroups.length === 1 ? compiledGroups[0] : compiledGroups;
}

/**
 * Inverso "de leitura" de compileConditionExpression: transforma uma lista
 * de condições já no formato "when" (ex.: vinda de um componente salvo antes
 * desta mudança, ou editada direto no painel Script → JSON) num texto JS
 * equivalente — usado só para PREENCHER o campo a primeira vez que ele é
 * mostrado (depois disso, o texto que o usuário digitou é o que vale, ver
 * anim.whenExpr em component-editor.js). Aceita tanto o formato "lista de
 * cláusulas" (E implícito) quanto "lista de grupos" (OU entre grupos, cada
 * um por sua vez um E — ver compileConditionExpression/matchesConditions).
 * Usa "voltage(...)" na volta (em vez de "terminal(...)"), já que essa
 * passou a ser a forma preferida (mesmo nome usado na aba Script/Lógica,
 * unificado — ver runComponentLogicScript, tools.js); "terminal(...)"
 * continua funcionando normalmente se o usuário digitar, só não é mais o
 * que aparece pré-preenchido.
 */
function stringifyWhenArray(whenArray) {
  if (!Array.isArray(whenArray) || whenArray.length === 0) return '';

  const stringifyClause = (cond) => {
    const ref = cond.state !== undefined ? `state('${cond.state}')` : `voltage('${cond.terminal}')`;
    const op = cond.op || '==';
    const value = typeof cond.value === 'string' ? `'${cond.value}'` : cond.value;
    return `${ref} ${op} ${value}`;
  };

  const stringifyAndGroup = (clauses) => clauses.map(stringifyClause).join(' && ');

  if (Array.isArray(whenArray[0])) {
    return whenArray
      .map((group) => (group.length > 1 ? `(${stringifyAndGroup(group)})` : stringifyAndGroup(group)))
      .join(' || ');
  }
  return stringifyAndGroup(whenArray);
}
