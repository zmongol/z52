#!/usr/bin/env node
// Z52 converter — command-line entry point.
//
// Converts between the three encodings handled by the reference
// converter:
//   z52    Z52 (one code per letter; see spec/SPEC.md)
//   menk   Traditional Mongolian in Unicode (MenkLetter form)
//   utn57  Traditional Mongolian in Unicode, UTN #57 disciplined form
//
// Usage:
//   node converter/cli.js --from menk --to z52 [input.txt [output.txt]]
//   cat input.txt | node converter/cli.js --from z52 --to menk
//
// Input defaults to stdin and output to stdout. --from defaults to
// "menk" and --to defaults to "z52". Requires Node.js 18+; there are
// no dependencies beyond this package.
"use strict";

const fs = require("node:fs");
const { convertText } = require("./convert.js");

const ENCODINGS = ["z52", "menk", "utn57"];

function usage() {
  process.stderr.write(
    "Usage: node converter/cli.js --from <enc> --to <enc> [input.txt [output.txt]]\n" +
      "Encodings: " + ENCODINGS.join(", ") + "\n" +
      "Defaults: --from menk, --to z52; input stdin, output stdout.\n"
  );
}

function main(argv) {
  let from = "menk";
  let to = "z52";
  const positional = [];
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === "--from") from = argv[++i];
    else if (a === "--to") to = argv[++i];
    else if (a === "-h" || a === "--help") { usage(); return 0; }
    else if (a.startsWith("--from=")) from = a.slice("--from=".length);
    else if (a.startsWith("--to=")) to = a.slice("--to=".length);
    else positional.push(a);
  }
  if (!ENCODINGS.includes(from) || !ENCODINGS.includes(to)) {
    usage();
    return 2;
  }
  const input = positional.length > 0
    ? fs.readFileSync(positional[0], "utf8")
    : fs.readFileSync(0, "utf8");
  const output = convertText(input, from, to);
  if (positional.length > 1) fs.writeFileSync(positional[1], output);
  else process.stdout.write(output);
  return 0;
}

process.exit(main(process.argv.slice(2)));
