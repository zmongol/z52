# Z52 (Zcode) Specification

**Version 1.0 (draft)** — 2026-11-29

## Status of this document

This specification describes the Z52 encoding as it is actually
implemented by the Zmongol fleet's converters. Every rule below was
derived from the behaviour of the reference implementations, not
designed on paper:

- **Reference converter (normative):** the Zconvert Flutter app's
  Dart engine — `z52_convert.dart`, `z52_tables.dart`,
  `suffix_repair.dart`.
  Where implementations disagree, the Dart engine's behaviour is the
  specification, and the disagreement is documented in §7.
- **JS port of the reference:** `engine/z52-convert.js` +
  `engine/suffix-repair.js` + `engine/convert.js` in the Zconvert
  WeChat mini program,
  vendored into this package under `tools/engine/` so the
  conformance suite is self-contained. It is behaviourally identical
  to the Dart engine on every vector in `conformance/vectors.json`.
- **Second implementation:** `convert.mjs`, the mongol-convert WASM
  build used by the news pipeline.
  It agrees with the reference on the conformance lexicon and on the
  canonical sentence; one divergence in running text is documented
  in §7.1.
- **Origin:** both converters descend from the Paiza IME engine,
  whose C++ tables
  (`z52_tables.h`) were generated from the Java "meco" fragment maps
  of the mongol-convert project.

The machine-readable conformance suite lives in `conformance/`
(`vectors.json` + `run.mjs` + `README.md`). The reference normaliser
lives in `tools/normalize.mjs`.

---

## 1. What Z52 is

Z52 (also called **Zcode**) is a text encoding for the traditional
Mongolian script, designed so that text can be stored, typed and
exchanged **letter by letter**, with all positional shaping
(initial / medial / final / isolated forms, ligatures, vowel
harmony presentation) delegated to the font.

Design model:

1. **One code per letter-shape class.** A Z52 code stands for a
   letter in a specific shape family (the shape distinctions the
   script's orthography actually uses — e.g. toothed vs. tailed
   forms, hooked vs. straight forms). The code does **not** encode
   the positional variant: the same code is used word-initially,
   medially and finally.
2. **The font does the joining.** A Z52 font (fleet fonts: *Z52
   Tsagaan Tig*, *Z52 Ordos Tig*) selects positional forms with
   OpenType substitution (`init`, `medi`, `fina`, `isol`, `rclt`
   features). Correctly encoded Z52 text therefore contains **no
   variation selectors and no shaping controls at all** — no
   U+180B–U+180E, no U+200C/U+200D inside words.
3. **Logical order, vertical rendering.** Text is stored in reading
   order and rendered as vertical columns by the consuming
   application/font stack, exactly like Unicode Mongolian text.
4. **Conversion, not interchange.** Z52 code points occupy
   unassigned space inside the Unicode Mongolian block
   (U+1800–U+18AF). Z52 text is **not** Unicode Mongolian text and
   must not be interchanged as if it were: it requires a Z52 font to
   display and the converters of §3 to become standard text. The
   fleet's interchange/storage format for finished text is Z52
   itself (the news corpus, the IME dictionaries); the fleet's
   external boundary format is Mongolian Unicode ("Menk" /
   MenkLetter spelling).

The Paiza engine states the same model from the other side
(`paiza/src/core/output_encoding.h`): Z52 is the engine's canonical
internal text form; MenkLetter and UTN57 (Annex A) are derived
encodings produced at the commit/display boundary.

## 2. Code inventory

### 2.1 Z52 codes

| Class | Count | Range | Notes |
|---|---|---|---|
| Letters | 52 | U+1865–U+18AA | Gaps: U+1869, U+1879–U+1886, U+1892, U+1895 are not Z52 codes. |
| Punctuation | 21 | U+184F–U+1863 | Contiguous; mapping to Unicode punctuation in §3.5. |

In addition, Z52 *text* may contain the following shared Mongolian
marks, which pass through conversion unchanged (the reference
engine's `isZ52Text` set): U+1801, U+1802, U+1803, U+1804, U+1805,
U+1808, U+1809, and the space U+0020. The narrow no-break space
U+202F appears in Z52 text only as the punctuation gap of §3.5 and
is produced by conversion, never typed.

### 2.2 The hub code set (internal)

Conversion is two-stage through an internal intermediate alphabet,
**Zvvnmod** (the "hub"): 141 codes, U+E000–U+E144 (Unicode Private
Use Area). Hub codes are an implementation detail of the converters
— they never appear in stored Z52 or Unicode text — with three
exceptions an implementer must know:

- U+E0E5 is the hub's nirugu (the converter swaps U+180A ⇄ U+E0E5
  at the stage boundary; §3.3).
- U+E096 (word-initial G+O ligature) vs. U+E09C (legacy medial
  G+O): the letter stage promotes U+E09C → U+E096 at word starts;
  the shape stage restores the legacy forms on the way back (§3.3).
- U+E666 is an internal sentinel used by the Paiza engine's word
  finaliser; it must never appear in converter output.

### 2.3 Tables

All conversion knowledge lives in fragment tables (maximal letter
fragments, matched longest-first). Entry counts in the reference
tables:

| Table | Entries | Purpose |
|---|---|---|
| `kFromZ52` | 440 | Z52 fragment → hub fragment |
| `kToMenkLetter` | 229 (+44 chagh, +44 hundii variants) | hub fragment → Unicode letters |
| `kFromMenkLetter` | 996 (+8 chagh, +8 hundii, +8 saarmag, +4 W-with-ehshig variants) | Unicode fragment → hub fragment |
| `kToZ52` | 144 | hub fragment → Z52 fragment |
| `kUnicodeToZ52Punctuation` | 21 | Unicode punctuation → Z52 punctuation |

**Machine-readable tables live in:** `z52_tables.dart` (reference,
Zconvert app), `paiza/src/core/z52_tables.h` (C++), and the vendored
`tools/engine/z52-tables.js` in this package. The UTN57 dictionary
is separate (Annex A). This document summarises the tables; it does
not reproduce them — an implementation must take the tables from
one of those files, not from this prose.

### 2.4 The Unicode side

Unicode Mongolian as used by the fleet ("MenkLetter" spelling):

- Letters U+1820–U+1842.
- Free variation selectors FVS1–FVS3: U+180B, U+180C, U+180D.
- Mongolian vowel separator MVS: U+180E.
- Nirugu: U+180A.
- Suffix connector: U+202F (NARROW NO-BREAK SPACE) joining a stem to
  a separated case suffix.
- Word separator inside text: U+0020.

## 3. Conversion rules

### 3.1 Architecture

```
Z52 ──kFromZ52──▶ hub ──kToMenkLetter──▶ Mongolian Unicode
Z52 ◀──kToZ52─── hub ◀──kFromMenkLetter── Mongolian Unicode
```

Each direction runs a **letter stage** (fragment table lookup with
context rules) followed by a **shape stage** in the Z52 direction,
or the reverse order of concerns in the Unicode direction; between
the stages the converter applies the hub normalisations of §3.3.
Conversion is word-by-word: the input is split into words on
non-letter characters, each word is mapped independently, and the
separators are carried through (with the punctuation rules of
§3.5).

### 3.2 Word nature (vowel harmony)

While scanning a Unicode word, the letter stage latches the word's
**nature** from its vowels, and the nature selects the table
variants used for the rest of the word:

- **chagh** (masculine) — the word contains U+1820, U+1823 or
  U+1824;
- **hundii** (feminine) — the word contains U+1821, U+1825 or
  U+1826;
- **saarmag** (neutral) — neither.

The nature is latched by the first decisive vowel and is not reset
mid-word. In the Z52 direction the nature is recovered from the hub
forms instead (a hub word containing U+E005 or U+E006 is chagh).

### 3.3 Context rules in the letter stage

The fragment mapper is not a pure table lookup; the reference
implementation applies these context rules (all observable in the
conformance vectors):

1. **Devsger-I doubling.** A word-final I written with a devsger
   (U+1822 U+180B, or a bare final U+1822 after U+1828) maps to the
   doubled-I hub fragment; the reverse direction restores the
   correct spelling, including the FVS3 form where the tables
   require it (see the *sain* case, §4.6).
2. **W after a vowel** uses the dedicated hub fragment (U+E10B)
   rather than the consonantal W fragment.
3. **T before a consonant** (or word-finally after the relevant
   finals) maps to U+E043 instead of the default T fragment.
4. **GA before a consonant** maps to the doubled fragment
   U+E005 U+E005 (chagh) / U+E031 (hundii); **GA after ANG keeps
   its hook** (U+E031) — the "England" case: a GA following an ANG
   fragment does not take the plain form.
5. **Nirugu.** U+180A is swapped to the hub code U+E0E5 on entry to
   the shape stage and restored on exit, so nirugu never
   participates in fragment matching.
6. **Word-initial G+O promotion.** The legacy medial G+O fragment
   U+E09C is promoted to the word-initial ligature U+E096 when it
   begins a word; the return path restores U+E09C (and the related
   legacy form U+E09D → U+E096) so legacy spellings round-trip.
7. **FVS3+I collapse.** In the letter stage, when a fragment maps
   to the hub code U+E031, an FVS3+I sequence (U+180D U+1822) that
   the mapper has just emitted — or that the next fragment's
   mapping contains — collapses to a single I. (This rule is the
   mechanism behind the two-step canonicalisation in §4.4.)

### 3.4 Failure behaviour (fail-safe)

- If **any** word of the input fails to map completely, the
  converter returns the **entire input unchanged**. Partial
  conversion never happens.
- A code point that cannot begin any fragment is passed through
  verbatim (this is what carries digits, Latin letters and other
  foreign text through both directions; §5).
- Both converters are safe to apply to their own output: applying
  `z52ToMenkLetter` to Unicode text, or `menkLetterToZ52` to Z52
  text, returns the input unchanged (idempotent in the cross
  direction).

### 3.5 Punctuation

Unicode punctuation maps to the 21 Z52 punctuation codes:

| Unicode | Z52 | | Unicode | Z52 |
|---|---|---|---|---|
| U+00B7 (·) | U+184F | | U+203B (※) | U+1861 |
| U+2048 (⁈) | U+1850 | | U+002D (-) | U+1862 |
| U+2049 (⁉) | U+1851 | | U+007C (\|) | U+1863 |
| U+0021 (!) | U+1852 | | U+0028 ( ( ) | U+1855 |
| U+003F (?) | U+1853 | | U+0029 ( ) ) | U+1856 |
| U+003B (;) | U+1854 | | U+3008 (〈) | U+1857 |
| U+3009 (〉) | U+1858 | | U+3014 (〔) | U+1859 |
| U+3015 (〕) | U+185A | | U+300A (《) | U+185B |
| U+300B (》) | U+185C | | U+300E (『) | U+185D |
| U+300F (』) | U+185E | | U+002C (,) | U+185F |
| U+00D7 (×) | U+1860 | | | |

The Mongolian comma U+1803 is a shared mark (§2.1) and passes
through as itself.

**The punctuation gap.** In Z52 text, punctuation is separated from
an adjacent word by a gap of exactly one U+202F on the side(s)
where the mark needs visual separation:

- U+184F takes the gap on **both** sides.
- Gap **before** the mark: U+1850–U+1855, U+1857, U+1859, U+185B,
  U+185D, U+185F.
- Gap **after** the mark: U+1856, U+1858, U+185A, U+185C, U+185E.
- All other Z52 punctuation takes no gap.

The gap is inserted only when the neighbouring character is a word
character — never at the start of a text and never next to other
whitespace. On the way to Unicode the gap is stripped (a U+202F
before Z52 punctuation simply disappears); an ordinary space in the
gap position is likewise consumed. Input with or without the gap
therefore converts to identical Unicode; the gap is a presentational
feature of Z52 text, and its canonical placement is fixed by §4.2
rule C2.

### 3.6 Suffix repair (Unicode input preparation)

Suffix repair is **not part of the converters** and not part of
canonicalisation. It is a spelling heuristic applied to *Unicode
input* by the application facade (`convertText` in the apps,
`translate_with_options(..., repair=true)` in convert.mjs) before
`menkLetterToZ52` runs:

- When an ordinary space (U+0020 or U+00A0) stands before one of
  the **55 allowlisted separated case suffixes**, the space is
  replaced by the connector U+202F.
- Context restrictions: the suffix *dugar* is never joined after a
  Mongolian word (it joins after numbers and other tokens);
  T-initial suffixes join only after stems ending in one of 15
  T-selecting finals; *bar/ber* join only after vowel-final stems
  and *ban/ben* only after vowel/YA/chachlag finals; *tai/tei*
  always join.
- The six conformance cases are in `vectors.json` (`suffixRepair`).

Repair matters to this specification for one reason: the canonical
sentence vector (§4.1) is defined on the facade path — repair, then
convert — because that is the path every fleet application uses.

---

## 4. Canonical Form

### 4.1 Definition

> **Canonical Z52** is the fixpoint of the round trip under the
> reference converter:
>
> ```
> canonical(z)  ⇔  menkLetterToZ52(z52ToMenkLetter(z)) = z
> ```
>
> The canonical form of an arbitrary Z52 text is obtained by
> iterating the round trip until the text stops changing.
> `tools/normalize.mjs` implements exactly this (with the
> divergent-word handling of §4.5).

Measured behaviour of the iteration:

- Over the 500-word conformance lexicon, every word reaches its
  fixpoint in **at most 2 round trips**; no word fails to converge.
- Over real text (the fleet news corpus: 607 drafts), a 38-draft
  sample shows 19 drafts already canonical, 17 changed by
  normalisation (the dominant change is the §7.1 standalone-I
  spelling), and 2 containing divergent-class words (§4.5).
- The canonical sentence of the conformance suite (a real fleet
  sentence, Unicode side in MenkLetter spelling with its suffix
  separators written as ordinary spaces) converts — via the facade
  path of §3.6 — to a Z52 text that is a fixpoint.

Canonical form is a property of **Z52 text**. It standardises which
of several converter-equivalent Z52 spellings is *the* spelling, so
that dictionaries, corpora and search indexes can compare Z52
strings byte-for-byte. It does not change what a text says — with
one documented exception (§4.4, the two-step word) and one
documented loss (§4.7).

### 4.2 The placement rules

The fixpoint is characterised by these concrete rules. A Z52 text
is canonical iff all of them hold (and it is a fixpoint — the rules
are the human-readable content of the fixpoint on all measured
data):

- **C1 — Converter letter choices.** Every word is spelled exactly
  as the reference converter produces it from its Unicode form.
  Dictionary spellings that differ from the converter's output are
  non-canonical (§4.4).
- **C2 — Punctuation gap.** Z52 punctuation that takes a gap (§3.5)
  is separated from an adjacent word character by exactly one
  U+202F on the gap side(s). An ordinary space in that position is
  non-canonical; no gap appears at text start or next to other
  whitespace.
- **C3 — Suffix boundaries are ordinary spaces.** The U+202F suffix
  connector of the Unicode spelling has **no distinct Z52
  representation**: in running Z52 text a joined suffix is simply a
  separate space-separated token, and a stray U+202F between words
  canonicalises to U+0020. A detached suffix standing alone (as in
  a dictionary entry) is written with exactly **one leading
  U+0020** before its bare form (§4.3).
- **C4 — No variation selectors.** Canonical Z52 contains no
  U+180B–U+180E and no U+200C/U+200D inside words. All FVS/MVS
  information of the Unicode spelling is carried by the choice of
  Z52 letter codes (and is restored by the reverse conversion where
  the tables define it — §4.6).
- **C5 — Whitespace is otherwise untouched.** Normalisation does
  not collapse multiple spaces, does not trim leading/trailing
  whitespace, and does not alter line breaks. (Consequence of C3: a
  suffix token that begins a line keeps its flattened boundary as
  an explicit space after the newline.)
- **C6 — Foreign content passes through.** Digits, Latin letters,
  `%` and other non-Z52 content are carried unchanged (§5); they
  are neither Z52 nor non-canonical.

### 4.3 The detached class (10 words)

Ten of the 500 lexicon entries are **detached suffix fragments**:
their Unicode form begins with the connector U+202F — they are
suffixes recorded in the dictionary as standalone entries. The
reference converter maps such an entry to a Z52 string beginning
with one ordinary space: the connector flattens to U+0020, per rule
C3. Their bare Z52 forms (as printed in the dictionary) are
therefore **not** canonical; the canonical standalone form is
`U+0020 + bare form`:

| Unicode (Menk) | Lexicon Z52 | Canonical Z52 |
|---|---|---|
| U+202F U+1826 U+1828 | U+186D U+1867 | U+0020 U+186D U+1867 |
| U+202F U+1836 U+180B U+1822 U+1828 | U+186C U+186C U+1867 | U+0020 U+186C U+186C U+1867 |
| U+202F U+1824 | U+1873 | U+0020 U+1873 |
| U+202F U+1836 U+180B U+1822 U+1820 U+1828 | U+186C U+186C U+186A U+1867 | U+0020 U+186C U+186C U+186A U+1867 |
| U+202F U+1836 U+180B U+1822 U+1820 U+1837 | U+186C U+186C U+186A U+189D | U+0020 U+186C U+186C U+186A U+189D |
| U+202F U+1824 U+1824 | U+186D U+1873 | U+0020 U+186D U+1873 |
| U+202F U+1836 U+180B U+1822 U+182F | U+186C U+186C U+1890 | U+0020 U+186C U+186C U+1890 |
| U+202F U+1824 U+1833 | U+186D U+186D U+1867 | U+0020 U+186D U+186D U+1867 |
| U+202F U+1836 U+180B U+1822 U+1828 U+180D U+1823 U+182D U+1823 U+1833 U+180B U+1823 U+182D U+1820 U+1823 U+1828 | U+186C U+186C U+1891 U+186D U+1871 U+1871 U+186D U+1899 U+186D U+1871 U+1871 U+186A U+186D U+1867 | U+0020 + the same |
| U+202F U+1836 U+180B U+1822 U+182D U+1835 U+1821 U+182C U+1821 U+1837 | U+186C U+186C U+188A U+189B U+186A U+188A U+186A U+189D | U+0020 + the same |

In the conformance suite these entries carry `class: "detached"`,
and a conformant implementation must produce the space-prefixed
form from the Unicode entry.

### 4.4 The oracle-parity class (10 words)

For ten lexicon entries, the dictionary's recorded Z52 spelling
differs from what the reference converter produces from the same
Unicode word. The two fleet converters (Dart/JS and convert.mjs)
**agree with each other** on all ten; the dictionary is the
outlier. Canonical form follows the converters (rule C1): the
canonical spelling is the converter's output ("oracle" column):

| Unicode (Menk) | Lexicon Z52 | Canonical (= converter) Z52 |
|---|---|---|
| U+1822 | U+186B | U+1865 U+186B |
| U+1832 U+1829 | U+1898 U+186A U+188A | U+1898 U+186A U+186C U+1868 |
| U+182A U+1826 U+1837 U+182C U+1825 U+180D U+1822 U+1828 | U+1874 U+186D U+186C U+189E U+188B U+186D U+186C U+186C U+1867 | **see below** |
| U+1836 U+1820 U+182E U+1820 U+182E U+1823 U+1832 U+180B U+1823 | U+189C U+186A U+188E U+186A U+188E U+186D U+1898 U+186D | U+189C U+186A U+188E U+186A U+188E U+186D U+1898 U+1873 |
| U+182C U+1825 U+182E U+1823 U+1828 U+1822 | U+188B U+186D U+186C U+188E U+186D U+1867 U+186B | U+188B U+186D U+186C U+188E U+186D U+1871 U+186B |
| U+1837 U+1823 U+1820 U+1833 U+180B U+1823 | U+189E U+186D U+186A U+1899 U+186D | U+189E U+186D U+186A U+1899 U+1873 |
| U+182A U+1820 U+1828 U+1821 U+182A | U+1873 U+186A U+1867 U+1865 U+1872 | U+1873 U+186A U+1871 U+186A U+1872 |
| U+182F U+1826 U+183A U+182F U+1827 U+1833 U+180B U+1823 | U+188F U+186D U+186C U+18A4 U+1891 U+189F U+1899 U+186D | U+188F U+186D U+186C U+18A4 U+1891 U+189F U+1899 U+1873 |
| U+182E U+1820 U+1828 U+180B | U+188C U+186A U+1871 | U+188C U+186A U+1867 |
| U+182F U+1823 U+1823 | U+188F U+186D U+186D | U+188F U+186D U+1873 |

**The two-step word.** The third entry (the FVS3 word
U+182A U+1826 U+1837 U+182C U+1825 **U+180D** U+1822 U+1828) is the
single case where the converter's one-step output is not itself
canonical: one round trip produces
U+1874 U+186D U+186C U+189E U+188B U+186D U+186C U+1867, and a
second round trip contracts it to the fixpoint
**U+1874 U+186D U+186C U+189E U+188B U+186D U+1867**. That fixpoint's
Unicode reading is U+182A U+1826 U+1837 U+182C U+1825 U+1828 — the
FVS3 and the I are gone (mechanism: rule §3.3.7, the FVS3+I
collapse, applied on the second pass). This is the one place where
canonicalisation changes which Unicode spelling a Z52 text
denotes; it is recorded here rather than silently normalised away.
In the conformance suite the entry carries both `oracleZ52`
(one-step) and `canonicalZ52` (the fixpoint).

### 4.5 The divergent class (no canonical form)

A small class of words has **no fixpoint at all**: each round trip
adds exactly one U+186A to the Z52 form (and one U+1820 to the
Unicode form), without bound. The signature is visible on the
Unicode side: the word contains the sequence
**U+180E U+1820 U+1820** (MVS followed by a double A). The forward
conversion of such a word is unproblematic — both converters agree
on it — but the reverse conversion rewrites the word's U+1821 (E)
vowels as U+1820 (A), and the doubled A then re-enters the cycle.

Five examples from real fleet text are in the conformance suite
(`divergent`), each with its source draft. Measured frequency:
3 distinct tokens among 11,925 tokens in a 120-draft scan.

**Rule for v1.0:** no canonical form is defined for this class.
Normalisers MUST carry divergent words through unchanged (the
reference normaliser detects them, masks them out while the rest
of the text is canonicalised, and restores them verbatim); they
MUST NOT iterate them. A future version of this specification
should fix the underlying converter asymmetry (the E→A rewrite)
rather than legislate around it.

### 4.6 Case study: *sain* and FVS restoration

The word *sain* has two Unicode spellings in the fleet: plain
(U+1830 U+1820 U+1836 U+1822 U+1828) and with FVS3
(U+1830 U+1820 U+1836 U+1822 **U+180D** U+1822 U+1828). Both map to
the same Z52 (U+1894 U+186A U+186C U+186C U+1867), and the reverse
conversion restores the **FVS3 spelling**. So on the Unicode side,
the FVS3 spelling is the one that round-trips; the plain spelling
is a one-way input. Z52 itself is unaffected: both spellings share
one canonical Z52 form (rule C4).

### 4.7 Known loss: the bare-I suffix join

Rule C3 has one sharp edge. A suffix consisting of the bare letter
I (U+1822), joined to its stem with U+202F, converts to Z52 as the
single token U+186B — which the reverse conversion reads back as
the **independent word** U+1822 with an ordinary space: the join is
not recoverable. (Every other tested suffix — *ün*, *iyan*, *ud* and the rest —
restores its U+202F join on the round trip, because its Z52 token
cannot be mistaken for a standalone word.) Texts that must preserve the bare-I join
byte-exactly on the Unicode side should not rely on a Z52 round
trip for that token.

---

## 5. Digits and punctuation passthrough

- **Digits are not Z52 codes.** Neither are `%`, Latin letters, or
  any other non-Mongolian characters. In both conversion directions
  they pass through unchanged (converter rule §3.4: a code point
  that cannot begin a fragment is copied verbatim). The canonical
  sentence vector contains "11"; real corpus text contains figures
  such as "43900000000" and "5%" — all carried byte-for-byte.
- A consequence for text detection: `isZ52Text("11")` is false —
  digits alone do not make a text Z52. Digits are neutral content
  that may appear *inside* Z52 text.
- **The Z52 fonts ship no digit glyphs.** That is a font matter,
  not an encoding matter: the encoding neither assigns digit codes
  nor forbids digits in Z52 text. Rendering digits in a Z52 column
  is the font/rendering layer's problem (fallback font), exactly as
  it is for `%` or Latin brand names.
- Punctuation is the exception to passthrough: the 21 marks of
  §3.5 have real Z52 codes and convert; the shared Mongolian marks
  of §2.1 pass through as themselves.

---

## Annex A. UTN57

UTN57 is a second derived encoding of the traditional script,
produced by the same engine family (Paiza's
`output_encoding.h`: like MenkLetter, it is generated from Z52 at
the commit/display boundary). It is **not** a letter encoding:

- **The mapping is a dictionary, not a conversion.** Z52 → UTN57 is
  an exact whole-word table lookup. The full table
  (`paiza/data/utn57_dictionary.txt`, generated 2026-11-18 from the
  mongol-convert project's `zvvnmod-utn57` backend) has 499,925
  rows — one for every word of the fleet dictionary, and every
  dictionary word does have a UTN57 form. A word that is not in the
  table has no compositional UTN57 spelling; the reference facade
  falls back to the MenkLetter conversion for unknown words.
- **UTN57 → Z52 is first-wins.** The reverse map is built by
  scanning the dictionary in order and keeping the **first** Z52
  spelling that claims each UTN57 string (`setdefault` semantics,
  matching `paiza/tools/z52_utn57.py`). Collisions are therefore
  resolved silently in favour of the earlier dictionary entry, and
  the losing spellings do not round-trip.
- **Collisions are real at scale.** Of the full table's 497,617
  distinct UTN57 strings, 2,269 are claimed by more than one Z52
  spelling (4,577 rows). UTN57 is a lossy interchange form; Z52 is
  the fleet's canonical storage form precisely because it is not.

The 2 collisions inside the conformance lexicon (both are in
`vectors.json`, `utn57Collisions`):

| UTN57 | Claimants (Z52) | Winner (first in dictionary order) | Lexicon's own form |
|---|---|---|---|
| U+182A U+1822 | U+1873 U+186B · U+1873 U+186C U+1866 | U+1873 U+186B | U+1873 U+186C U+1866 (the loser) |
| U+182A U+1820 U+180B | U+1873 U+1868 · U+1873 U+186A U+1868 | U+1873 U+1868 | U+1873 U+186A U+1868 (the loser) |

In both cases the lexicon word itself is spelled with the losing
claimant, so those two words convert Z52 → UTN57 exactly but come
back as the winner's spelling. The reduced table shipped in the
Zconvert mini program (13,131 entries: the IME subset plus a
supplement) contains 13 multiply-claimed UTN57 strings, resolved
the same way.

UTN57 has no canonical form of its own in this version of the
specification; canonical UTN57 for a text is defined, if needed, as
the UTN57 conversion of its Canonical Z52.

---

## 7. Implementation disagreements

The fleet has two independent converter implementations. They agree
on the whole conformance lexicon (as isolated words), on the
canonical sentence byte-for-byte, and on the forward conversion of
every divergent-class word measured. The disagreements found while
writing this specification:

### 7.1 Standalone U+1822 (I) in running text — reference wins

In running text, the standalone word U+1822 converts differently:

- **Reference (Dart/JS):** U+1865 U+186B (two codes).
- **convert.mjs (mongol-convert WASM):** U+186B (one code).

Minimal repro: the phrase "ᠪᠣᠯ ᠢ ᠪᠠᠨ" yields
`… U+0020 U+1865 U+186B U+0020 …` from the reference and
`… U+0020 U+186B U+0020 …` from convert.mjs. As an isolated
dictionary entry both produce U+1865 U+186B (that is the
oracle-parity entry of §4.4) — the WASM build's one-code form only
appears when the word is converted as part of a longer text, which
is why the lexicon tests never caught it.

**Resolution:** the reference behaviour is canonical (§4.4, first
row). Practical consequence: the news drafts on disk were produced
by convert.mjs and carry the one-code form (29 occurrences in the
38-draft sample); they normalise to the two-code form under
`tools/normalize.mjs`. Nothing else in those drafts changes except
the divergent words of §4.5, which are carried unchanged.

### 7.2 The dictionary vs. both converters

On the 10 oracle-parity words (§4.4) the fleet dictionary
(`words.db`, the source of the conformance lexicon) disagrees with
both converters, which agree with each other. **Resolution:**
canonical form follows the converters. The dictionary entries are
the anomaly — most plausibly hand-curated or produced by an older
converter revision — and a future dictionary rebuild should take
the converter output.

### 7.3 Misleading glosses in a UTN57 test file

The collision comments in the Zconvert mini program's
`tests/utn57.test.js` gloss the two §A collision pairs with the
wrong word identities (the code points asserted by the test are
correct; the prose glosses are not). **Resolution:** the code
points in Annex A govern. (Noted here because this specification's
first draft was nearly misled by them.)

### 7.4 Out of scope differences

convert.mjs exposes additional targets the reference facade does
not (`delehi`, `zvvnmod`, `menk_shape`, `utn57_shape`). They are
internal or legacy encodings of the mongol-convert project and are
outside this specification.

---

## 8. Versioning

- This is **Version 1.0 (draft)**. It describes the converters as
  shipped in the fleet in November 2026.
- Canonical Form (§4) is defined relative to the reference
  converter. Any future change to the reference tables or rules
  that moves an existing fixpoint is a **specification change**:
  it requires a new version of this document and a regenerated
  `conformance/vectors.json` (which carries `"version": "1.0-draft"`).
- Changes that do not move any fixpoint (new dictionary words,
  additional UTN57 rows, font changes) do not require a version
  bump.
- Known candidates for a future version: fixing the divergent-class
  asymmetry (§4.5), and deciding the bare-I join (§4.7) if a
  distinct Z52 representation is ever assigned.

## Appendix. Deliverables in this package

| Path | Contents |
|---|---|
| `SPEC.md` | This document. |
| `tools/normalize.mjs` | Reference normaliser CLI (`--check`, `--explain`). |
| `tools/normalize.test.mjs` | Normaliser tests (lexicon + corpus idempotence, `--check` behaviour, the known non-canonical classes). |
| `tools/engine/` | Vendored reference engine (Dart port): `z52-convert.js`, `z52-tables.js`, `suffix-repair.js`, `convert.js`. |
| `tools/data/` | Vendored facade data for the UTN57 annex: `words.js`, `utn57-table.js`. |
| `conformance/vectors.json` | The conformance vectors (500 lexicon pairs with canonical forms and classes, sentence, suffix-repair cases, sain, UI strings, 500 UTN57 pairs, 2 collisions, 5 divergent words, passthrough set). |
| `conformance/run.mjs` | Conformance runner (2,557 checks against the reference engine). |
| `conformance/README.md` | How another implementation runs the same vectors. |
