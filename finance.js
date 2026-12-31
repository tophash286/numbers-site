"use strict";

// Sem acesso à interface. Os valores monetários são inteiros em centavos.
function parseCents(value, {allowNegative = false, maxDigits = 9} = {}) {
  const text = value.trim();
  if (!text) return null;
  // Com agrupamento de milhares, a vírgula separa os centavos.
  // Sem agrupamento, tanto 12,50 como 12.50 são aceitos.
  const number = text.replace(/\s*€$/, "").replace(/[\u00a0\u202f]/g, " ");
  const match = /^(-?)(\d{1,3}(?:\.\d{3})+|\d{1,3}(?: \d{3})+|\d+)(?:([,.])(\d{1,2}))?$/.exec(number);
  if (!match) return NaN;
  const [, sign, units, separator, fraction = ""] = match;
  const digits = units.replace(/[. ]/g, "");
  if (digits.length > maxDigits || (sign && !allowNegative)) return NaN;
  if (separator === "." && digits !== units) return NaN;
  const cents = Number(digits) * 100 + Number(fraction.padEnd(2, "0"));
  return sign ? -cents : cents;
}

// Mês em que a despesa aparece. É o do vencimento. Sem vencimento, é o mês gravado.
// "reference" continua gravado e identifica o mês da série. Para voltar a usá-lo na tela, basta mudar aqui.
const monthOf = item => item.due ? item.due.slice(0, 7) : item.reference;

// Os totais abrangem o mês inteiro. Uma despesa sem valor é contada à parte, nunca como zero.
// A previsão desconta também o que ficou em aberto nos meses anteriores.
function monthlyExpenses(expenses, reference, balance) {
  const items = expenses.filter(item => monthOf(item) === reference);
  const sum = list => list.reduce((total, item) => total + (item.cents ?? 0), 0);
  const pending = items.filter(item => !item.payment);
  const pendingTotal = sum(pending);
  const earlier = expenses.filter(item => !item.payment && monthOf(item) < reference);
  const earlierTotal = sum(earlier);
  const withoutValue = list => list.filter(item => item.cents === null).length;
  const missing = withoutValue(pending);
  return {
    items, missing, pendingTotal, earlierTotal,
    earlierMissing: withoutValue(earlier),
    paidTotal: sum(items.filter(item => item.payment)),
    forecast: balance - pendingTotal - earlierTotal,
    partial: missing > 0
  };
}

// Uma data só prevista não basta para indicar atraso.
const isLate = (item, today) => !item.payment && !item.duePredicted && !!item.due && item.due < today;

// Pendentes por vencimento, sem data ao final. Pagas pelo pagamento mais recente.
function splitExpenses(items, filter, today) {
  const pending = items.filter(item => !item.payment && (filter !== "late" || isLate(item, today)));
  const paid = items.filter(item => item.payment);
  pending.sort((a, b) => (a.due || "9999").localeCompare(b.due || "9999"));
  paid.sort((a, b) => b.payment.date.localeCompare(a.payment.date));
  return {pending: filter === "paid" ? null : pending, paid: !filter || filter === "paid" ? paid : null};
}

// Texto relativo até sete dias antes ou depois. Fora disso, dia e mês.
function dueText(due, today) {
  const days = Math.round((Date.parse(due) - Date.parse(today)) / 86400000);
  const late = days < 0;
  const distance = Math.abs(days);
  if (days === 0) return "Vence hoje";
  if (distance > 7) return (late ? "Venceu em " : "Vence em ") + due.slice(8) + "/" + due.slice(5, 7);
  if (distance === 1) return late ? "Venceu ontem" : "Vence amanhã";
  return (late ? "Venceu há " : "Vence em ") + distance + " dias";
}

// Dados de demonstração independentes dos pagamentos do painel.
function monthlyBudgets(budgets, reference, exampleMonth) {
  const totals = {limit: 0, spent: 0, remaining: 0};
  const categories = budgets.map(({name, limit, initialSpent}) => {
    const spent = reference === exampleMonth ? initialSpent : 0;
    const remaining = Math.max(0, limit - spent);
    totals.limit += limit;
    totals.spent += spent;
    totals.remaining += remaining;
    return {name, limit, spent, remaining};
  });
  return {categories, totals};
}
