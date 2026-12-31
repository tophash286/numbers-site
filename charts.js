"use strict";

// Tela Gráficos. Usa as funções de app.js e as regras de history.js.
const chartsScreen = byId("charts");
const pastMonth = byId("pastMonth");
const pastAmount = byId("pastAmount");
let chartKey = null;
let chartYears = 0;
let chartMonth = null;

const monthDate = reference => new Date(Number(reference.slice(0, 4)), Number(reference.slice(5)) - 1, 1);
const shortMonth = new Intl.DateTimeFormat("pt-BR", {month: "short"});
function monthName(reference) {
  const title = monthFormat.format(monthDate(reference)).replace(" de ", " ");
  return title[0].toUpperCase() + title.slice(1);
}
const chartGroups = () => expenseHistories(state, today().slice(0, 7));
const chartGroup = (groups = chartGroups()) => groups.find(group => group.key === chartKey);

function lastChartMonth(group) {
  return [today().slice(0, 7), ...group.values.keys()].reduce((last, month) => month > last ? month : last);
}

function showCharts(open) {
  chartsScreen.hidden = !open;
  byId("dashboard").hidden = open;
  document.querySelector(".top").hidden = open;
  byId(open ? "chartsTab" : "homeTab").setAttribute("aria-current", "page");
  byId(open ? "homeTab" : "chartsTab").removeAttribute("aria-current");
  if (!open) return;
  renderCharts();
  if (chartGroup()) suggestMonth();
}

function renderCharts() {
  const groups = chartGroups();
  byId("chartsEmpty").hidden = !!groups.length;
  byId("chartsContent").hidden = !groups.length;
  if (!groups.length) return;
  if (!chartGroup(groups)) {
    chartKey = groups[0].key;
    chartYears = 0;
    chartMonth = null;
  }
  byId("chartExpense").replaceChildren(...groups.map(({key, name}) => new Option(name, key, false, key === chartKey)));
  const group = chartGroup(groups);
  renderColumns(group);
  renderMonths(group);
  syncPast();
}

function renderColumns(group) {
  const last = addMonths(lastChartMonth(group), -12 * chartYears);
  const months = Array.from({length: 12}, (_, index) => addMonths(last, index - 11));
  const known = months.filter(month => group.values.has(month));
  const values = known.map(month => group.values.get(month));
  if (!months.includes(chartMonth)) chartMonth = known.at(-1) ?? null;

  byId("chartOlder").disabled = ![...group.values.keys()].some(month => month < months[0]);
  byId("chartNewer").disabled = !chartYears;
  const chosen = group.values.get(chartMonth);
  byId("chartValue").textContent = chosen === undefined ? "Sem valor" : money(chosen);
  byId("chartValueMonth").textContent = chartMonth ? monthName(chartMonth) : "Nenhum valor confirmado neste período";
  byId("chartStats").hidden = !known.length;
  if (known.length) {
    const total = values.reduce((sum, cents) => sum + cents, 0);
    byId("chartAverageLabel").textContent = "Média · " + known.length + (known.length === 1 ? " mês" : " meses");
    byId("chartAverage").textContent = money(total / known.length);
    byId("chartLowest").textContent = money(Math.min(...values));
    byId("chartHighest").textContent = money(Math.max(...values));
  }

  const ticks = axisTicks(Math.max(0, ...values));
  const top = ticks.at(-1);
  byId("chartAxis").replaceChildren(...ticks.map(cents => {
    const line = document.createElement("span");
    line.style.bottom = cents / top * 100 + "%";
    line.textContent = money(cents);
    return line;
  }));
  byId("chartColumns").replaceChildren(...months.map((month, index) => {
    const cents = group.values.get(month);
    const column = document.createElement("button");
    column.className = "chart-column";
    column.dataset.month = month;
    column.setAttribute("aria-label", monthName(month) + ", " + (cents === undefined ? "sem valor" : money(cents)));
    column.setAttribute("aria-pressed", String(month === chartMonth));
    const plot = document.createElement("span");
    plot.className = "chart-plot";
    if (cents !== undefined) {
      const bar = document.createElement("span");
      bar.style.height = cents / top * 100 + "%";
      plot.append(bar);
    }
    const label = document.createElement("span");
    label.textContent = shortMonth.format(monthDate(month)).replace(".", "");
    const year = document.createElement("span");
    year.textContent = index === 0 || month.endsWith("-01") ? month.slice(0, 4) : "";
    column.append(plot, label, year);
    column.onclick = () => {
      chartMonth = month;
      // Tocar em um mês vazio já o escolhe para registrar.
      if (pastEntry(group, month, today().slice(0, 7)) === "add") pastMonth.value = month;
      renderCharts();
      chartsScreen.querySelector('[data-month="' + month + '"]').focus();
    };
    return column;
  }));
}

function renderMonths(group) {
  const items = [...group.items].sort((a, b) => b.reference.localeCompare(a.reference));
  byId("chartMonths").replaceChildren(...items.map(item => {
    const row = document.createElement("button");
    const name = document.createElement("span");
    const status = document.createElement("span");
    const amount = document.createElement("strong");
    name.textContent = monthName(item.reference);
    status.textContent = item.payment ? "Paga" : item.cents === null ? "Sem valor" : item.confirmed ? "Pendente" : "Estimada";
    amount.textContent = money(item.cents);
    row.append(name, status, amount);
    row.onclick = () => {
      const date = monthDate(item.reference);
      month.setFullYear(date.getFullYear(), date.getMonth(), 1);
      showCharts(false);
      render();
      openEditor(item, true);
    };
    return row;
  }));
}

const pastProblems = {
  outside: "Escolha um mês antes do atual. A despesa deste mês entra pela lista de despesas.",
  open: "Este mês está pendente. Toque nele em Todos os meses para confirmar e pagar.",
  paid: "Este mês já tem pagamento. Toque nele em Todos os meses para ver."
};

function syncPast() {
  const group = chartGroup();
  const action = group && pastMonth.value ? pastEntry(group, pastMonth.value, today().slice(0, 7)) : "add";
  pastMonth.setCustomValidity(pastProblems[action] ?? "");
  byId("pastNote").textContent = pastProblems[action] ?? "Entra como já pago. O saldo atual e o previsto não mudam.";
  byId("pastNote").classList.toggle("alert", action in pastProblems);
  byId("pastSave").textContent = action === "replace" ? "Substituir " + money(group.values.get(pastMonth.value)) : "Registrar";
}

function suggestMonth(from = addMonths(today().slice(0, 7), -1)) {
  pastMonth.value = emptyMonth(chartGroup(), from);
  syncPast();
}

byId("chartExpense").onchange = event => {
  chartKey = event.target.value;
  chartYears = 0;
  chartMonth = null;
  pastAmount.value = "";
  pastAmount.setCustomValidity("");
  renderCharts();
  suggestMonth();
};
byId("chartOlder").onclick = () => { chartYears++; renderCharts(); };
byId("chartNewer").onclick = () => { chartYears--; renderCharts(); };
pastMonth.oninput = syncPast;
pastAmount.oninput = () => pastAmount.setCustomValidity("");
byId("pastForm").onsubmit = event => {
  event.preventDefault();
  const cents = readMoney(pastAmount);
  syncPast();
  if (!byId("pastForm").reportValidity()) return;
  const reference = pastMonth.value;
  const saved = commit(monthName(reference) + " · Valor registrado", next =>
    registerPast(next, chartKey, reference, cents, today(), newId()));
  if (!saved) return;
  pastAmount.value = "";
  chartMonth = reference;
  chartYears = Math.floor(monthsBetween(reference, lastChartMonth(chartGroup())) / 12);
  renderCharts();
  suggestMonth(reference);
};
byId("chartsTab").onclick = () => showCharts(true);
byId("homeTab").addEventListener("click", () => showCharts(false));
byId("add").addEventListener("click", () => showCharts(false));
