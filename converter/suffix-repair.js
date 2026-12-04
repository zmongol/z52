// Suffix-separator repair for MenkLetter input.
//
// A faithful JS port of the Zconvert Flutter app's
// lib/engine/suffix_repair.dart (itself a port of the fleet
// mongol-convert repair.rs). A spelling heuristic, not a
// morphological analyser: when an ordinary space (or NBSP) stands
// before one of the allowlisted separated case suffixes, it is
// almost always a damaged U+202F suffix separator, so the space is
// replaced with U+202F. The allowlist follows the separated case
// suffixes in the Unicode Mongolian spec (L2/2019/19130); ambiguous
// forms (bar, tür, dugar) are accepted only in the stem contexts
// where a corpus shows an ordinary space before them is almost
// always damage.
//
// Runs on code points (Dart runes); JS Array.from iterates code
// points, so astral characters in pasted text stay intact.
"use strict";

const isLetter = (c) => c >= 0x1820 && c <= 0x1842;

const isWordChar = (c) =>
  isLetter(c) || (c >= 0x180b && c <= 0x180f) || c === 0x200c || c === 0x200d;

function isMongolianWord(s) {
  let anyLetter = false;
  for (const c of s) {
    if (!isWordChar(c)) return false;
    if (isLetter(c)) anyLetter = true;
  }
  return anyLetter;
}

const ALPHANUMERIC = /^[\p{L}\p{N}]$/u;

// Any other token can take a suffix: a number, a Latin or Chinese
// word, a closing bracket or quote around a title, or a unit symbol.
// Sentence punctuation, opening brackets, other spaces, line starts
// and controls cannot.
const TOKEN_END_EXTRA = new Set([
  0x29, 0x5d, 0x7d, 0x22, 0x27, // ) ] } " '
  0x2019, 0x201d, 0x00bb, 0x203a, // ’ ” » ›
  0x300b, 0x300d, 0x300f, 0x3009, 0x3011, 0x3015, // 〉」』〉〕】
  0xff09, 0xff3d, 0xff5d, // ）］｝
  0xfe36, 0xfe38, 0xfe3a, 0xfe3c, 0xfe3e, 0xfe40, 0xfe42, 0xfe44,
  0x25, 0xff05, 0x2030, 0x00b0, 0x2103, 0x2109, // % ％ ‰ ° ℃ ℉
  0x2b, 0x24, 0x00a5, 0x20ac, 0x00a3, 0xffe5, 0x23, 0x2116, // + $ ¥ € £ ￥ # №
]);

function isTokenEnd(cp, ch) {
  if (ALPHANUMERIC.test(ch)) return true;
  return TOKEN_END_EXTRA.has(cp);
}

const isWhitespace = (c) =>
  c === 0x09 ||
  c === 0x0a ||
  c === 0x0b ||
  c === 0x0c ||
  c === 0x0d ||
  c === 0x20 ||
  c === 0x85 ||
  c === 0xa0 ||
  c === 0x1680 ||
  (c >= 0x2000 && c <= 0x200a) ||
  c === 0x2028 ||
  c === 0x2029 ||
  c === 0x202f ||
  c === 0x205f ||
  c === 0x3000;

const isTerminator = (c) =>
  isWhitespace(c) ||
  (c >= 0x1800 && c <= 0x1809) ||
  c === 0x2e || // .
  c === 0x2c || // ,
  c === 0x3b || // ;
  c === 0x3a || // :
  c === 0x21 || // !
  c === 0x3f || // ?
  c === 0x29 || // )
  c === 0x5d || // ]
  c === 0x7d || // }
  c === 0x22 || // "
  c === 0x27; // '

// Final consonants that select the T-initial allomorph.
// (Extracted from repair.rs T_SELECTING.)
const T_SELECTING = new Set([
  0x182a, 0x182d, 0x182c, 0x1837, 0x1830, 0x1831, 0x1833, 0x1832,
  0x1834, 0x183a, 0x182b, 0x1839, 0x183d, 0x183c, 0x183e,
]);

const eq = (a, b) =>
  a.length === b.length && a.every((v, i) => v === b[i]);

// Rendering after NNBSP depends only on the suffix, so no
// vowel-harmony check is made. These rules only decline stems after
// which the same letters are usually an independent word.
function suffixContext(previous, suffix) {
  let last = null;
  for (let i = previous.length - 1; i >= 0; i--) {
    if (isLetter(previous[i])) {
      last = previous[i];
      break;
    }
  }
  const dugar = [0x1833, 0x1824, 0x182d, 0x1820, 0x1837];
  const dugarH = [0x1833, 0x1826, 0x182d, 0x1821, 0x1837];
  const tai = [0x1832, 0x1820, 0x1822];
  const tei = [0x1832, 0x1821, 0x1822];
  const bar = [0x182a, 0x1820, 0x1837];
  const ber = [0x182a, 0x1821, 0x1837];
  const ban = [0x182a, 0x1820, 0x1828];
  const ben = [0x182a, 0x1821, 0x1828];

  // After a Mongolian word, dugar is an independent word (ordinals
  // attach to numeral words). After a number or any other token it
  // is the ordinal.
  if (eq(suffix, dugar) || eq(suffix, dugarH)) return false;
  if (eq(suffix, tai) || eq(suffix, tei)) return true;
  // After a vowel or n, a T-initial form is the independent word tür.
  if (suffix.length !== 0 && suffix[0] === 0x1832) {
    return last !== null && T_SELECTING.has(last);
  }
  // After a consonant, bar is usually the independent word (tiger,
  // bar). A final YA is a diphthong, and a chachlag stem ends in A/E.
  if (eq(suffix, bar) || eq(suffix, ber) || eq(suffix, ban) || eq(suffix, ben)) {
    return last !== null && (last <= 0x1827 || last === 0x1836);
  }
  return true;
}

function startsWithAt(text, offset, prefix) {
  if (offset + prefix.length > text.length) return false;
  for (let i = 0; i < prefix.length; i++) {
    if (text[offset + i] !== prefix[i]) return false;
  }
  return true;
}

// The allowlisted separated case suffixes (MenkLetter spellings),
// extracted from repair.rs SUFFIXES — do not edit by hand.
const SUFFIX_SEPARATORS = [
  [0x1836, 0x1822, 0x1828],
  [0x1824, 0x1828],
  [0x1826, 0x1828],
  [0x1824],
  [0x1826],
  [0x1836, 0x1822],
  [0x1822],
  [0x1833, 0x1824],
  [0x1833, 0x1826],
  [0x1832, 0x1824],
  [0x1832, 0x1826],
  [0x1833, 0x1824, 0x1837],
  [0x1833, 0x1826, 0x1837],
  [0x1832, 0x1824, 0x1837],
  [0x1832, 0x1826, 0x1837],
  [0x1820, 0x1834, 0x1820],
  [0x1821, 0x1834, 0x1821],
  [0x1822, 0x1836, 0x1820, 0x1837],
  [0x1822, 0x1836, 0x1821, 0x1837],
  [0x1822, 0x1836, 0x1820, 0x1828],
  [0x1822, 0x1836, 0x1821, 0x1828],
  [0x182f, 0x1824, 0x182d, 0x180e, 0x1820],
  [0x182f, 0x1826, 0x182d, 0x1821],
  [0x1828, 0x1824, 0x182d, 0x1824, 0x1833],
  [0x1828, 0x1826, 0x182d, 0x1826, 0x1833],
  [0x1824, 0x1833],
  [0x1826, 0x1833],
  [0x1833, 0x1820, 0x182d, 0x1820, 0x1828],
  [0x1833, 0x1821, 0x182d, 0x1821, 0x1828],
  [0x1832, 0x1820, 0x182d, 0x1820, 0x1828],
  [0x1832, 0x1821, 0x182d, 0x1821, 0x1828],
  [0x1836, 0x1824, 0x182d, 0x1820, 0x1828],
  [0x1836, 0x1826, 0x182d, 0x1821, 0x1828],
  [0x1820, 0x1834, 0x1820, 0x182d, 0x1820, 0x1828],
  [0x1821, 0x1834, 0x1821, 0x182d, 0x1821, 0x1828],
  [0x1833, 0x1824, 0x1828, 0x1822],
  [0x1833, 0x1826, 0x1828, 0x1822],
  [0x1832, 0x1824, 0x1828, 0x1822],
  [0x1832, 0x1826, 0x1828, 0x1822],
  [0x1833, 0x1820, 0x182c, 0x1822],
  [0x1833, 0x1821, 0x182c, 0x1822],
  [0x1832, 0x1820, 0x182c, 0x1822],
  [0x1832, 0x1821, 0x182c, 0x1822],
  [0x1832, 0x1821, 0x182c, 0x1821, 0x1828],
  [0x182a, 0x1820, 0x1837],
  [0x182a, 0x1821, 0x1837],
  [0x182a, 0x1820, 0x1828],
  [0x182a, 0x1821, 0x1828],
  [0x1832, 0x1820, 0x1822],
  [0x1832, 0x1821, 0x1822],
  [0x1828, 0x1820, 0x1837],
  [0x1828, 0x1821, 0x1837],
  [0x1833, 0x1824, 0x182d, 0x1820, 0x1837],
  [0x1833, 0x1826, 0x182d, 0x1821, 0x1837],
];

/// Replace a single ordinary or non-breaking space before an
/// allowlisted suffix with U+202F. Existing suffix boundaries,
/// layout and word letters stay untouched. Runs joined without a
/// space are never split.
/// Returns { text, repairs }.
function repairDetachedSuffixes(input) {
  const chars = Array.from(input);
  const cps = chars.map((ch) => ch.codePointAt(0));
  let out = "";
  let repairs = 0;
  let copied = 0;
  let wordStart = 0;
  for (let offset = 0; offset < cps.length; offset++) {
    const c = cps[offset];
    if (c === 0x20 || c === 0x00a0) {
      const next = offset + 1;
      const previous = cps.slice(wordStart, offset);
      const word = isMongolianWord(previous);
      const otherToken =
        previous.length === 0 &&
        offset > 0 &&
        isTokenEnd(cps[offset - 1], chars[offset - 1]);
      // Bound the lookahead to the short suffix inventory.
      let isSuffix = false;
      if (word || otherToken) {
        for (const suffix of SUFFIX_SEPARATORS) {
          if (!startsWithAt(cps, next, suffix)) continue;
          if (word && !suffixContext(previous, suffix)) continue;
          const after = next + suffix.length;
          if (after >= cps.length || isTerminator(cps[after])) {
            isSuffix = true;
            break;
          }
        }
      }
      if (isSuffix) {
        out += chars.slice(copied, offset).join("");
        out += "\u202f";
        copied = next;
        repairs++;
      }
    }
    if (!isWordChar(c)) {
      wordStart = offset + 1;
    }
  }
  if (repairs === 0) return { text: input, repairs: 0 };
  out += chars.slice(copied).join("");
  return { text: out, repairs };
}

module.exports = { repairDetachedSuffixes };
