"use strict";

// Cópias automáticas neste aparelho e conferência da leitura. Sem acesso à interface.
const copiesKey = "ac-sistema.financeiro.copies.v1";
const maxCopies = 5;
const maxCopiesLength = 1000000;

// Confere se tudo o que estava gravado foi lido, campo a campo. A versão do formato pode subir e campos podem surgir.
// Os totais por mês ficam de fora, porque uma versão pode mudá-los de propósito.
function keepsAll(text, state) {
  const kept = (saved, read) => {
    if (saved === null || typeof saved !== "object") return saved === read;
    if (read === null || typeof read !== "object") return false;
    if (Array.isArray(saved) && saved.length !== read.length) return false;
    return Object.keys(saved).every(key => kept(saved[key], read[key]));
  };
  const {version, ...saved} = JSON.parse(text);
  return kept(saved, state);
}

// Devolve null se o texto não puder ser lido por inteiro.
function readWhole(text) {
  try {
    const state = parseState(text);
    return keepsAll(text, state) ? state : null;
  } catch {
    return null;
  }
}

// "version" é a última versão do aplicativo que abriu os dados.
function readCopies(text) {
  try {
    const {version, list} = JSON.parse(text);
    const valid = list.filter(copy => [copy.text, copy.date, copy.reason].every(field => typeof field === "string"));
    return {version, list: valid};
  } catch {
    return {version: null, list: []};
  }
}

// A mais nova fica primeiro. Dados iguais não ocupam dois lugares.
function addCopy(list, copy) {
  let length = 0;
  return [copy, ...list.filter(other => other.text !== copy.text)].slice(0, maxCopies)
    .filter((item, index) => (length += item.text.length) <= maxCopiesLength || !index);
}
