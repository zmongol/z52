// Z52 <-> MenkLetter (traditional Mongolian Unicode) conversion.
//
// A faithful JS port of the Zconvert Flutter app's engine
// a Dart port of the fleet's paiza core converters menk_to_z52.cc /
// z52_to_menk.cc, which port the mongol-convert routes):
//
//   MenkLetter --LetterFromTranslator--> Zvvnmod hub
//              --ShapeTranslator (Z52To)--> Z52
//   Z52 --ShapeTranslator (FromZ52)--> Zvvnmod hub
//       --LetterToTranslator (MenkLetterTo)--> MenkLetter
//
// with the hub nirugu / word-initial G+O normalisation between the
// stages and the Z52 punctuation gap written/stripped at the ends.
//
// Both converters are fail-safe, exactly like the originals: input
// with nothing to convert, and input that fails to map, is returned
// unchanged rather than partially converted.
//
// All processing is on UTF-16 code units; every code point involved
// is in the BMP, so code units and code points coincide (the Dart
// original runs on codeUnits, the C++ on UTF-16 wstring).
"use strict";

const T = require("./z52-tables.js");
const kFromZ52 = T.kFromZ52;
const kToMenkLetter = T.kToMenkLetter;
const kToMenkLetterChagh = T.kToMenkLetterChagh;
const kToMenkLetterHundii = T.kToMenkLetterHundii;
const kFromMenkLetter = T.kFromMenkLetter;
const kFromMenkLetterChagh = T.kFromMenkLetterChagh;
const kFromMenkLetterHundii = T.kFromMenkLetterHundii;
const kFromMenkLetterSaarmag = T.kFromMenkLetterSaarmag;
const kFromMenkLetterWWithEhshig = T.kFromMenkLetterWWithEhshig;
const kToZ52 = T.kToZ52;
const kZ52Codes = T.kZ52Codes;
const kZ52Punctuations = T.kZ52Punctuations;
const kZvvnmodCodes = T.kZvvnmodCodes;
const kUnicodeToZ52Punctuation = T.kUnicodeToZ52Punctuation;

// ---------------------------------------------------------------------------
// Shared constants and helpers
// ---------------------------------------------------------------------------

const SENTINEL = 0xe666;
const WORD_CONNECTOR = 0x202f; // NNBSP, the hub suffix boundary.
const NIRUGU_UNICODE = 0x180a;
const NIRUGU_HUB = 0xe0e5;
const HUB_GO_ISOL = 0xe096; // Word-initial G+O ligature (hub).
const LEGACY_GO_FINA = 0xe09c; // Medial G+O ligature (legacy).

const MONGOLIAN = "mongolian";
const OTHER = "other";
const CHAGH = "chagh";
const HUNDII = "hundii";
const SAARMAG = "saarmag";

function units(s) {
  const out = new Array(s.length);
  for (let i = 0; i < s.length; i++) out[i] = s.charCodeAt(i);
  return out;
}

function str(u) {
  let out = "";
  const CHUNK = 8192;
  for (let i = 0; i < u.length; i += CHUNK) {
    out += String.fromCharCode.apply(null, u.slice(i, i + CHUNK));
  }
  return out;
}

function listEq(a, b) {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return false;
  return true;
}

function containsSub(haystack, needle) {
  if (needle.length === 0) return true;
  for (let i = 0; i + needle.length <= haystack.length; i++) {
    let ok = true;
    for (let j = 0; j < needle.length; j++) {
      if (haystack[i + j] !== needle[j]) {
        ok = false;
        break;
      }
    }
    if (ok) return true;
  }
  return false;
}

function replaceSubAll(s, from, to) {
  const out = [];
  let i = 0;
  while (i < s.length) {
    if (i + from.length <= s.length && listEq(s.slice(i, i + from.length), from)) {
      for (const c of to) out.push(c);
      i += from.length;
    } else {
      out.push(s[i]);
      i++;
    }
  }
  return out;
}

function replaceAll(s, from, to) {
  return s.map((c) => (c === from ? to : c));
}

function isBlank(s) {
  for (const c of s) {
    if (c !== 0x20 && c !== 0x09 && c !== 0x0a && c !== 0x0d) return false;
  }
  return true;
}

function has(map, key) {
  return Object.prototype.hasOwnProperty.call(map, key);
}
function get(map, key) {
  return has(map, key) ? map[key] : null;
}

// Mongolian Unicode predicates (unicode/mgl.rs).
const isNormalLetter = (c) => c >= 0x1820 && c <= 0x183f;
const isFreeVariationSelector = (c) => c >= 0x180b && c <= 0x180d;
const isVowelSeparator = (c) => c === 0x180e;
const isOtherMongolianCode = (c) => c === NIRUGU_UNICODE;
const isWordConnector = (c) => c === WORD_CONNECTOR;
const isEhshig = (c) => (c >= 0x1820 && c <= 0x1826) || c === 0x1827;
const isGiiguulegch = (c) => c >= 0x1828 && c <= 0x1842;

function codeNature(c) {
  if (c === 0x1820 || c === 0x1823 || c === 0x1824) return CHAGH;
  if (c === 0x1821 || c === 0x1825 || c === 0x1826) return HUNDII;
  return SAARMAG;
}

// ---------- Z52 punctuation gap (shape/punctuation_gap.rs) ----------
const GAP_BEFORE = "before";
const GAP_AFTER = "after";
const GAP_BOTH = "both";
const GAP_SIDES = {
  0x184f: GAP_BOTH,
  0x1850: GAP_BEFORE,
  0x1851: GAP_BEFORE,
  0x1852: GAP_BEFORE,
  0x1853: GAP_BEFORE,
  0x1854: GAP_BEFORE,
  0x1855: GAP_BEFORE,
  0x1856: GAP_AFTER,
  0x1857: GAP_BEFORE,
  0x1858: GAP_AFTER,
  0x1859: GAP_BEFORE,
  0x185a: GAP_AFTER,
  0x185b: GAP_BEFORE,
  0x185c: GAP_AFTER,
  0x185d: GAP_BEFORE,
  0x185e: GAP_AFTER,
  0x185f: GAP_BEFORE,
};

const isWhitespace = (c) =>
  c === 0x20 ||
  c === 0x09 ||
  c === 0x0a ||
  c === 0x0d ||
  c === 0x00a0 ||
  c === 0x202f;

// ---------- hub helpers (router.rs) ----------
const isTransparentMark = (c) =>
  (c >= 0x180b && c <= 0x180d) || (c >= 0xe140 && c <= 0xe144);

function joinsToTheRight(c) {
  return (
    kZvvnmodCodes.has(c) ||
    c === HUB_GO_ISOL ||
    c === NIRUGU_HUB ||
    c === NIRUGU_UNICODE ||
    c === 0x200d
  );
}

function joinedOnTheLeft(before) {
  for (let i = before.length - 1; i >= 0; i--) {
    if (isTransparentMark(before[i])) continue;
    return joinsToTheRight(before[i]);
  }
  return false;
}

// Promote every word-initial U+E09C (medial G+O) to U+E096 (the hub's
// word-initial G+O ligature).
function promoteWordInitialGO(hub) {
  const out = [];
  for (let i = 0; i < hub.length; i++) {
    if (hub[i] === LEGACY_GO_FINA) {
      if (!joinedOnTheLeft(hub.slice(0, i))) {
        out.push(HUB_GO_ISOL);
        continue;
      }
    }
    out.push(hub[i]);
  }
  return out;
}

// ---------------------------------------------------------------------------
// MenkLetter -> Z52, stage 1: MenkLetter -> Zvvnmod hub
// (port of menk_to_z52.cc via z52_convert.dart)
// ---------------------------------------------------------------------------

const isTranslateCodePoint = (c) =>
  isNormalLetter(c) ||
  isFreeVariationSelector(c) ||
  isVowelSeparator(c) ||
  isWordConnector(c) ||
  isOtherMongolianCode(c);

const isWordCodePoint = (c) =>
  isNormalLetter(c) ||
  isFreeVariationSelector(c) ||
  isVowelSeparator(c) ||
  isOtherMongolianCode(c);

function precededByAng(pre) {
  for (let i = pre.length - 1; i >= 0; i--) {
    if (isFreeVariationSelector(pre[i])) continue;
    return pre[i] === 0x1829; // ANG
  }
  return false;
}

// FromMenkLetterCodeMapper.doubleIEhshig (lacks U+1822, unlike Delehi's).
const isDoubleIEhshig = (c) =>
  c === 0x1820 || c === 0x1821 || c === 0x1823 || c === 0x1824;

function resolveDevsgerI(pre, key) {
  const keyY = [0x1836];
  const keyI = [0x1822];
  if (!listEq(key, keyY) && !listEq(key, keyI)) return null;
  if (pre.length === 0) return null;
  const c = pre[pre.length - 1];
  if (listEq(key, keyI) && (c === 0x1822 || c === 0x1836) && pre.length > 2) {
    if (isDoubleIEhshig(pre[pre.length - 2])) return [];
  }
  if (isDoubleIEhshig(c)) return [0xe006, 0xe006];
  return null;
}

function resolveW(pre, key) {
  if (!key.includes(0x1838)) return null;
  if (pre.length === 0) return null;
  if (!isEhshig(pre[pre.length - 1])) return null;
  const v = get(kFromMenkLetterWWithEhshig, str(key));
  return v === null ? null : units(v);
}

function resolveT(suf, key) {
  if (listEq(key, [0x1832]) && suf.length !== 0 && isGiiguulegch(suf[0])) {
    return [0xe043];
  }
  return null;
}

function resolveG(pre, suf, key, nature) {
  if (listEq(key, [0x182d]) && suf.length !== 0 && isGiiguulegch(suf[0])) {
    // GA after ANG ("ngg", e.g. England): the GA keeps its hook form
    // (U+E031) in both natures. The masculine double-tooth form
    // (U+E005 U+E005) applies to GA after other letters only.
    if (precededByAng(pre)) return [0xe031];
    return nature === CHAGH ? [0xe005, 0xe005] : [0xe031];
  }
  return null;
}

function trimSpaces(s) {
  let begin = 0;
  while (begin < s.length && s[begin] === 0x20) begin++;
  let end = s.length;
  while (end > begin && s[end - 1] === 0x20) end--;
  return s.slice(begin, end);
}

function getMapperCode(pre, suf, key, nature) {
  if (listEq(trimSpaces(key), [NIRUGU_UNICODE])) {
    return [NIRUGU_UNICODE];
  }
  const devsger = resolveDevsgerI(pre, key);
  if (devsger !== null) return devsger;
  const w = resolveW(pre, key);
  if (w !== null) return w;
  const t = resolveT(suf, key);
  if (t !== null) return t;
  const g = resolveG(pre, suf, key, nature);
  if (g !== null) return g;
  const keyStr = str(key);
  const base = get(kFromMenkLetter, keyStr);
  if (base !== null) return units(base);
  const natureMap =
    nature === CHAGH
      ? kFromMenkLetterChagh
      : nature === HUNDII
        ? kFromMenkLetterHundii
        : kFromMenkLetterSaarmag;
  const nv = get(natureMap, keyStr);
  if (nv !== null) return units(nv);
  return null;
}

function fromMenkContains(key) {
  return has(kFromMenkLetter, key) || has(kFromMenkLetterChagh, key);
}

class LetterWordFragment {
  constructor() {
    this.content = [];
    this.head = OTHER;
    this.tail = OTHER;
    this.nature = SAARMAG;
  }
  get isBlank() {
    return this.content.length === 0;
  }
  push(c) {
    this.content.push(c);
  }
  pop() {
    if (this.content.length === 0) return false;
    this.content.pop();
    return true;
  }
  get size() {
    return this.content.length;
  }
  // Space-padded by head/tail (the from-direction locate key).
  keyUnits() {
    if (this.content.length === 0) return [];
    return [
      ...(this.head !== MONGOLIAN ? [0x20] : []),
      ...this.content,
      ...(this.tail !== MONGOLIAN ? [0x20] : []),
    ];
  }
  getKey() {
    return str(this.keyUnits());
  }
  // One-way latch SAARMAG -> non-SAARMAG.
  setNature(n) {
    if (this.nature === SAARMAG && n !== SAARMAG) this.nature = n;
  }
}

class LetterWord {
  constructor() {
    this.nature = SAARMAG;
    this.fragments = [];
  }
  get isBlank() {
    return this.fragments.length === 0;
  }
  // Latches the word nature from the first non-SAARMAG fragment.
  add(fragment) {
    if (this.nature === SAARMAG && fragment.nature !== SAARMAG) {
      this.nature = fragment.nature;
    }
    this.fragments.push(fragment);
  }
  // Trims trailing single-char VS/FVS fragments that duplicate the
  // preceding fragment's last char (and marks that fragment's tail OTHER).
  removeInvalidCodePointFromEnd() {
    if (this.fragments.length === 0) return;
    let i = this.fragments.length - 1;
    while (true) {
      if (i === 0) return;
      const frag = this.fragments[i];
      if (frag.size !== 1) return;
      const ch = frag.content[0];
      if (!isVowelSeparator(ch) && !isFreeVariationSelector(ch)) return;
      const prev = this.fragments[i - 1].content;
      if (prev.length !== 0 && prev[prev.length - 1] === ch) {
        this.fragments.splice(i, 1);
        this.fragments[i - 1].tail = OTHER;
      }
      i--;
    }
  }
}

const unicodeType = (c) => (isWordCodePoint(c) ? MONGOLIAN : OTHER);

// Emits one mapped fragment, restoring the suffix boundary the tables
// flatten (a key carrying the word connector puts the boundary at the
// head of its value as a leading space; it goes back to NNBSP here).
function pushMapped(builder, key, mapped) {
  if (key.includes(WORD_CONNECTOR) && mapped.length !== 0 && mapped[0] === 0x20) {
    builder.push(WORD_CONNECTOR);
    for (const c of mapped.slice(1)) builder.push(c);
    return;
  }
  for (const c of mapped) builder.push(c);
}

// Translates one committed word; false when a fragment key is absent.
function letterTranslateWord(builder, word) {
  word.removeInvalidCodePointFromEnd();
  const wordNature = word.nature;
  const n = word.fragments.length;
  const pre = [];
  for (let idx = 0; idx < n; idx++) {
    const wf = word.fragments[idx];
    const nature = wf.nature === SAARMAG ? wordNature : wf.nature;
    const suf = idx + 1 < n ? word.fragments[idx + 1].content : [];
    const key = wf.keyUnits();
    const mapped = getMapperCode(pre, suf, key, nature);
    if (mapped === null) return false;
    pushMapped(builder, key, mapped);
    for (const c of wf.content) pre.push(c);
  }
  return true;
}

// Greedy match over the MenkLetter "from" rule (letter/from_translator.rs).
// Returns null on failure.
function letterFromTranslate(input) {
  if (input.length === 0) return [];
  const chars = [...input, SENTINEL];

  let word = new LetterWord();
  let fragment = new LetterWordFragment();
  fragment.head = OTHER;
  const builder = [];

  let i = 0;
  while (i < chars.length) {
    const c = chars[i];
    if (isWordCodePoint(c)) {
      fragment.push(c);
      fragment.tail = unicodeType(chars[i + 1]);
      if (fromMenkContains(fragment.getKey())) {
        fragment.setNature(codeNature(c));
        i++;
        continue;
      }
      fragment.pop();
      fragment.tail = unicodeType(c);
      if (fragment.isBlank) {
        // Passthrough: in-range but unmappable -- emit verbatim.
        if (!word.isBlank) {
          if (!letterTranslateWord(builder, word)) return null;
          word = new LetterWord();
        }
        builder.push(c);
        fragment = new LetterWordFragment();
        fragment.head = OTHER;
        i++;
        continue;
      }
      word.add(fragment);
      fragment = new LetterWordFragment();
      // i >= 1 here: at i == 0 the fragment becomes blank above.
      fragment.head = unicodeType(chars[i - 1]);
      continue; // Reprocess c.
    }
    if (!fragment.isBlank) {
      fragment.tail = OTHER;
      word.add(fragment);
      fragment = new LetterWordFragment();
      fragment.head = OTHER;
    }
    if (!word.isBlank) {
      if (!letterTranslateWord(builder, word)) return null;
      word = new LetterWord();
    }
    if (isTranslateCodePoint(c)) {
      fragment.push(c); // Connector attaches to the next fragment.
    } else {
      builder.push(c);
    }
    i++;
  }
  if (builder.length !== 0) builder.pop(); // Strip the sentinel.
  return builder;
}

// Writes the U+202F gap around Z52 punctuation (user-visible output).
function insertZ52Gap(text) {
  const chars = text;
  const out = [];
  for (let index = 0; index < chars.length; index++) {
    const c = chars[index];
    const side = GAP_SIDES[c];
    if (side === undefined) {
      out.push(c);
      continue;
    }
    if (side === GAP_BEFORE || side === GAP_BOTH) {
      if (out.length !== 0) {
        const prev = out[out.length - 1];
        if (prev === 0x20) {
          out.pop();
          out.push(WORD_CONNECTOR);
        } else if (prev !== WORD_CONNECTOR && !isWhitespace(prev)) {
          out.push(WORD_CONNECTOR);
        }
      }
    }
    out.push(c);
    if (side === GAP_AFTER || side === GAP_BOTH) {
      if (index + 1 < chars.length) {
        const next = chars[index + 1];
        if (next === 0x20) {
          out.push(WORD_CONNECTOR);
        } else if (next !== WORD_CONNECTOR && !isWhitespace(next)) {
          out.push(WORD_CONNECTOR);
        }
      }
    }
  }
  // An ordinary space now sitting right after a gap is the one it replaced.
  const collapsed = [];
  let previous = 0;
  let havePrev = false;
  for (const c of out) {
    if (c === 0x20 && havePrev && previous === WORD_CONNECTOR) continue;
    collapsed.push(c);
    previous = c;
    havePrev = true;
  }
  return collapsed;
}

// Removes the U+202F gap around Z52 punctuation, so it does not reach
// the hub. Only a gap on the side the mark takes is removed.
function stripZ52Gap(text) {
  const out = [];
  let skipNext = false;
  for (let i = 0; i < text.length; i++) {
    if (skipNext) {
      skipNext = false;
      continue;
    }
    const c = text[i];
    if (c === WORD_CONNECTOR && i + 1 < text.length) {
      const side = GAP_SIDES[text[i + 1]];
      if (side !== undefined && (side === GAP_BEFORE || side === GAP_BOTH)) {
        continue; // Drop the gap before a mark that takes it there.
      }
    }
    out.push(c);
    const side = GAP_SIDES[c];
    if (
      side !== undefined &&
      (side === GAP_AFTER || side === GAP_BOTH) &&
      i + 1 < text.length &&
      text[i + 1] === WORD_CONNECTOR
    ) {
      skipNext = true; // Drop the gap after a mark that takes it there.
    }
  }
  return out;
}

// ---------------------------------------------------------------------------
// Shape-stage machinery shared by both directions
// (port of z52_to_menk.cc's ShapeTranslator and menk_to_z52.cc's
// ShapeTranslator via z52_convert.dart)
// ---------------------------------------------------------------------------

const isZ52Code = (c) => kZ52Codes.has(c);
const isZ52Punct = (c) => kZ52Punctuations.has(c);

// CharType in Z52 space: Z52 letter codes are "mongolian".
const z52CharType = (c) => (isZ52Code(c) ? MONGOLIAN : OTHER);

const toMenkContains = (key) =>
  has(kToMenkLetterChagh, key) || has(kToMenkLetter, key);

class ShapeWordFragment {
  constructor() {
    this.content = [];
    this.head = OTHER;
    this.tail = OTHER;
  }
  get isBlank() {
    return this.content.length === 0;
  }
  push(c) {
    this.content.push(c);
  }
  pop() {
    if (this.content.length === 0) return false;
    this.content.pop();
    return true;
  }
  keyUnits() {
    return [...this.content];
  }
  key() {
    return str(this.content);
  }
  // Space-padded by head/tail.
  locateKey() {
    return str([
      ...(this.head !== MONGOLIAN ? [0x20] : []),
      ...this.content,
      ...(this.tail !== MONGOLIAN ? [0x20] : []),
    ]);
  }
}

class ShapeWord {
  constructor() {
    this.nature = CHAGH;
    this.fragments = [];
  }
  get isBlank() {
    return this.fragments.length === 0;
  }
  // Latches HUNDII on the fragments that mark a feminine word.
  add(fragment) {
    const key = fragment.keyUnits();
    if (
      listEq(key, [0xe006, 0xe00d]) ||
      listEq(key, [0xe031]) ||
      listEq(key, [0xe006, 0xe006, 0xe00d])
    ) {
      this.nature = HUNDII;
    }
    this.fragments.push(fragment);
  }
}

// --- MenkLetter -> Z52, stage 2: hub -> Z52 ---
// Plain fragments (no head/tail), raw keys, and the mapper resolves
// single Unicode punctuation code points through
// kUnicodeToZ52Punctuation before the kToZ52 table.
class ShapeFragment {
  constructor() {
    this.content = [];
  }
  get isBlank() {
    return this.content.length === 0;
  }
  push(c) {
    this.content.push(c);
  }
  pop() {
    if (this.content.length === 0) return false;
    this.content.pop();
    return true;
  }
  key() {
    return [...this.content];
  }
}

const isZ52ToTranslateCode = (c) =>
  kZvvnmodCodes.has(c) || has(kUnicodeToZ52Punctuation, c);

// Maps one hub fragment to Z52 units; null when unmappable.
function z52ToGetMapperCode(key) {
  if (key.length === 1) {
    const punct = get(kUnicodeToZ52Punctuation, key[0]);
    if (punct !== null) return units(punct);
  }
  const v = get(kToZ52, str(key));
  return v === null ? null : units(v);
}

function shapeTranslateWordToZ52(builder, fragments) {
  for (const fragment of fragments) {
    const mapped = z52ToGetMapperCode(fragment.key());
    if (mapped === null) return false;
    for (const c of mapped) builder.push(c);
  }
  return true;
}

// Greedy match over the Z52To rule (shape/to_translator.rs).
// Returns null on failure.
function shapeTranslateToZ52(input) {
  if (input.length === 0) return [];
  const chars = [...input, SENTINEL];

  let word = [];
  let fragment = new ShapeFragment();
  const builder = [];

  let i = 0;
  while (i < chars.length) {
    const c = chars[i];
    if (isZ52ToTranslateCode(c)) {
      fragment.push(c);
      if (z52ToGetMapperCode(fragment.key()) !== null) {
        i++;
        continue; // Greedy extend.
      }
      fragment.pop();
      if (fragment.isBlank) {
        // Passthrough: in-range but unmappable -- emit verbatim.
        if (word.length !== 0) {
          if (!shapeTranslateWordToZ52(builder, word)) return null;
          word = [];
        }
        builder.push(c);
        fragment = new ShapeFragment();
        i++;
        continue;
      }
      word.push(fragment);
      fragment = new ShapeFragment();
      continue; // Reprocess c.
    }
    if (!fragment.isBlank) {
      word.push(fragment);
      fragment = new ShapeFragment();
    }
    if (word.length !== 0) {
      if (!shapeTranslateWordToZ52(builder, word)) return null;
      word = [];
    }
    builder.push(c);
    i++;
  }
  if (builder.length !== 0) builder.pop(); // Strip the sentinel.
  return builder;
}

// --- Z52 -> MenkLetter, stage 1: Z52 -> hub ---
const isZ52TranslateCode = (c) => isZ52Code(c) || isZ52Punct(c);

function shapeTranslateWord(builder, word) {
  for (const fragment of word.fragments) {
    const v = get(kFromZ52, fragment.locateKey());
    if (v === null) return false;
    for (const c of units(v)) builder.push(c);
  }
  return true;
}

// Greedy match over the FromZ52 rule (shape/from_translator.rs).
// Returns null on failure.
function shapeTranslate(input) {
  if (input.length === 0) return [];
  const chars = [...input, SENTINEL];

  let word = new ShapeWord();
  let fragment = new ShapeWordFragment();
  fragment.head = OTHER;
  const builder = [];

  let i = 0;
  while (i < chars.length) {
    const c = chars[i];
    if (isZ52TranslateCode(c)) {
      fragment.push(c);
      // chars[i+1] is always in bounds: the last char is the sentinel
      // (never a translate code point), so this branch is never
      // entered when i == len-1.
      fragment.tail = z52CharType(chars[i + 1]);
      if (has(kFromZ52, fragment.locateKey())) {
        i++;
        continue; // Greedy extend.
      }
      fragment.pop();
      fragment.tail = z52CharType(c);
      if (fragment.isBlank) {
        // Passthrough: `c` is in range but unmappable even alone --
        // emit it verbatim instead of erroring.
        if (!word.isBlank) {
          if (!shapeTranslateWord(builder, word)) return null;
          word = new ShapeWord();
        }
        builder.push(c);
        fragment = new ShapeWordFragment();
        fragment.head = OTHER;
        i++;
        continue;
      }
      word.add(fragment);
      fragment = new ShapeWordFragment();
      // i >= 1 here: at i == 0 the fragment becomes blank above.
      fragment.head = z52CharType(chars[i - 1]);
      continue; // Reprocess c.
    }
    if (!fragment.isBlank) {
      fragment.tail = OTHER;
      word.add(fragment);
      fragment = new ShapeWordFragment();
      fragment.head = OTHER;
    }
    if (!word.isBlank) {
      if (!shapeTranslateWord(builder, word)) return null;
      word = new ShapeWord();
    }
    builder.push(c);
    i++;
  }
  if (builder.length !== 0) builder.pop(); // Strip the sentinel.
  return builder;
}

// ---------------------------------------------------------------------------
// Z52 -> MenkLetter, stage 2: hub -> MenkLetter
// (port of z52_to_menk.cc's LetterToTranslator via z52_convert.dart)
// ---------------------------------------------------------------------------

const isTraditionalEhshig = (c) => c >= 0x1820 && c <= 0x1826;

const endsWithBoundary = (s) =>
  s.length !== 0 && (s[s.length - 1] === 0x20 || s[s.length - 1] === WORD_CONNECTOR);

function concatAnd202F(s0, s1) {
  if (
    s1.length !== 0 &&
    s1[0] === WORD_CONNECTOR &&
    endsWithBoundary(s0)
  ) {
    return [...s0.slice(0, s0.length - 1), ...s1];
  }
  return [...s0, ...s1];
}

// Maps one hub fragment to MenkLetter; null when unmappable.
function getMenk(pre, key, nature) {
  // resolve_ue00c_menk
  if (listEq(key, [0xe00c])) {
    if (pre.length === 0) {
      return nature === CHAGH ? [0x1820] : [0x1821];
    }
    if (isTraditionalEhshig(pre[pre.length - 1])) return [0x1828];
    return nature === CHAGH ? [0x1820] : [0x1821];
  }
  // resolve_single_gii_and_ue011
  if (
    listEq(key, [0xe011]) &&
    pre.length !== 0 &&
    pre.length === 1 &&
    isGiiguulegch(pre[0])
  ) {
    const ch = pre[0];
    return ch >= 0x1832 && ch <= 0x1834 ? [0x1824] : [0x1824, 0x180b];
  }
  const natureMap = nature === CHAGH ? kToMenkLetterChagh : kToMenkLetterHundii;
  const keyStr = str(key);
  const nv = get(natureMap, keyStr);
  if (nv !== null && nv.length !== 0) return units(nv);
  const base = get(kToMenkLetter, keyStr);
  if (base !== null) return units(base);
  return null;
}

// Translates one committed word into [builder]; false on failure.
function menkLetterGetMapperCode(builder, word) {
  let s = [];
  let ue031 = false;
  const kE031 = [0xe031];
  const kFvs3I = [0x180d, 0x1822];
  const kI = [0x1822];
  for (const fragment of word.fragments) {
    const key = fragment.keyUnits();
    const s1 = getMenk(s, key, word.nature);

    if (listEq(key, kE031)) {
      ue031 = true;
      if (
        s.length >= 2 &&
        listEq(s.slice(s.length - 2), kFvs3I)
      ) {
        s = [...s.slice(0, s.length - 2), ...kI];
      }
    }
    if (ue031 && s1 !== null && containsSub(s1, kFvs3I)) {
      ue031 = false;
      const replaced = replaceSubAll(s1, kFvs3I, kI);
      s = concatAnd202F(s, replaced);
      continue;
    }
    if (s1 === null) return false;
    s = concatAnd202F(s, s1);
  }
  if (
    s.length !== 0 &&
    s[0] === WORD_CONNECTOR &&
    endsWithBoundary(builder)
  ) {
    builder.pop();
  }
  for (const c of s) builder.push(c);
  return true;
}

// Greedy match over the MenkLetterTo rule (letter/to_translator.rs).
// Returns null on failure.
function letterToTranslate(input) {
  if (input.length === 0) return [];
  const chars = [...input, SENTINEL];

  const builder = [];
  let fragment = new ShapeWordFragment();
  let word = new ShapeWord();

  for (const c of chars) {
    if (kZvvnmodCodes.has(c)) {
      fragment.push(c);
      if (toMenkContains(fragment.key())) continue; // Greedy extend.
      fragment.pop();
      if (fragment.isBlank) {
        // Passthrough: in-range but unmappable -- emit verbatim.
        if (!word.isBlank) {
          if (!menkLetterGetMapperCode(builder, word)) return null;
          word = new ShapeWord();
        }
        builder.push(c);
        fragment = new ShapeWordFragment();
        continue;
      }
      word.add(fragment);
      fragment = new ShapeWordFragment();
      fragment.push(c); // Start the next fragment with c inline.
    } else {
      if (!fragment.isBlank) {
        word.add(fragment);
        fragment = new ShapeWordFragment();
      }
      if (!word.isBlank) {
        if (!menkLetterGetMapperCode(builder, word)) return null;
        word = new ShapeWord();
      }
      builder.push(c);
    }
  }
  if (builder.length !== 0) builder.pop(); // Strip the sentinel.
  return builder;
}

// ---------------------------------------------------------------------------
// Public converters
// ---------------------------------------------------------------------------

/// True when [text] contains at least one MenkLetter code point
/// (a letter, a free variation selector, the vowel separator, or the
/// nirugu — the word connector alone does not count).
function containsMenkLetter(text) {
  for (let i = 0; i < text.length; i++) {
    const c = text.charCodeAt(i);
    if (
      isNormalLetter(c) ||
      isFreeVariationSelector(c) ||
      isVowelSeparator(c) ||
      isOtherMongolianCode(c)
    ) {
      return true;
    }
  }
  return false;
}

/// True when [text] contains at least one Z52 glyph code point.
function containsZ52(text) {
  for (let i = 0; i < text.length; i++) {
    const c = text.charCodeAt(i);
    if (isZ52Code(c) || isZ52Punct(c)) return true;
  }
  return false;
}

/// True when every code point of [text] is displayable as Z52: a Z52
/// letter, a Z52 punctuation mark, one of the shared Mongolian marks
/// the Z52 fonts carry (U+1801..=U+1805, U+1808, U+1809), or a space.
/// Empty text counts as Z52.
function isZ52Text(text) {
  for (let i = 0; i < text.length; i++) {
    const c = text.charCodeAt(i);
    if (c === 0x20) continue;
    if (isZ52Code(c) || isZ52Punct(c)) continue;
    if (
      c === 0x1801 || c === 0x1802 || c === 0x1803 || c === 0x1804 ||
      c === 0x1805 || c === 0x1808 || c === 0x1809
    ) {
      continue;
    }
    return false;
  }
  return true;
}

/// Converts Unicode Mongolian (MenkLetter) text to Z52. Input that
/// is not MenkLetter (or that the converter cannot map) is returned
/// unchanged, so applying it twice is safe.
function menkLetterToZ52(text) {
  if (text.length === 0 || isBlank(units(text))) return text;
  if (!containsMenkLetter(text)) return text; // Nothing to convert.

  // Stage 1: MenkLetter -> Zvvnmod hub.
  const hub0 = letterFromTranslate(units(text));
  if (hub0 === null) return text;
  // The hub carries the nirugu as U+E0E5 and a word-initial G+O as
  // U+E096 (both restored at stage 2's input).
  const hub = promoteWordInitialGO(
    replaceAll(hub0, NIRUGU_UNICODE, NIRUGU_HUB)
  );

  // The MenkLetter suffix joiner does not exist in Z52 text: the
  // shape stage only sees plain spaces.
  const flattened = replaceAll(hub, WORD_CONNECTOR, 0x20);
  const z52 = shapeTranslateToZ52(flattened);
  if (z52 === null) return text;
  return str(insertZ52Gap(z52));
}

/// Converts Z52 text to Unicode Mongolian (MenkLetter). Input that
/// is not Z52 (or that the converter cannot map) is returned
/// unchanged, so applying it twice is safe.
function z52ToMenkLetter(z52) {
  if (z52.length === 0 || isBlank(units(z52))) return z52;
  if (!containsZ52(z52)) return z52; // Nothing to convert.

  // Stage 1: Z52 -> Zvvnmod hub.
  const hub0 = shapeTranslate(stripZ52Gap(units(z52)));
  if (hub0 === null) return z52;
  let hub = replaceAll(hub0, NIRUGU_UNICODE, NIRUGU_HUB);
  hub = promoteWordInitialGO(hub);

  // Stage 2: hub -> MenkLetter (legacy spellings restored first).
  let legacy = replaceAll(hub, NIRUGU_HUB, NIRUGU_UNICODE);
  legacy = replaceAll(legacy, HUB_GO_ISOL, LEGACY_GO_FINA);
  const menk = letterToTranslate(legacy);
  if (menk === null) return z52;
  return str(menk);
}

module.exports = {
  menkLetterToZ52,
  z52ToMenkLetter,
  containsMenkLetter,
  containsZ52,
  isZ52Text,
};
