"use strict";

const byId = id => document.getElementById(id);
const dialog = byId("expenseModal");
const balanceModal = byId("balanceModal");
const removeModal = byId("removeModal");
const rowMenu = byId("rowMenu");
const copiesModal = byId("copiesModal");
const balanceInput = byId("newBalanceInput");
const appVersion = byId("version").textContent.match(/Versão (\d+(?:\.\d+)+)/)[1];
const pad = number => String(number).padStart(2, "0");
const monthKey = date => date.getFullYear() + "-" + pad(date.getMonth() + 1);
const today = (date = new Date()) => monthKey(date) + "-" + pad(date.getDate());
const monthFormat = new Intl.DateTimeFormat("pt-BR", {month: "long", year: "numeric"});
const monthTitle = date => {
  const title = monthFormat.format(date).replace(" de ", " ");
  return title[0].toUpperCase() + title.slice(1);
};
const currency = new Intl.NumberFormat("pt-BR");
const now = new Date();
const month = new Date(now.getFullYear(), now.getMonth(), 1);
// Com ?exemplo no endereço, usa dados fictícios em memória e não lê nem grava nada.
const demo = new URLSearchParams(location.search).has("exemplo");
let state = emptyState();
let savedText = null;
let unreadable = false;
let incomplete = false;
let missing = false;
let copyFailed = false;
let editing = null;
let showsDetails = false;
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
    // Gravar depois de uma leitura incompleta apagaria o que faltou.
    incomplete = savedText !== null && !keepsAll(savedText, state);
    missing = savedText === null && localCopies().list.length > 0;
  } catch {
    // Mantém intacto o que está gravado até a pessoa restaurar um backup.
    state = emptyState();
    unreadable = true;
    incomplete = missing = false;
  }
}

const localCopies = () => readCopies(localStorage.getItem(copiesKey));

// Guarda o texto como está gravado, mesmo que esta versão não consiga lê-lo.
function keepCopy(reason) {
  const {list} = localCopies();
  const text = localStorage.getItem(storageKey);
  const copy = {date: today() + " " + new Date().toTimeString().slice(0, 5), reason, text};
  // Sem espaço para todas, fica só a mais nova.
  for (const next of text === null ? [list] : [addCopy(list, copy), [copy]]) {
    const content = JSON.stringify({version: appVersion, list: next});
    try {
      localStorage.setItem(copiesKey, content);
      if (localStorage.getItem(copiesKey) === content) return true;
    } catch {}
  }
  return false;
}

// Na primeira abertura de cada versão, guarda os dados antes de qualquer gravação.
function protect() {
  if (demo) return;
  try {
    if (localCopies().version !== appVersion) copyFailed = !keepCopy(appVersion);
  } catch {
    copyFailed = true;
  }
}

// Grava antes de mostrar. Se falhar, a tela e os campos ficam como estavam.
function write(next) {
  if (demo) return true;
  const text = serializeState(next);
  try {
    if (!readWhole(text)) throw Error("Esta gravação não poderia ser lida depois");
    localStorage.setItem(storageKey, text);
    if (localStorage.getItem(storageKey) !== text) throw Error("Gravação não confirmada");
  } catch {
    alert("Não foi possível salvar. Nada foi alterado.");
    return false;
  }
  savedText = text;
  missing = false;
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
  if (incomplete) {
    alert("Esta versão não leu todos os dados gravados. Nada foi alterado. Atualize o aplicativo quando houver correção.");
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
  if (item.payment) return ["success", "Quitado"];
  // No atraso, o vermelho cobre a cor da estimativa. Por isso a etiqueta diz a palavra.
  const note = item.cents === null ? "Sem valor"
    : !item.confirmed && isLate(item, today()) ? "Estimada" : "";
  const date = !item.due ? "Sem vencimento"
    : item.duePredicted ? "Estimado para " + item.due.slice(8) + "/" + item.due.slice(5, 7)
    : dueText(item.due, today());
  const tone = isLate(item, today()) ? "danger"
    : item.cents === null ? "missing" : item.confirmed ? "warning" : "neutral";
  return [tone, [date, note].filter(Boolean).join(" · ")];
}

// Na linha, a cor separa os dois. Em texto, aparece no menu e no leitor de tela.
function valueKind(item) {
  if (item.payment || item.cents === null) return "";
  return item.confirmed ? "Valor confirmado" : "Valor estimado";
}

function renderRow(item) {
  const row = byId("row").content.firstElementChild.cloneNode(true);
  const [tone, label] = statusOf(item);
  const led = row.querySelector(".led");
  const options = row.querySelector(".options");
  row.classList.toggle("paid", !!item.payment);
  row.classList.toggle("repeats", !!item.series);
  row.classList.add("tone-" + tone);
  row.querySelector(".bill-name").textContent = item.name;
  row.querySelector(".bill-amount").textContent = money(item.cents);
  row.querySelector(".repeat-icon").toggleAttribute("hidden", !item.series);
  const badge = row.querySelector(".badge");
  badge.textContent = label;
  row.querySelector(".value-kind").textContent = valueKind(item);
  // Só o LED quita. Sem valor confirmado, abre o valor. Aceso, pergunta antes de desfazer.
  const canPay = !item.payment && item.confirmed;
  led.title = canPay ? "Quitar" : item.payment ? "Desfazer quitação" : "Confirmar valor antes de quitar";
  led.setAttribute("aria-label", "Quitar " + item.name);
  led.setAttribute("aria-pressed", String(!!item.payment));
  led.onclick = event => {
    // Impede que um toque duplo aja na linha que acabou de subir.
    if (event.detail > 1 || Date.now() < lockUntil) return;
    if (canPay) pay(item);
    else openEditor(item, true);
  };
  options.setAttribute("aria-label", "Opções de " + item.name);
  options.onclick = () => openRowMenu(item, options);
  byId(item.payment ? "paid" : "pending").append(row);
}

function render() {
  for (const heading of document.querySelectorAll(".month-title")) {
    heading.textContent = monthTitle(month);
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
  byId("openCopies").disabled = demo;
  byId("lastBackup").hidden = demo || unreadable;
  byId("lastBackup").textContent = state.lastExport
    ? "Último backup em " + state.lastExport.split("-").reverse().join("/") + "."
    : "Nenhum backup ainda.";
  // Os avisos ficam só no topo da lista. O de backup vem antes do de versão nova, para exportar antes de atualizar.
  const notice = byId("backupNotice");
  const days = Math.round((Date.parse(today()) - Date.parse(state.lastExport)) / 86400000);
  const problem = dataProblem();
  notice.hidden = demo || !(problem || copyFailed || isBackupDue(state, today()));
  notice.classList.toggle("problem", !!(problem || copyFailed));
  notice.textContent = problem ? problem[0]
    : copyFailed ? "Não foi possível guardar a cópia automática · Toque para exportar"
    : (state.lastExport ? "Último backup há " + days + " dias" : "Nenhum backup ainda") + " · Toque para exportar";
}

// O que impede o uso normal e o que o toque no aviso faz.
function dataProblem() {
  if (incomplete) {
    return ["Esta versão não leu todos os dados. Nada foi alterado · Toque para procurar correção", () => byId("updateApp").click()];
  }
  const canGoBack = (unreadable || missing) && localCopies().list.some(copy => readWhole(copy.text));
  if (canGoBack) {
    return [(missing ? "Os dados não foram encontrados" : "Não foi possível ler os dados") + " · Toque para ver as cópias", openCopies];
  }
  return unreadable ? ["Não foi possível ler os dados · Toque para restaurar um backup", () => byId("backupFile").click()] : null;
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
  const paid = commit(target.name + " · Quitado", next => {
    const item = takeExpense(next, target);
    if (item && !item.payment && item.confirmed) applyPayment(next, item, item.cents);
  });
  if (paid) lockUntil = Date.now() + 450;
}

function syncFields() {
  const hasValue = !!byId("amount").value.trim();
  byId("kindField").hidden = !hasValue || !!editing?.payment || showsDetails;
  byId("amount").setCustomValidity("");
  syncRepeat(hasValue);
  byId("save").textContent = editing?.payment ? "Desfazer quitação"
    : editing && !editing.confirmed && hasValue && byId("confirmed").checked ? "Confirmar valor" : "Salvar";
}

// Diz se salvar cria ou altera a série, além da despesa aberta.
const changesSeries = () => editing?.series ? byId("following").checked : byId("repeat").checked;

function syncRepeat(hasValue) {
  const inSeries = !!editing?.series;
  const active = changesSeries();
  byId("scopeField").hidden = !inSeries || !!editing.payment;
  // Fora de uma série, a repetição só aparece no cadastro e em "Nome e recorrência".
  byId("repeatField").hidden = !!editing?.payment || (inSeries ? !active : !!editing && !showsDetails);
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

// O cadastro mostra tudo. A edição mostra uma parte por vez: valor e vencimento, ou nome e recorrência.
function openEditor(item, confirming = false, details = false) {
  editing = item;
  showsDetails = details;
  const payment = item?.payment;
  byId("title").textContent = payment ? (confirming ? "Desfazer a quitação?" : "Despesa quitada") : !item ? "Nova despesa"
    : details ? "Nome e recorrência" : "Valor e vencimento";
  // As despesas antigas sem vencimento continuam aceitas, no mês em que já estavam.
  const undated = !!item && !item.due;
  byId("dueLabel").textContent = undated ? "Vencimento (opcional)" : "Vencimento";
  due.required = !undated && !payment;
  // O campo oculto não informa a despesa nem o valor. A linha abaixo do título informa.
  byId("reference").textContent = [item?.name, details && money(item.cents),
    undated && "Sem vencimento, fica em " + monthTitle(month), item?.series && "Recorrente"].filter(Boolean).join(" · ");
  byId("nameField").hidden = !!item && !details;
  byId("amountField").hidden = details || (!!payment && confirming);
  byId("dueField").hidden = !!payment || details;
  byId("description").value = item?.name ?? "";
  byId("amount").value = item?.cents == null ? "" : editable(item.cents);
  byId(item?.cents && !item.confirmed && !confirming ? "estimate" : "confirmed").checked = true;
  picker.value = item?.due ?? "";
  showDueDate();
  for (const input of dialog.querySelectorAll("input")) input.readOnly = !!payment;
  byId("payment").textContent = payment
    ? "Registrada em " + payment.date.split("-").reverse().join("/") +
      (!payment.debit ? " · Sem desconto no saldo." : confirming ? " · Desfazer devolve " + editable(payment.debit) + "\u00a0€ ao saldo."
        : " · Desfaça a quitação para editar.")
    : "";
  byId("onlyThis").checked = true;
  byId("repeat").checked = false;
  byId("fixed").checked = !!state.series.find(series => series.id === item?.series)?.fixed;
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

function saveExpense() {
  const cents = readMoney(byId("amount"));
  const repeats = changesSeries();
  if (repeats && !due.validationMessage && picker.value &&
      Math.abs(monthsBetween(editing?.reference ?? monthKey(month), picker.value)) > 12) {
    due.setCustomValidity("Para repetir, use um vencimento a até 12 meses do mês aberto.");
    byId("dueField").hidden = false;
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
  const confirms = !!editing && !editing.confirmed && fields.confirmed;
  const dueMonth = fields.due.slice(0, 7);
  // A despesa pode sair do mês aberto. O aviso diz onde ela está.
  const moved = dueMonth && dueMonth !== monthKey(month)
    ? " · Está em " + monthTitle(new Date(dueMonth + "-01T00:00:00")) : "";
  const message = confirms ? fields.name + " · Valor confirmado" : "Despesa salva";
  const saved = commit(message + moved, next => {
    let item = editing && takeExpense(next, editing);
    if (!item) {
      item = {id: newId(), reference: dueMonth, icon: "receipt", series: null, payment: null};
      next.expenses.push(item);
    }
    Object.assign(item, fields);
    if (repeats) startSeries(next, item, byId("fixed").checked, newId());
  });
  // Impede que um toque duplo em Confirmar valor pague a linha que ficou por baixo.
  if (saved && confirms) lockUntil = Date.now() + 450;
}

// Para quando o saldo já reflete o pagamento.
function settle(target) {
  commit(target.name + " · Quitado, sem novo desconto", next => {
    const item = takeExpense(next, target);
    if (item && !item.payment && item.confirmed) applyPayment(next, item, 0);
  });
}

function undoPayment(target) {
  commit("Quitação desfeita", next => {
    const item = takeExpense(next, target);
    if (!item?.payment) return;
    next.balance += item.payment.debit;
    item.payment = null;
  });
}

byId("editor").onsubmit = event => {
  event.preventDefault();
  if (editing?.payment) undoPayment(editing);
  else saveExpense();
};
byId("amount").oninput = syncFields;
for (const id of ["kindField", "scopeField", "repeatField"]) {
  byId(id).addEventListener("change", () => {
    due.setCustomValidity(due.value && !picker.value ? due.validationMessage : "");
    syncFields();
  });
}
byId("cancel").onclick = () => dialog.close();

// Menu da linha. Por ser uma janela, tocar fora só fecha e não quita outra despesa.
// Confirmar e quitar são passos separados. "Já quitado" só aparece depois de a confirmação estar salva.
const rowActions = [
  ["menuAlready", item => !item.payment && item.confirmed, settle],
  ["menuBill", item => !item.payment, item => openEditor(item)],
  ["menuDetails", item => !item.payment, item => openEditor(item, false, true)],
  ["menuRemove", item => !item.payment, openRemoval],
  ["menuPaid", item => item.payment, item => openEditor(item)],
  ["menuUndo", item => item.payment, undoPayment]
];
function closeRowMenu() {
  if (!rowMenu.open) return;
  rowMenu.close();
  // Impede que um toque duplo aja no que ficou por baixo do menu.
  lockUntil = Date.now() + 450;
}
function openRowMenu(item, button) {
  let readyAt = 0;
  byId("rowMenuTitle").textContent = item.name;
  const facts = [valueKind(item), item.series && "Recorrente"].filter(Boolean).join(" · ");
  byId("rowMenuFacts").textContent = facts;
  byId("rowMenuFacts").hidden = !facts;
  for (const [id, applies, run] of rowActions) {
    byId(id).hidden = !applies(item);
    byId(id).onclick = () => {
      if (Date.now() < readyAt) return;
      closeRowMenu();
      run(item);
    };
  }
  rowMenu.showModal();
  // Abre abaixo da linha. Sem espaço, abre acima.
  const row = button.closest(".bill-item").getBoundingClientRect();
  const height = rowMenu.offsetHeight;
  const below = row.bottom + 4;
  const top = below + height + 12 <= innerHeight ? below : Math.max(12, row.top - height - 4);
  // Em tela baixa, o menu pode cobrir o "…". Impede que um toque duplo já escolha uma ação.
  if (top < row.bottom && top + height > row.top) readyAt = Date.now() + 450;
  rowMenu.style.top = top + "px";
  rowMenu.style.right = document.documentElement.clientWidth - row.right + "px";
}
rowMenu.onclick = event => { if (event.target === rowMenu) closeRowMenu(); };
window.addEventListener("resize", closeRowMenu);

// A exclusão não altera o saldo. Uma despesa quitada precisa antes ter a quitação desfeita.
function openRemoval(item) {
  editing = item;
  const {name, series, due: date} = item;
  const kept = series ? paidLater(state, item).length : 0;
  byId("removeTitle").textContent = "Excluir " + name +
    // Um mês pode ter duas da mesma série. A data diz qual será excluída.
    (series && date ? " de " + date.slice(8) + "/" + date.slice(5, 7) : "") + "?";
  byId("removeNote").textContent = "O saldo não muda. Não é possível recuperar pelo aplicativo." +
    (series ? " Os meses anteriores ficam." : "") +
    (kept ? " Despesas já quitadas em meses seguintes também ficam: " + kept + "." : "");
  byId("removeOne").textContent = series ? "Excluir só este mês" : "Excluir";
  byId("removeAll").hidden = !series;
  removeModal.showModal();
}
function confirmRemoval(remove) {
  // Um toque duplo em Excluir, no menu, não pode também confirmar a exclusão.
  if (Date.now() < lockUntil) return;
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
  const text = unreadable || incomplete ? savedText ?? "" : serializeState(copy);
  const name = "numbers-backup-" + today() + ".json";
  const file = new File([text], name, {type: "application/json"});
  const data = {files: [file]};
  try {
    if (navigator.share && navigator.canShare?.(data)) await navigator.share(data);
    else download(file);
  } catch (error) {
    if (error.name !== "AbortError") alert("Não foi possível exportar o backup.");
    return;
  }
  copyFailed = false;
  if (unreadable || incomplete) render();
  else commit("Backup exportado", next => { next.lastExport = copy.lastExport; });
}
byId("exportData").onclick = exportBackup;
byId("backupNotice").onclick = async event => {
  const problem = dataProblem();
  if (problem) {
    problem[1]();
    return;
  }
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
  const restored = await file.text().then(readWhole, () => null);
  event.target.value = "";
  if (restored) replaceData(restored, "Backup", "Backup restaurado");
  else alert("Este arquivo não é um backup válido. Nada foi alterado.");
};

const describe = data => data.expenses.length + " despesas e saldo de " + available(data.balance);

// Guarda antes o que está no aparelho, para poder desfazer a troca.
function replaceData(next, source, message) {
  if (!confirm(source + " com " + describe(next) + ". Substituir tudo o que está neste aparelho?")) return;
  if (!keepCopy("") && !confirm("Não foi possível guardar uma cópia dos dados atuais. Continuar mesmo assim?")) return;
  if (!write(next)) return;
  state = next;
  unreadable = incomplete = false;
  finish(message);
}

function openCopies() {
  const {list} = localCopies();
  byId("copiesEmpty").hidden = !!list.length;
  byId("copiesList").replaceChildren(...list.map(copy => {
    const data = readWhole(copy.text);
    const button = document.createElement("button");
    const title = document.createElement("strong");
    const [date, time] = copy.date.split(" ");
    title.textContent = (copy.reason ? "Antes da versão " + copy.reason : "Antes de restaurar") +
      " · " + date.split("-").reverse().join("/") + " às " + time;
    button.append(title, data ? describe(data) : "Não pode ser lida por esta versão");
    button.disabled = !data;
    button.onclick = () => replaceData(data, "Cópia", "Cópia restaurada");
    return button;
  }));
  copiesModal.showModal();
}
byId("openCopies").onclick = openCopies;
byId("closeCopies").onclick = () => copiesModal.close();

function refresh() {
  if (!document.querySelector("dialog[open]") && changedElsewhere()) load();
  render();
}

if (!demo) navigator.storage?.persist?.();
window.addEventListener("focus", refresh);
window.addEventListener("storage", refresh);
protect();
load();
render();
