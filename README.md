# Z52 — one code per letter for the traditional Mongolian script

Z52 is a text encoding for the traditional Mongolian script built on a
single rule: **one code per letter**. A Z52 code names a letter, not a
positional shape — the same code is used at the start, middle and end
of a word, and the font (through ordinary OpenType substitution)
chooses the initial, medial, final or isolated form. Correctly encoded
Z52 text contains no variation selectors and no shaping controls, so
it behaves like Latin text: plain, searchable, and stable from one
piece of software to the next.

**Why Z52?** Read the open article: [Build on Z52: The Fixed Point of
the Mongolian Script](BUILD-ON-Z52.md) — the case for storing and
training in Z52 and mapping to every other standard at the edge. Also
live at https://zmongol.com/build-on-z52/.
中文版：[建立在 Z52 之上：蒙古文字的定点](BUILD-ON-Z52.zh.md)。

The inventory is 81 codes:

| Class       | Count | Range / codes                          |
|-------------|-------|----------------------------------------|
| Letters     | 52    | U+1865–U+18AA (with gaps)              |
| Punctuation | 21    | U+184F–U+1863                          |
| Marks       | 7     | U+1801–U+1805, U+1808, U+1809          |
| Space       | 1     | U+0020                                 |

The name is the design in one number: **52 = 26 + 26**. Latin has 26
capital and 26 small letters; as long as the Latin script survives,
the idea of a 52-letter inventory survives with it. Z52 deliberately
rides the Latin text ecosystem — its tooling, its habits, its plain-
text discipline — instead of asking every generation of software to
rebuild a bespoke architecture around selector discipline.

Z52 is not a replacement for Unicode Mongolian in interchange. It is
a working inventory in production, published with a complete,
mechanical mapping back to Unicode Mongolian, so nothing written in
Z52 is ever stranded. Convergence is the goal.

By [Chuck Namujila](https://zmongol.com/).

## Read more

- **Why Z52** — the argument, the difficulty budget, and the honest
  limitations: https://zmongol.com/why-z52.html
- **The Mongolian encoding model in production** — the discussion
  document submitted to the Unicode Technical Committee:
  https://zmongol.com/mongolian-encoding-model.html
- **Z52 ↔ Unicode mapping table** — all 81 codes, with the measured
  evidence: https://zmongol.com/z52-mapping.html

## What's in this package

```
spec/SPEC.md            The canonical Z52 specification (v1.0 draft)
converter/              The reference converter (Node.js, no dependencies)
  z52-convert.js          Z52 <-> Unicode Mongolian (MenkLetter) engine
  z52-tables.js           Conversion tables used by the engine
  suffix-repair.js        Detached-suffix repair for Mongolian input
  convert.js              Facade: convertText(text, from, to)
  cli.js                  Command-line entry point
data/                   Lexicon tables used by the converter facade
  words.js                Z52 <-> UTN #57 dictionary (per-token lookup)
  utn57-table.js          Supplemental UTN #57 table entries
mapping/                The Z52 <-> Unicode Mongolian mapping table
  mapping.json            Machine-readable, one record per Z52 code
  mapping.csv             The same table as CSV
fonts/
  z52tsagaantig.ttf     Z52 Tsagaan Tig, a complete Z52 font
  LICENSE-OFL.txt         Its licence (SIL Open Font License 1.1)
LICENSE                 Apache License 2.0 (software)
LICENSE-DOCS            CC BY 4.0 statement (specification & docs)
```

## Running the converter

Requires Node.js 18 or later. There is nothing to install.

Convert a file from Unicode Mongolian (MenkLetter) to Z52:

```sh
node converter/cli.js --from menk --to z52 input.txt output.txt
```

Convert back:

```sh
node converter/cli.js --from z52 --to menk output.txt roundtrip.txt
```

Or pipe through stdin/stdout (`--from` defaults to `menk`, `--to`
defaults to `z52`):

```sh
cat input.txt | node converter/cli.js --from menk --to z52
```

The third encoding, `utn57`, converts through the Z52 hub:

```sh
node converter/cli.js --from z52 --to utn57 z52.txt utn57.txt
node converter/cli.js --from utn57 --to z52 utn57.txt z52.txt
```

As a library:

```js
const { convertText } = require("./converter/convert.js");
const z52  = convertText(menkText, "menk", "z52");
const menk = convertText(z52, "z52", "menk");
```

## The canonical spec

"Z52" names the specification published in this repository
(`spec/SPEC.md`) by Chuck Namujila. Implementations are free — anyone
may implement Z52, in any language, under the licences below — but
the specification is the standard: text is Z52 when it conforms to
the spec published here. If an implementation and the spec disagree,
the spec governs, and the disagreement is a bug worth reporting.

## Contributing

Issues and proposals are welcome. Bug reports against the converter
are most useful with the input text, the output you got, and the
output you expected. Proposals to change the encoding itself — new
codes, changed assignments — are discussed as issues first; the
specification changes only through the maintainer, so that "Z52"
keeps one meaning. Implementations in other languages are encouraged
and need no permission.

## Licensing

| Part                          | Licence                              |
|-------------------------------|--------------------------------------|
| Software (`converter/`, `data/`) | Apache License 2.0 — see `LICENSE` |
| Specification & documentation (`spec/`, `mapping/`, this README) | Creative Commons Attribution 4.0 International (CC BY 4.0) — see `LICENSE-DOCS` |
| Font (`fonts/`)               | SIL Open Font License 1.1 — see `fonts/LICENSE-OFL.txt` |

Copyright (c) 2026 Chuck Namujila.
