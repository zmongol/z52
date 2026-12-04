#!/usr/bin/env node
// Z52 dictionary round-trip test.
//
// Usage: node conformance/roundtrip-test.js <wordlist.txt> [more.txt ...]
// Each wordlist is one Z52 word per line. For every word the test runs
// Z52 -> UTN57 -> Z52 and Z52 -> Menk -> Z52 and classifies the result:
//   exact       back-conversion is byte-identical to the original
//   space-only  identical except a leading space (the U+202F prefix that
//               UTN57/Menk place before certain initial forms comes back
//               as a plain space)
//   letter-diff at least one letter changed or was lost
"use strict";
const fs = require("node:fs");
const { convertText } = require("../converter/convert.js");

for (const file of process.argv.slice(2)) {
  const words = fs.readFileSync(file, "utf8").split("\n").filter(w => w.length > 0);
  for (const via of ["utn57", "menk"]) {
    let exact = 0, spaceOnly = 0; const diffs = [];
    for (const w of words) {
      const back = convertText(convertText(w, "z52", via), via, "z52");
      if (back === w) exact++;
      else if (back.replace(/^\s+/, "") === w) spaceOnly++;
      else diffs.push([w, convertText(w, "z52", via), back]);
    }
    const total = words.length;
    console.log(`\n== ${file} via ${via} ==`);
    console.log(`total=${total} exact=${exact} (${(100*exact/total).toFixed(2)}%) space-only=${spaceOnly} letter-diff=${diffs.length} (${(100*diffs.length/total).toFixed(2)}%)`);
    for (const [w, m, b] of diffs) console.log(`  DIFF orig=${w} | ${via}=${m} | back=${b}`);
  }
}
