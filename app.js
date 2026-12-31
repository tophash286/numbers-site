"use strict";

const byId = id => document.getElementById(id);
const dialog = byId("expenseModal");
const balanceModal = byId("balanceModal");
const removeModal = byId("removeModal");
const balanceInput = byId("newBalanceInput");
const pad = number => String(number).padStart(2, "0");
const monthKey = date => date.getFullYear() + "-" + pad(date.getMonth() + 1);
const today = (date = new Date()) => monthKey(date) + "-" + pad(date.getDate());
const monthFormat = new Intl.DateTimeFormat("pt-BR", {month: "long", year: "numeric"});
const currency = new Intl.NumberFormat("pt-BR");
const now = new Date();
const month = new Date(now.getFullYear(), now.getMonth(), 1);
// Com ?exemplo no endereço, usa dados fictícios em memória e não lê nem grava nada.
const demo = new URLSearchParams(location.search).has("exemplo");
let state = emptyState();
let savedText = null;
let unreadable = false;
let editing = null;
let toastTimer;
let lockUntil = 0;
let filter = null;

const newId = () => Date.now().toString(36) + "-" + Math.random().toString(36).slice(2, 10);

// O saldo do exemplo já reflete as três despesas quitadas.
function example(name, icon, cents, day, confirmed = true, paid = false) {
  const reference = monthKey(month);
  const due = reference + "-" + pad(day);
  const payment = paid ? {date: due > today() ? today() : due, debit: cents} : null;
  return {id: newId(), name, icon, cents, due, confirmed, duePredicted: false, reference, series: null, payment};
}

function exampleState() {
  return {...emptyState(), balance: 185000, expenses: [
    example("Água", "water", 2500, 20),
    example("Veículo", "car", 25000, 26),
    example("Luz", "power", 7000, 28, false),
    example("Aluguel", "home", 80000, 5, true, true),
    example("Internet", "wifi", 3500, 10, true, true),
    example("Celular", "phone", 4000, 15, true, true)
  ]};
}

function load() {
  if (demo) {
    state = exampleState();
    return;
  }
  try {
    savedText = localStorage.getItem(storageKey);
    state = savedText === null ? emptyState() : parseState(savedText);
    unreadable = false;
  } catch {
    // Mantém intacto o que está gravado até a pessoa restaurar um backup.
    state = emptyState();
    unreadable = true;
  }
}

// Grava antes de mostrar. Se falhar, a tela e os campos ficam como estavam.
function write(next) {
  if (demo) return true;
  const text = serializeState(next);
  try {
    localStorage.setItem(storageKey, text);
    if (localStorage.getItem(storageKey) !== text) throw Error("Gravação não confirmada");
  } catch {
    alert("Não foi possível salvar. Nada foi alterado.");
    return false;
  }
  savedText = text;
  return true;
}

function changedElsewhere() {
  return !demo && localStorage.getItem(storageKey) !== savedText;
}

function commit(message, change) {
  if (unreadable) {
    alert("Os dados gravados não puderam ser lidos. Restaure um backup antes de continuar.");
    return false;
  }
  if (changedElsewhere()) {
    load();
    finish("Os dados mudaram em outra janela. Confira e repita.");
    return false;
  }
  const next = structuredClone(state);
  change(next);
  if (!write(next)) return false;
  state = next;
  finish(message);
  return true;
}

// Os centavos ficam guardados. Só a tela arredonda, sempre para o lado prudente.
function euros(cents, round) {
  return currency.format(round(cents / 100) || 0) + " €";
}
const money = cents => cents === null ? "—" : euros(cents, Math.ceil);
const available = cents => euros(cents, Math.floor);
const editable = cents => String(cents / 100).replace(".", ",");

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
  const date = !item.due ? "Sem vencimento"
    : item.duePredicted ? "Previsto para " + item.due.slice(8) + "/" + item.due.slice(5, 7)
    : dueText(item.due, today());
  const tone = isLate(item, today()) ? "danger"
    : item.cents === null ? "missing" : item.confirmed ? "warning" : "neutral";
  return [tone, [date, note].filter(Boolean).join(" · ")];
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
  // Só um valor confirmado pode ser pago. Sem confirmação, o toque abre a fatura.
  const canPay = !item.payment && item.confirmed;
  action.title = canPay ? "Registrar pagamento" : item.payment ? "Ver detalhes" : "Confirmar fatura";
  action.setAttribute("aria-label", [action.title, item.name, money(item.cents), label].join(", "));
  row.onclick = event => {
    if (options.contains(event.target)) return;
    // Impede que um toque duplo pague a linha que acabou de subir.
    if (event.detail > 1 || (canPay && Date.now() < lockUntil)) return;
    if (canPay) pay(item);
    else openEditor(item, true);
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
  const reference = monthKey(month);
  const summary = monthlyExpenses(expensesUntil(state, reference), reference, state.balance);
  byId("balance").textContent = available(state.balance);
  byId("paidTotal").textContent = money(summary.paidTotal);
  byId("pendingTotal").textContent = money(summary.pendingTotal);
  byId("pendingLabel").textContent = summary.partial ? "Pendente parcial" : "Pendente";
  byId("forecast").textContent = available(summary.forecast);
  const {earlierTotal} = summary;
  const missing = summary.missing + summary.earlierMissing;
  byId("earlier").hidden = !earlierTotal;
  byId("earlier").textContent = "Já desconta " + money(earlierTotal) + " de meses anteriores";
  byId("partial").hidden = !missing;
  byId("partial").textContent = " · " + missing + " sem valor";
  byId("budgetPanel").hidden = !demo || !!filter;
  if (demo) renderBudgets(monthlyBudgets(budgets, reference, monthKey(now)));
  const lists = splitExpenses(summary.items, filter, today());
  byId("pendingTitle").textContent = filter === "late" ? "Atrasadas" : "Pendentes";
  for (const id of ["pending", "paid"]) {
    const list = lists[id];
    byId(id).replaceChildren();
    byId(id + "Section").hidden = !list;
    if (!list) continue;
    byId(id + "Count").textContent = list.length;
    list.forEach(renderRow);
    if (list.length) continue;
    const message = document.createElement("p");
    message.className = "empty-state";
    message.textContent = id === "paid" ? "Nenhuma despesa quitada."
      : filter === "late" ? "Tudo em dia! Nenhuma despesa atrasada."
      : state.expenses.length ? "Nenhuma despesa pendente." : "Toque em + para incluir a primeira despesa.";
    byId(id).append(message);
  }
  for (const chip of document.querySelectorAll("[data-filter]")) {
    chip.setAttribute("aria-pressed", String(chip.dataset.filter === filter));
  }
  renderBackup();
  if (!byId("charts").hidden) renderCharts();
}

function renderBackup() {
  byId("demoNote").hidden = !demo;
  byId("exportData").disabled = demo;
  byId("importData").disabled = demo;
  const status = byId("backupStatus");
  const last = state.lastExport
    ? "Último backup em " + state.lastExport.split("-").reverse().join("/") + "."
    : "Nenhum backup ainda.";
  const due = isBackupDue(state, today());
  status.textContent = unreadable
    ? "Os dados gravados não puderam ser lidos. Restaure um backup em Mais opções."
    : last + (due ? " Exporte uma cópia em Mais opções." : "");
  status.hidden = demo;
  // O rodapé fica depois da lista. No topo, o aviso é visto ao abrir e já exporta.
  const notice = byId("backupNotice");
  const days = Math.round((Date.parse(today()) - Date.parse(state.lastExport)) / 86400000);
  notice.hidden = demo || unreadable || !due;
  notice.textContent = (state.lastExport ? "Último backup há " + days + " dias" : "Nenhum backup ainda") +
    " · Toque para exportar";
  status.classList.toggle("alert", due || unreadable);
  byId("more").classList.toggle("alert", !demo && (due || unreadable));
}

function finish(message) {
  document.querySelector("dialog[open]")?.close();
  render();
  notify(message);
}

function notify(message) {
  const toast = byId("toast");
  toast.textContent = message;
  toast.classList.add("show");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toast.classList.remove("show"), 2400);
}

function applyPayment(target, item, debit) {
  item.payment = {date: today(), debit};
  target.balance -= debit;
}

function pay(target) {
  const paid = commit(target.name + " · Pagamento registrado", next => {
    const item = takeExpense(next, target);
    if (item && !item.payment && item.confirmed) applyPayment(next, item, item.cents);
  });
  if (paid) lockUntil = Date.now() + 450;
}

function syncFields() {
  const hasValue = !!byId("amount").value.trim();
  byId("kindField").hidden = !hasValue || !!editing?.payment;
  // Confirmar e pagar são passos separados. "Já pago" só aparece depois de a confirmação estar salva.
  byId("already").hidden = !editing?.confirmed || !!editing.payment || !hasValue || !byId("confirmed").checked;
  byId("amount").setCustomValidity("");
  syncRepeat(hasValue);
  byId("save").textContent = editing?.payment ? "Desfazer pagamento"
    : editing && !editing.confirmed && hasValue && byId("confirmed").checked ? "Confirmar fatura" : "Salvar";
}

// Diz se salvar cria ou altera a série, além da despesa aberta.
const changesSeries = () => editing?.series ? byId("following").checked : byId("repeat").checked;

function syncRepeat(hasValue) {
  const inSeries = !!editing?.series;
  const active = changesSeries();
  byId("scopeField").hidden = !inSeries || !!editing.payment;
  byId("repeatField").hidden = !!editing?.payment || (inSeries && !active);
  byId("repeatLabel").hidden = inSeries;
  byId("fixedLabel").hidden = !active || !hasValue;
  byId("repeatNote").hidden = !active;
  byId("repeatNote").textContent = !hasValue ? "Os próximos meses virão sem valor."
    : byId("fixed").checked ? "Os próximos meses já virão confirmados com este valor."
    : "Os próximos meses virão estimados com este valor.";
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

function openEditor(item, confirming = false) {
  editing = item;
  const payment = item?.payment;
  byId("title").textContent = payment ? "Despesa quitada" : item ? "Editar despesa" : "Nova despesa";
  byId("reference").textContent = "Referência · " + byId("month").textContent + (item?.series ? " · Mensal" : "");
  byId("description").value = item?.name ?? "";
  byId("amount").value = item?.cents == null ? "" : editable(item.cents);
  byId(item?.cents && !item.confirmed && !confirming ? "estimate" : "confirmed").checked = true;
  picker.value = item?.due ?? "";
  picker.parentElement.hidden = !!payment;
  showDueDate();
  for (const input of dialog.querySelectorAll("input")) input.readOnly = !!payment;
  byId("payment").textContent = payment
    ? "Registrada em " + payment.date.split("-").reverse().join("/") +
      (payment.debit ? " · Desfaça o pagamento para editar." : " · Sem desconto no saldo.")
    : "";
  byId("onlyThis").checked = true;
  byId("repeat").checked = false;
  byId("fixed").checked = !!state.series.find(series => series.id === item?.series)?.fixed;
  byId("remove").hidden = !item || !!payment;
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

balanceInput.oninput = () => balanceInput.setCustomValidity("");
byId("openBalanceModal").onclick = () => {
  balanceInput.setCustomValidity("");
  balanceInput.value = editable(state.balance);
  balanceModal.showModal();
  balanceInput.select();
};
byId("cancelBalance").onclick = () => balanceModal.close();
byId("balanceForm").onsubmit = event => {
  event.preventDefault();
  const cents = readMoney(balanceInput);
  if (!balanceInput.reportValidity()) return;
  commit("Saldo atualizado", next => { next.balance = cents; });
};

function saveExpense(alreadyPaid) {
  const cents = readMoney(byId("amount"));
  const repeats = changesSeries();
  if (repeats && !due.validationMessage && picker.value &&
      Math.abs(monthsBetween(editing?.reference ?? monthKey(month), picker.value)) > 12) {
    due.setCustomValidity("Para repetir, use um vencimento a até 12 meses do mês da despesa.");
  }
  if (!byId("editor").reportValidity()) return;
  const fields = {
    name: byId("description").value.trim(),
    cents,
    confirmed: cents !== null && byId("confirmed").checked,
    due: picker.value
  };
  // Quem só corrige a estimativa não confirma a data prevista.
  fields.duePredicted = !!editing?.duePredicted && !fields.confirmed && fields.due === editing.due;
  const settle = alreadyPaid && fields.confirmed;
  const confirms = !!editing && !editing.confirmed && fields.confirmed;
  const message = settle ? fields.name + " · Quitada sem novo desconto"
    : confirms ? fields.name + " · Fatura confirmada" : "Despesa salva";
  const saved = commit(message, next => {
    let item = editing && takeExpense(next, editing);
    if (!item) {
      item = {id: newId(), reference: monthKey(month), icon: "receipt", series: null, payment: null};
      next.expenses.push(item);
    }
    Object.assign(item, fields);
    if (repeats) startSeries(next, item, byId("fixed").checked, newId());
    if (settle) applyPayment(next, item, 0);
  });
  // Impede que um toque duplo em Confirmar fatura pague a linha que ficou por baixo.
  if (saved && confirms) lockUntil = Date.now() + 450;
}

function undoPayment(target) {
  commit("Pagamento desfeito", next => {
    const item = takeExpense(next, target);
    if (!item?.payment) return;
    next.balance += item.payment.debit;
    item.payment = null;
  });
}

byId("editor").onsubmit = event => {
  event.preventDefault();
  if (editing?.payment) undoPayment(editing);
  else saveExpense(false);
};
byId("amount").oninput = syncFields;
for (const id of ["kindField", "scopeField", "repeatField"]) {
  byId(id).addEventListener("change", () => {
    due.setCustomValidity(due.value && !picker.value ? due.validationMessage : "");
    syncFields();
  });
}
byId("already").onclick = () => saveExpense(true);
byId("cancel").onclick = () => dialog.close();

// A exclusão não altera o saldo. Uma despesa quitada precisa antes ter o pagamento desfeito.
byId("remove").onclick = () => {
  const {name, series} = editing;
  const kept = series ? paidLater(state, editing).length : 0;
  dialog.close();
  byId("removeTitle").textContent = "Excluir " + name + "?";
  byId("removeNote").textContent = "O saldo não muda. Não é possível recuperar pelo aplicativo." +
    (series ? " Os meses anteriores ficam." : "") +
    (kept ? " Pagamentos já feitos em meses seguintes também ficam: " + kept + "." : "");
  byId("removeOne").textContent = series ? "Excluir apenas esta ocorrência" : "Excluir";
  byId("removeAll").hidden = !series;
  removeModal.showModal();
};
function confirmRemoval(remove) {
  commit(editing.name + " · Excluída", next => {
    const item = takeExpense(next, editing);
    if (item && !item.payment) remove(next, item);
  });
}
byId("removeOne").onclick = () => confirmRemoval(removeExpense);
byId("removeAll").onclick = () => confirmRemoval(removeFollowing);
byId("cancelRemove").onclick = () => removeModal.close();
byId("add").onclick = () => openEditor(null);
for (const chip of document.querySelectorAll("[data-filter]")) {
  chip.onclick = () => {
    filter = filter === chip.dataset.filter ? null : chip.dataset.filter;
    render();
  };
}
for (const button of document.querySelectorAll("[data-balance-step]")) {
  button.onclick = () => {
    const cents = readMoney(balanceInput);
    if (balanceInput.reportValidity()) balanceInput.value = editable(cents + Number(button.dataset.balanceStep));
  };
}
for (const button of document.querySelectorAll("[data-step]")) {
  button.onclick = () => {
    month.setMonth(month.getMonth() + Number(button.dataset.step));
    render();
  };
}

function download(file) {
  const link = document.createElement("a");
  link.href = URL.createObjectURL(file);
  link.download = file.name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 60000);
}

// No iPhone, a folha de compartilhamento oferece "Salvar em Arquivos". O destino é escolha da pessoa.
async function exportBackup() {
  const copy = {...state, lastExport: today()};
  const text = unreadable ? savedText ?? "" : serializeState(copy);
  const name = "ac-sistema-backup-" + today() + ".json";
  const file = new File([text], name, {type: "application/json"});
  const data = {files: [file]};
  try {
    if (navigator.share && navigator.canShare?.(data)) await navigator.share(data);
    else download(file);
  } catch (error) {
    if (error.name !== "AbortError") alert("Não foi possível exportar o backup.");
    return;
  }
  if (!unreadable) commit("Backup exportado", next => { next.lastExport = copy.lastExport; });
}
byId("exportData").onclick = exportBackup;
byId("backupNotice").onclick = async event => {
  // Um toque duplo não pode abrir duas exportações.
  const notice = event.currentTarget;
  notice.disabled = true;
  await exportBackup();
  notice.disabled = false;
};

byId("importData").onclick = () => byId("backupFile").click();
byId("backupFile").onchange = async event => {
  const [file] = event.target.files;
  if (!file) return;
  let restored;
  try {
    restored = parseState(await file.text());
  } catch {
    alert("Este arquivo não é um backup válido. Nada foi alterado.");
    return;
  } finally {
    event.target.value = "";
  }
  const question = "Backup com " + restored.expenses.length + " despesas e saldo de " +
    available(restored.balance) + ". Substituir tudo o que está neste aparelho?";
  if (!confirm(question) || !write(restored)) return;
  state = restored;
  unreadable = false;
  finish("Backup restaurado");
};

function refresh() {
  if (!document.querySelector("dialog[open]") && changedElsewhere()) load();
  render();
}

if (!demo) navigator.storage?.persist?.();
window.addEventListener("focus", refresh);
window.addEventListener("storage", refresh);
load();
render();
