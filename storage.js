"use strict";

// Formato dos dados gravados neste aparelho e do arquivo de backup. Sem acesso à interface.
const storageKey = "ac-sistema.financeiro.v1";
// A versão 1 não tinha despesas mensais. Ela continua sendo lida, inclusive em backups.
const stateVersion = 2;
const icons = ["water", "car", "power", "home", "wifi", "phone", "receipt"];

function emptyState() {
  return {version: stateVersion, balance: 0, lastExport: null, expenses: [], series: []};
}

function isDate(text) {
  if (typeof text !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(text)) return false;
  const date = new Date(text + "T00:00:00Z");
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === text;
}

// Recusa o conjunto inteiro se um campo for inválido. Uma leitura parcial esconderia perda de dados.
function parseState(text) {
  function ensure(condition, field) {
    if (!condition) throw Error("Dados inválidos: " + field);
  }
  const data = JSON.parse(text);
  ensure(data && [1, stateVersion].includes(data.version), "versão");
  ensure(Number.isSafeInteger(data.balance), "saldo");
  ensure(data.lastExport === null || isDate(data.lastExport), "data do backup");
  ensure(Array.isArray(data.expenses), "despesas");
  const isMonth = text => typeof text === "string" && isDate(text + "-01");
  const isName = text => typeof text === "string" && !!text.trim() && text.length <= 80;
  const isAmount = cents => cents === null || (Number.isSafeInteger(cents) && cents > 0);
  const rules = data.version === 1 ? [] : data.series;
  ensure(Array.isArray(rules), "despesas mensais");
  const seriesIds = new Set();
  const series = rules.map(item => {
    ensure(item && typeof item.id === "string" && item.id && !seriesIds.has(item.id), "identificador da série");
    seriesIds.add(item.id);
    ensure(isName(item.name) && icons.includes(item.icon) && isAmount(item.cents), "despesa mensal");
    ensure(typeof item.fixed === "boolean" && !(item.fixed && item.cents === null), "valor mensal");
    ensure(Number.isInteger(item.day) && item.day >= 0 && item.day <= 31, "dia do vencimento");
    ensure(Number.isInteger(item.offset) && Math.abs(item.offset) <= 12, "mês do vencimento");
    ensure(isMonth(item.start) && (item.until === "" || (isMonth(item.until) && item.until > item.start)), "duração");
    ensure(Array.isArray(item.skips) && item.skips.every(isMonth), "meses excluídos");
    return {
      id: item.id, name: item.name, icon: item.icon, cents: item.cents, fixed: item.fixed,
      day: item.day, offset: item.offset, start: item.start, until: item.until, skips: [...item.skips]
    };
  });
  const ids = new Set();
  const occurrences = new Set();
  const expenses = data.expenses.map(item => {
    ensure(item && typeof item.id === "string" && item.id && !ids.has(item.id), "identificador");
    ids.add(item.id);
    ensure(isName(item.name), "nome");
    ensure(icons.includes(item.icon), "ícone");
    ensure(isAmount(item.cents), "valor");
    ensure(item.due === "" || isDate(item.due), "vencimento");
    ensure(typeof item.confirmed === "boolean" && !(item.confirmed && item.cents === null), "confirmação");
    ensure(isMonth(item.reference), "mês");
    const link = data.version === 1 ? null : item.series;
    const duePredicted = data.version === 1 ? false : item.duePredicted;
    ensure(typeof duePredicted === "boolean" && !(duePredicted && !item.due), "previsão de vencimento");
    const occurrence = link + "@" + item.reference;
    ensure(link === null || (seriesIds.has(link) && !occurrences.has(occurrence)), "repetição");
    if (link !== null) occurrences.add(occurrence);
    const paid = item.payment;
    ensure(paid === null || (paid && isDate(paid.date) && item.cents !== null &&
      (paid.debit === 0 || paid.debit === item.cents)), "pagamento");
    return {
      id: item.id, name: item.name, icon: item.icon, cents: item.cents, due: item.due,
      confirmed: item.confirmed, duePredicted, reference: item.reference, series: link,
      payment: paid && {date: paid.date, debit: paid.debit}
    };
  });
  return {version: stateVersion, balance: data.balance, lastExport: data.lastExport, expenses, series};
}

function serializeState(state) {
  return JSON.stringify(state);
}

// Avisa após sete dias sem cópia. Sem despesas, não há o que perder.
function isBackupDue(state, today) {
  if (!state.expenses.length && !state.series.length) return false;
  return !state.lastExport || Date.parse(today) - Date.parse(state.lastExport) >= 7 * 86400000;
}
