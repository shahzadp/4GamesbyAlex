// Builds app/src/main/assets/chess-theory.js from the Lichess opening book.
//
// Source: https://github.com/lichess-org/chess-openings (CC0). The five TSV
// files hold eco, name and PGN for every named line. They are fetched rather
// than committed: the generated asset is what the app loads.
//
// Usage: node tools/build-openings-data.js

const fs = require('fs');
const path = require('path');

const LETTERS = ['a', 'b', 'c', 'd', 'e'];
const BASE = 'https://raw.githubusercontent.com/lichess-org/chess-openings/master/';

async function main() {
  const entries = [];
  for (const letter of LETTERS) {
    const response = await fetch(BASE + letter + '.tsv');
    if (!response.ok) throw new Error('HTTP ' + response.status + ' for ' + letter + '.tsv');
    const text = await response.text();
    for (const raw of text.split(/\r?\n/).slice(1)) {
      if (!raw.trim()) continue;
      const [eco, name, pgn] = raw.split('\t');
      if (!eco || !name || !pgn) continue;
      const moves = pgn
        .replace(/\d+\.(\.\.)?/g, ' ')
        .split(/\s+/)
        .filter(token => token && !/^(1-0|0-1|1\/2-1\/2|\*)$/.test(token));
      if (moves.length) entries.push([eco, name, moves]);
    }
  }

  entries.sort((a, b) => a[0].localeCompare(b[0]) || a[1].localeCompare(b[1]));

  const lines = entries.map(([eco, name, moves]) =>
    '  [' + JSON.stringify(eco) + ', ' + JSON.stringify(name) + ', [' +
    moves.map(move => JSON.stringify(move)).join(', ') + ']]');

  const output = '// =======================================================\n' +
    '// OPENING THEORY (generated - do not edit by hand)\n' +
    '// =======================================================\n' +
    '//\n' +
    '// The full Lichess opening book, ' + entries.length + ' named lines, used by the coach to\n' +
    '// name your openings and to run opening practice. The hand-written\n' +
    '// CHESS_OPENINGS in chess-openings.js stays short on purpose: it feeds the\n' +
    '// engine match explorer, where a long line would take the game out of the\n' +
    "// players' hands.\n" +
    '//\n' +
    '// Source: https://github.com/lichess-org/chess-openings (CC0).\n' +
    '// Regenerate with: node tools/build-openings-data.js\n' +
    '\n' +
    'const CHESS_THEORY = [\n' + lines.join(',\n') + '\n' +
    '].map(([eco, name, moves]) => ({ eco, name, moves }));\n';

  const target = path.join(__dirname, '..', 'app', 'src', 'main', 'assets', 'chess-theory.js');
  fs.writeFileSync(target, output);
  console.log('wrote ' + entries.length + ' openings to ' + target);
}

main().catch(error => {
  console.error(error);
  process.exit(1);
});
