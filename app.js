"use strict";

const byId = id => document.getElementById(id);
const dialog = byId("expenseModal");
const balanceModal = byId("balanceModal");
const balanceInput = byId("newBalanceInput");
const pad = number => String(number).padStart(2, "0");
const monthKey = date => date.getFullYear() + "-" + pad(date.getMonth() + 1);
const today = (date = new Date()) => monthKey(date) + "-" + pad(date.getDate());
const shortDate = iso => iso.split("-").reverse().slice(0, 2).join("/");
const monthFormat = new Intl.DateTimeFormat("pt-BR", {month: "long", year: "numeric"});
const currency = new Intl.NumberFormat("pt-BR");
const now = new Date();
const month = new Date(now.getFullYear(), now.getMonth(), 1);
let balance = 185000;
let editing = null;
let toastTimer;
let lockUntil = 0;

// O saldo inicial já reflete as três despesas quitadas.
function example(name, icon, cents, day, confirmed = true, paid = false) {
  const reference = monthKey(month);
  const due = reference + "-" + pad(day);
  const payment = paid ? {date: due > today() ? today() : due, debit: cents} : null;
  return {name, icon, cents, due, confirmed, reference, payment};
}

const expenses = [
  example("Água", "water", 2500, 20),
  example("Veículo", "car", 25000, 26),
  example("Luz", "power", 7000, 28, false),
  example("Aluguel", "home", 80000, 5, true, true),
  example("Internet", "wifi", 3500, 10, true, true),
  example("Celular", "phone", 4000, 15, true, true)
];

function money(cents) {
  if (cents === null) return "—";
  return currency.format(Math.ceil(cents / 100) || 0) + " €";
}

// Gastos fictícios anteriores à abertura do painel, já refletidos no saldo.
const budgets = [
  {name: "Supermercado", limit: 40000, initialSpent: 22000},
  {name: "Combustível", limit: 15000, initialSpent: 12000}
];
function renderBudgets({categories}) {
  const container = byId("budgets");
  container.replaceChildren();
  for (const {name, limit, spent, remaining} of categories) {
    const header = document.createElement("div");
    const values = document.createElement("span");
    const amount = document.createElement("strong");
    amount.textContent = money(remaining);
    values.append(amount, " restantes de " + money(limit));
    if (spent > limit) values.append(" · Excesso de " + money(spent - limit));
    header.append(name, values);
    const bar = document.createElement("progress");
    bar.max = limit;
    bar.value = remaining;
    bar.setAttribute("aria-label", "Disponível para " + name);
    bar.setAttribute("aria-valuetext", values.textContent);
    bar.classList.toggle("low", remaining <= limit / 5);
    container.append(header, bar);
  }
}

function statusOf(item) {
  if (item.payment) return ["success", "Quitada"];
  const note = item.cents === null ? "Sem valor" : item.confirmed ? "" : "Estimada";
  if (item.due && item.due < today()) {
    return ["danger", ["Venceu em " + shortDate(item.due), note].filter(Boolean).join(" · ")];
  }
  const date = item.due ? "Vence em " + shortDate(item.due) : "Sem vencimento";
  return [note ? "neutral" : "warning", [note, date].filter(Boolean).join(" · ")];
}

function renderRow(item) {
  const row = byId("row").content.firstElementChild.cloneNode(true);
  const [tone, label] = statusOf(item);
  const action = row.querySelector(".action");
  const options = row.querySelector(".options");
  row.classList.toggle("paid", !!item.payment);
  row.querySelector("use").setAttribute("href", "#" + item.icon);
  row.querySelector(".bill-icon").classList.add("badge-" + tone);
  row.querySelector(".bill-name").textContent = item.name;
  row.querySelector(".bill-amount").textContent = money(item.cents);
  const badge = row.querySelector(".badge");
  badge.classList.add("badge-" + tone);
  badge.textContent = label;
  const canPay = !item.payment && item.cents !== null;
  action.title = canPay ? "Registrar pagamento" : "Ver detalhes";
  action.setAttribute("aria-label", [action.title, item.name, money(item.cents), label].join(", "));
  row.onclick = event => {
    if (options.contains(event.target)) return;
    // Impede que um toque duplo pague a linha que acabou de subir.
    if (event.detail > 1 || (canPay && Date.now() < lockUntil)) return;
    if (canPay) pay(item, item.cents);
    else openEditor(item);
  };
  options.setAttribute("aria-label", "Opções de " + item.name);
  options.onclick = () => openEditor(item);
  byId(item.payment ? "paid" : "pending").append(row);
}

function render() {
  const title = monthFormat.format(month).replace(" de ", " ");
  for (const heading of document.querySelectorAll(".month-title")) {
    heading.textContent = title[0].toUpperCase() + title.slice(1);
  }
  byId("balance").textContent = money(balance);
  byId("pending").replaceChildren();
  byId("paid").replaceChildren();
  const reference = monthKey(month);
  const {items, forecast, partial} = monthlyExpenses(expenses, reference, balance);
  byId("forecast").textContent = money(forecast);
  byId("partial").hidden = !partial;
  renderBudgets(monthlyBudgets(budgets, reference, monthKey(now)));
  items.forEach(renderRow);
  for (const id of ["pending", "paid"]) {
    if (byId(id).childElementCount) continue;
    const message = document.createElement("p");
    message.textContent = id === "pending" ? "Nenhuma despesa pendente." : "Nenhuma despesa quitada.";
    byId(id).append(message);
  }
}

function finish(message) {
  document.querySelector("dialog[open]")?.close();
  render();
  const toast = byId("toast");
  toast.textContent = message;
  toast.classList.add("show");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toast.classList.remove("show"), 2400);
}

function pay(item, debit) {
  if (item.payment || item.cents === null) return;
  item.payment = {date: today(), debit};
  balance -= debit;
  lockUntil = Date.now() + 450;
  finish(item.name + (debit ? " · Pagamento registrado" : " · Quitada sem novo desconto"));
}

function syncFields() {
  const hasValue = !!byId("amount").value.trim();
  byId("kindField").hidden = !hasValue || !!editing?.payment;
  byId("already").hidden = !editing || !!editing.payment || !hasValue || !byId("confirmed").checked;
  byId("amount").setCustomValidity("");
}

const due = byId("due");
const picker = byId("picker");

// O calendário valida e armazena a data ISO. O campo visível sempre usa dia/mês/ano.
function showDueDate() {
  due.value = picker.value.split("-").reverse().join("/");
  due.setCustomValidity("");
}
picker.oninput = showDueDate;
picker.onchange = showDueDate;
picker.onclick = () => picker.showPicker?.();
due.oninput = () => {
  const digits = due.value.replace(/\D/g, "").slice(0, 8);
  const position = due.value.slice(0, due.selectionStart).replace(/\D/g, "").length;
  due.value = digits.replace(/^(\d{2})(\d)/, "$1/$2").replace(/^(\d{2}\/\d{2})(\d)/, "$1/$2");
  const cursor = position + Number(position > 2) + Number(position > 4);
  due.setSelectionRange(cursor, cursor);
  picker.value = digits.length === 8 ? due.value.split("/").reverse().join("-") : "";
  due.setCustomValidity(digits && !picker.value ? "Informe uma data válida em DD/MM/AAAA." : "");
};

function openEditor(item) {
  editing = item;
  const payment = item?.payment;
  byId("title").textContent = payment ? "Despesa quitada" : item ? "Editar despesa" : "Nova despesa";
  byId("reference").textContent = "Referência · " + byId("month").textContent;
  byId("description").value = item?.name ?? "";
  byId("amount").value = item?.cents == null ? "" : String(item.cents / 100).replace(".", ",");
  byId(item?.cents && !item.confirmed ? "estimate" : "confirmed").checked = true;
  picker.value = item?.due ?? "";
  picker.parentElement.hidden = !!payment;
  showDueDate();
  for (const input of dialog.querySelectorAll("input")) input.readOnly = !!payment;
  byId("payment").textContent = payment
    ? "Registrada em " + payment.date.split("-").reverse().join("/") +
      (payment.debit ? " · Desfaça o pagamento para editar." : " · Sem desconto no saldo.")
    : "";
  byId("save").textContent = payment ? "Desfazer pagamento" : "Salvar";
  syncFields();
  dialog.showModal();
}

function readMoney(input) {
  const isBalance = input === balanceInput;
  const cents = parseCents(input.value, isBalance ? {allowNegative: true, maxDigits: 12} : {});
  if (Number.isNaN(cents) || (isBalance && cents === null)) {
    input.setCustomValidity("Confira o valor. Use, por exemplo, 1.850,50 ou 1850.50.");
  } else if (!isBalance && cents === 0) {
    input.setCustomValidity("Informe um valor positivo ou deixe em branco.");
  } else {
    input.setCustomValidity("");
  }
  return cents;
}

let balanceEdited = false;
balanceInput.oninput = () => {
  balanceEdited = true;
  balanceInput.setCustomValidity("");
};
byId("openBalanceModal").onclick = () => {
  balanceEdited = false;
  balanceInput.setCustomValidity("");
  balanceInput.value = String(Math.ceil(balance / 100));
  balanceModal.showModal();
  balanceInput.select();
};
byId("cancelBalance").onclick = () => balanceModal.close();
byId("balanceForm").onsubmit = event => {
  event.preventDefault();
  if (!balanceEdited) return balanceModal.close();
  const cents = readMoney(balanceInput);
  if (!balanceInput.reportValidity()) return;
  balance = cents;
  finish("Saldo atualizado");
};

function saveExpense(alreadyPaid) {
  const cents = readMoney(byId("amount"));
  if (!byId("editor").reportValidity()) return;
  const item = editing ?? {reference: monthKey(month), icon: "receipt", payment: null};
  item.name = byId("description").value.trim();
  item.cents = cents;
  item.confirmed = cents !== null && byId("confirmed").checked;
  item.due = picker.value;
  if (!editing) expenses.push(item);
  if (alreadyPaid && item.confirmed) pay(item, 0);
  else finish("Despesa salva");
}

byId("editor").onsubmit = event => {
  event.preventDefault();
  if (editing?.payment) {
    balance += editing.payment.debit;
    editing.payment = null;
    finish("Pagamento desfeito");
  } else saveExpense(false);
};
byId("amount").oninput = syncFields;
byId("kindField").onchange = syncFields;
byId("already").onclick = () => saveExpense(true);
byId("cancel").onclick = () => dialog.close();
byId("add").onclick = () => openEditor(null);
for (const button of document.querySelectorAll("[data-step]")) {
  button.onclick = () => {
    month.setMonth(month.getMonth() + Number(button.dataset.step));
    render();
  };
}
window.addEventListener("focus", render);
render();
