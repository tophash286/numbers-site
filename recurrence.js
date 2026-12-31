"use strict";

// Despesas mensais. Sem acesso à interface.
// Uma série vale de "start" até antes de "until". Vazio significa sem término.
// O mês só é gravado quando a pessoa mexe nele. Antes disso, é calculado a partir da série.

function addMonths(reference, count) {
  const [year, month] = reference.split("-").map(Number);
  return new Date(Date.UTC(year, month - 1 + count, 1)).toISOString().slice(0, 7);
}

function monthsBetween(from, to) {
  const index = reference => Number(reference.slice(0, 4)) * 12 + Number(reference.slice(5, 7));
  return index(to) - index(from);
}

// O dia 31 vira o último dia nos meses curtos e volta a 31 nos demais.
function dueIn(series, reference) {
  if (!series.day) return "";
  const month = addMonths(reference, series.offset);
  const last = new Date(Date.parse(addMonths(month, 1) + "-01T00:00:00Z") - 86400000).getUTCDate();
  return month + "-" + String(Math.min(series.day, last)).padStart(2, "0");
}

const covers = (series, reference) =>
  series.start <= reference && (!series.until || reference < series.until) && !series.skips.includes(reference);

function planned(series, reference) {
  const due = dueIn(series, reference);
  return {
    id: series.id + "@" + reference, name: series.name, icon: series.icon, cents: series.cents, due,
    confirmed: series.fixed, duePredicted: !!due && !series.fixed, reference, series: series.id, payment: null
  };
}

// Pelo mês gravado, que identifica cada repetição. Para a tela, use expensesUntil.
function expensesIn(state, reference) {
  const saved = state.expenses.filter(item => item.reference === reference);
  return [...saved, ...state.series
    .filter(series => covers(series, reference) && !saved.some(item => item.series === series.id))
    .map(series => planned(series, reference))];
}

// Tudo o que vence até o mês indicado. Inclui os meses das séries que ninguém abriu.
function expensesUntil(state, month) {
  const items = state.expenses.filter(item => monthOf(item) <= month);
  const saved = new Set(state.expenses.map(item => item.series + "@" + item.reference));
  for (const series of state.series) {
    // A fatura de um mês pode vencer em outro. A série guarda essa distância.
    const last = addMonths(month, series.day ? -series.offset : 0);
    for (let current = series.start; current <= last; current = addMonths(current, 1)) {
      if (covers(series, current) && !saved.has(series.id + "@" + current)) items.push(planned(series, current));
    }
  }
  return items;
}

// Devolve a despesa gravada. Se ela ainda era só calculada, passa a fazer parte do estado.
function takeExpense(state, {id, reference}) {
  const saved = state.expenses.find(item => item.id === id);
  if (saved) return saved;
  const item = expensesIn(state, reference).find(item => item.id === id);
  if (item) state.expenses.push(item);
  return item;
}

// Encerra a série antes do mês indicado. Uma série que não cobre nenhum mês é descartada.
function closeSeries(state, series, reference) {
  series.until = reference;
  series.skips = series.skips.filter(month => month < reference);
  state.series = state.series.filter(item => !item.until || item.start < item.until);
}

// Repete a despesa a partir do mês dela. Se já havia série, os meses anteriores ficam na antiga.
// Meses seguintes já gravados, pagos ou editados, não mudam. Só passam a pertencer à nova.
function startSeries(state, item, fixed, id) {
  const old = state.series.find(series => series.id === item.series);
  const sameDue = old && item.due === dueIn(old, item.reference);
  const next = {
    id, name: item.name, icon: item.icon, cents: item.cents, fixed: fixed && item.cents !== null,
    day: sameDue ? old.day : Number(item.due.slice(8)),
    offset: sameDue ? old.offset : item.due ? monthsBetween(item.reference, item.due) : 0,
    start: item.reference, until: old ? old.until : "",
    skips: old ? old.skips.filter(month => month > item.reference) : []
  };
  if (old) {
    for (const other of state.expenses) {
      if (other.series === old.id && other.reference >= item.reference) other.series = id;
    }
    closeSeries(state, old, item.reference);
  }
  item.series = id;
  state.series.push(next);
}

function removeExpense(state, item) {
  state.expenses = state.expenses.filter(other => other.id !== item.id);
  state.series.find(series => series.id === item.series)?.skips.push(item.reference);
}

const paidLater = (state, item) => state.expenses.filter(other =>
  other.series === item.series && other.reference > item.reference && other.payment);

// Os pagamentos posteriores ficam, como despesas avulsas.
function removeFollowing(state, item) {
  for (const paid of paidLater(state, item)) paid.series = null;
  state.expenses = state.expenses.filter(other =>
    other.id !== item.id && (other.series !== item.series || other.reference < item.reference));
  closeSeries(state, state.series.find(series => series.id === item.series), item.reference);
}
