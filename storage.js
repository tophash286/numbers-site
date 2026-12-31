"use strict";

// Formato dos dados gravados neste aparelho e do arquivo de backup. Sem acesso à interface.
const storageKey = "ac-sistema.financeiro.v1";
const stateVersion = 1;
const icons = ["water", "car", "power", "home", "wifi", "phone", "receipt"];

function emptyState() {
  return {version: stateVersion, balance: 0, lastExport: null, expenses: []};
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
  ensure(data && data.version === stateVersion, "versão");
  ensure(Number.isSafeInteger(data.balance), "saldo");
  ensure(data.lastExport === null || isDate(data.lastExport), "data do backup");
  ensure(Array.isArray(data.expenses), "despesas");
  const ids = new Set();
  const expenses = data.expenses.map(item => {
    ensure(item && typeof item.id === "string" && item.id && !ids.has(item.id), "identificador");
    ids.add(item.id);
    ensure(typeof item.name === "string" && item.name.trim() && item.name.length <= 80, "nome");
    ensure(icons.includes(item.icon), "ícone");
    ensure(item.cents === null || (Number.isSafeInteger(item.cents) && item.cents > 0), "valor");
    ensure(item.due === "" || isDate(item.due), "vencimento");
    ensure(typeof item.confirmed === "boolean" && !(item.confirmed && item.cents === null), "confirmação");
    ensure(typeof item.reference === "string" && isDate(item.reference + "-01"), "mês");
    const paid = item.payment;
    ensure(paid === null || (paid && isDate(paid.date) && item.cents !== null &&
      (paid.debit === 0 || paid.debit === item.cents)), "pagamento");
    return {
      id: item.id, name: item.name, icon: item.icon, cents: item.cents, due: item.due,
      confirmed: item.confirmed, reference: item.reference,
      payment: paid && {date: paid.date, debit: paid.debit}
    };
  });
  return {version: stateVersion, balance: data.balance, lastExport: data.lastExport, expenses};
}

function serializeState(state) {
  return JSON.stringify(state);
}

// Avisa após sete dias sem cópia. Sem despesas, não há o que perder.
function isBackupDue(state, today) {
  if (!state.expenses.length) return false;
  return !state.lastExport || Date.parse(today) - Date.parse(state.lastExport) >= 7 * 86400000;
}
