// Makes the table in docs/performance.md from the numbers that tools/measure.js saved, so nobody copies them by hand.
//   node tools/compare.js docs/measurements 1.3.2 2.0.0
// All rounds of a version count together, and no number is left out.
import fs from 'node:fs';
import path from 'node:path';

const [, , folder, ...versions] = process.argv;
const rounds = versions.map((version) => fs.readdirSync(folder).filter((name) => name.startsWith(`${version}-`)).sort().map((name) => JSON.parse(fs.readFileSync(path.join(folder, name), 'utf8')).results));
// A change that never showed up is saved as null. It has no time, so it is counted apart and never hidden.
const all = (version, name) => rounds[version].flatMap(({ [name]: row }) => row?.every || []);
const every = (version, name) => all(version, name).filter((one) => one !== null).sort((a, b) => a - b);
const show = (value) => `${value.toFixed(value < 30 ? 1 : 0)} ms`;
const spread = (list) => [list[Math.floor(list.length * 0.5)], list[Math.min(list.length - 1, Math.floor(list.length * 0.9))], list.at(-1)].map(show).join(' / ');

console.log(`| # | What | Times, each | ${versions.map((version) => `${version}: middle / slow / worst`).join(' | ')} | Middle |\n|---|---|---|${versions.map(() => '---|').join('')}---|`);
for (const name of Object.keys(rounds[0][0]).filter((one) => rounds[0][0][one].every).sort()) {
  const lists = versions.map((_, version) => every(version, name));
  const [before, after] = lists.map((list) => list[Math.floor(list.length * 0.5)]);
  const counts = [...new Set(lists.map((list, i) => { const tried = all(i, name).length; return tried === list.length ? `${tried}` : `${list.length} of ${tried}`; }))].join(' and ');
  console.log(`| ${name.replace(' ', ' | ')} | ${counts} | ${lists.map(spread).join(' | ')} | ${after < before ? `${(before / after).toFixed(1)} times faster` : 'not faster'} |`);
}
console.log('\n| # | What | Version | Each round |\n|---|---|---|---|');
for (const name of Object.keys(rounds[0][0]).filter((one) => /^[12] /.test(one)).sort()) {
  versions.forEach((version, i) => console.log(`| ${name.replace(' ', ' | ')} | ${version} | ${rounds[i].map(({ [name]: row }) => row.result).join('; ')} |`));
}
