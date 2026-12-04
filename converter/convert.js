// Zconvert conversion facade: Z52 <-> Mongolian Unicode (MenkLetter)
// <-> UTN57, fully offline.
//
// Z52 <-> Unicode uses the hand-ported Zconvert Flutter engine
// (engine/z52-convert.js + engine/suffix-repair.js, tables in
// engine/z52-tables.js) — the same conversion the fleet's apps ship,
// verified against the Flutter app's own 500-pair lexicon and
// sentence vectors (tests/convert.test.js).
//
// UTN57 goes through the Z52 hub with the fleet's dictionary-table
// method (the same approach as the fleet's z52_utn57.py tool):
// per-token lookup in the Paiza UTN #57 table — the IME subset in
// data/words.js merged with data/utn57-table.js (generated from the
// full 499,925-row table by tools/build_fixtures.py). Tokens the
// table does not know fall back to the algorithmic converter,
// mirroring the fleet tool (Z52 -> UTN57 falls back to the Menk form,
// UTN57 -> Z52 falls back to the MenkLetter converter).
"use strict";

const Z = require("./z52-convert.js");
const { repairDetachedSuffixes } = require("./suffix-repair.js");
const WORDS = require("../data/words.js");
const SUPPLEMENT = require("../data/utn57-table.js");

// ---- UTN57 dictionary maps (built once at load) ----
const z52ToUtnMap = Object.create(null);
const utnToZ52Map = Object.create(null);
(function buildMaps() {
  const rows = [];
  for (const line of WORDS.split("\n")) {
    if (!line) continue;
    const f = line.split("\t");
    rows.push([f[0], f[2]]); // z52, utn57
    z52ToUtnMap[f[0]] = f[2];
  }
  // Supplemental (full-table) values win over the subset.
  for (const k of Object.keys(SUPPLEMENT)) z52ToUtnMap[k] = SUPPLEMENT[k];
  // Reverse map, first-wins, lexicon entries first so the verified
  // lexicon words always round-trip to their exact Z52 form.
  for (const k of Object.keys(SUPPLEMENT)) {
    const u = SUPPLEMENT[k];
    if (!(u in utnToZ52Map)) utnToZ52Map[u] = k;
  }
  for (const [z52, utn] of rows) {
    if (!(utn in utnToZ52Map)) utnToZ52Map[utn] = z52;
  }
})();

// Applies fn to each token, preserving separators (space/tab/CR/LF
// runs) verbatim. U+202F stays inside tokens, as in the fleet tool.
function mapTokens(text, fn) {
  const parts = text.split(/([ \t\r\n]+)/);
  for (let i = 0; i < parts.length; i += 2) {
    if (parts[i]) parts[i] = fn(parts[i]);
  }
  return parts.join("");
}

function z52ToUtn57Token(token) {
  const hit = z52ToUtnMap[token];
  if (hit !== undefined) return hit;
  // Unknown word: algorithmic fallback (the Menk form), as the
  // fleet's Z52ToUtn57 does for words outside its table.
  if (Z.containsZ52(token)) return Z.z52ToMenkLetter(token);
  return token;
}

function utn57ToZ52Token(token) {
  const hit = utnToZ52Map[token];
  if (hit !== undefined) return hit;
  // Unknown word: the MenkLetter converter fallback (the fleet tool
  // converts UTN57 through its bundled converter the same way).
  if (Z.containsMenkLetter(token)) return Z.menkLetterToZ52(token);
  return token;
}

function z52ToUtn57(text) {
  return mapTokens(text, z52ToUtn57Token);
}

function utn57ToZ52(text) {
  return mapTokens(text, utn57ToZ52Token);
}

// ---- the page-facing entry point ----
// Encodings: "z52" | "menk" | "utn57".
// Mirrors the Zconvert app's convertText: MenkLetter input is
// suffix-repaired first (detached suffixes re-joined with U+202F),
// every other direction is a direct table/engine conversion through
// the Z52 hub.
function convertText(text, from, to) {
  if (!text || from === to) return text || "";
  let hub;
  if (from === "z52") hub = text;
  else if (from === "menk") hub = Z.menkLetterToZ52(repairDetachedSuffixes(text).text);
  else hub = utn57ToZ52(text);
  if (to === "z52") return hub;
  if (to === "menk") return Z.z52ToMenkLetter(hub);
  return z52ToUtn57(hub);
}

module.exports = {
  convertText,
  z52ToUtn57,
  utn57ToZ52,
  menkLetterToZ52: Z.menkLetterToZ52,
  z52ToMenkLetter: Z.z52ToMenkLetter,
  containsMenkLetter: Z.containsMenkLetter,
  containsZ52: Z.containsZ52,
  isZ52Text: Z.isZ52Text,
  repairDetachedSuffixes,
};
