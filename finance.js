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

function monthlyExpenses(expenses, reference, balance) {
  const items = expenses.filter(item => item.reference === reference);
  const pending = items.filter(item => !item.payment);
  const forecast = pending.reduce((total, item) => item.cents === null ? total : total - item.cents, balance);
  return {items, forecast, partial: pending.some(item => item.cents === null)};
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
