/**
 * ui-prefs.js
 * "Preferências de UI em localStorage" — pedido explícito do usuário: usar
 * localStorage SÓ para preferências de interface (seções recolhidas/
 * reordenadas nas Configurações, modo de visualização escolhido, etc.),
 * NUNCA para o projeto/sessão em si — o arquivo .json continua sendo a
 * única fonte de verdade do circuito (ver session.js/history.js). Nada
 * salvo aqui, se perdido (aba anônima, "limpar dados do site", outro
 * navegador), afeta o projeto — o pior caso é a UI voltar ao padrão de
 * fábrica (seções expandidas, ordem original, etc.).
 *
 * Um ÚNICO item no localStorage (UI_PREFS_STORAGE_KEY), com um objeto JSON
 * dentro — evita espalhar várias chaves soltas pelo localStorage do
 * domínio. Todo acesso passa por getUiPref/setUiPref, sempre com try/catch:
 * localStorage pode não existir (modo privado em alguns navegadores, quota
 * cheia, `file://` com storage bloqueado) — nesse caso as funções abaixo
 * silenciosamente não fazem nada / devolvem o valor padrão, sem quebrar
 * NADA do resto do app (preferências de UI nunca são essenciais).
 */

const UI_PREFS_STORAGE_KEY = 'circuitSimulatorUiPrefs.v1';

/**
 * Task #449: nada é lido nem gravado enquanto "Lembrar preferências neste
 * navegador" (appSettings.persistUiPrefs) estiver desligada — e ela vem
 * desligada de fábrica. Com ela desligada, getUiPref sempre devolve o padrão
 * e setUiPref não grava nada, então cada sessão começa limpa.
 */
function _uiPrefsPersistEnabled() {
  return !!(typeof appSettings !== 'undefined' && appSettings && appSettings.persistUiPrefs);
}

function _loadUiPrefsRaw() {
  if (!_uiPrefsPersistEnabled()) return {};
  try {
    const raw = localStorage.getItem(UI_PREFS_STORAGE_KEY);
    return raw ? JSON.parse(raw) : {};
  } catch (err) {
    return {};
  }
}

function _saveUiPrefsRaw(prefs) {
  if (!_uiPrefsPersistEnabled()) return;
  try {
    localStorage.setItem(UI_PREFS_STORAGE_KEY, JSON.stringify(prefs));
  } catch (err) {
    // Silencioso de propósito — ver comentário no topo do arquivo.
  }
}

/** Lê uma preferência de UI por chave, com valor padrão se não existir/falhar. */
function getUiPref(key, fallback) {
  const prefs = _loadUiPrefsRaw();
  return key in prefs ? prefs[key] : fallback;
}

/** Grava uma preferência de UI por chave (mescla com o que já existia). */
function setUiPref(key, value) {
  const prefs = _loadUiPrefsRaw();
  prefs[key] = value;
  _saveUiPrefsRaw(prefs);
}
