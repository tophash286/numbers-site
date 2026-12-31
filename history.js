"use strict";

// Histórico das despesas que mudam de valor. Sem acesso à interface.
// Agrupa pelo nome, porque os meses importados da planilha e os de séries encerradas não têm a mesma série.
const nameKey = name => name.normalize("NFD").replace(/[\u0300-\u036f]/g, "").trim().replace(/\s+/g, " ").toLowerCase();

function expenseHistories(state, current) {
  const groups = new Map();
  const groupOf = ({name, icon}) => {
    const key = nameKey(name);
    if (!groups.has(key)) groups.set(key, {key, name, icon, items: [], values: new Map(), variable: false});
    return groups.get(key);
  };
  for (const series of state.series) {
    const group = groupOf(series);
    Object.assign(group, {name: series.name, icon: series.icon});
    group.variable ||= !series.fixed;
  }
  const later = state.expenses.filter(item => item.reference > current);
  for (const item of [...expensesUntil(state, current), ...later]) {
    const group = groupOf(state.series.find(series => series.id === item.series) ?? item);
    group.items.push(item);
    // Uma estimativa não é um valor que aconteceu.
    if (item.confirmed) group.values.set(item.reference, (group.values.get(item.reference) ?? 0) + item.cents);
  }
  return [...groups.values()]
    .filter(group => group.variable || new Set(group.values.values()).size > 1)
    .sort((a, b) => a.name.localeCompare(b.name, "pt-BR"));
}

// Diz o que registrar um valor faria em um mês. Só "add" e "replace" são permitidos.
// Um mês em aberto fica de fora, para uma conta a pagar não sumir da previsão por engano.
function pastEntry(group, reference, current) {
  if (reference < "2000-01" || reference >= current) return "outside";
  const items = group.items.filter(item => item.reference === reference);
  if (!items.length) return "add";
  if (items.some(item => !item.payment)) return "open";
  return items.length === 1 && items[0].payment.debit === 0 ? "replace" : "paid";
}

// Entra como "Já pago", sem débito. Assim, o saldo e a previsão não mudam.
function registerPast(state, key, reference, cents, today, id) {
  const current = today.slice(0, 7);
  const group = expenseHistories(state, current).find(item => item.key === key);
  const action = group && pastEntry(group, reference, current);
  if (action === "replace") {
    const {id: saved} = group.items.find(item => item.reference === reference);
    state.expenses.find(item => item.id === saved).cents = cents;
  } else if (action === "add") {
    state.expenses.push({
      id, name: group.name, icon: group.icon, cents, due: "", confirmed: true, duePredicted: false,
      reference, series: null, payment: {date: today, debit: 0}
    });
  }
}

// O mês passado mais recente sem nenhuma despesa do grupo, a partir do indicado para trás.
function emptyMonth(group, from) {
  let month = from;
  while (group.items.some(item => item.reference === month)) month = addMonths(month, -1);
  return month;
}

// Marcas redondas do eixo, em centavos, de zero até cobrir o maior valor.
function axisTicks(largest) {
  let step = 100;
  for (let power = 100; largest / step > 4; power *= 10) {
    step = [1, 2, 5, 10].map(factor => factor * power).find(size => largest / size <= 4) ?? step;
  }
  const count = Math.max(1, Math.ceil(largest / step));
  return Array.from({length: count + 1}, (_, index) => index * step);
}
