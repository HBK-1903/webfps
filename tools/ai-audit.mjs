// Bot algısını ölçer: hangi zorlukta ne kadar görüyor, hangi durumda ne kadar
// kalıyor, ve tipli hafıza gerçekten çalışıyor mu.
//
//   node tools/ai-audit.mjs            # üç zorluk, özet
//   node tools/ai-audit.mjs --verbose  # duyu yazımlarını da say
import { createGame, getNavGrid } from '../src/core/game.js';
import * as botMod from '../src/core/bot.js';
const { createCoordinator, updateBot } = botMod;
const STIMULUS = botMod.STIMULUS || { sight: {}, damage: {}, sound: {}, call: {} };
import { getMap } from '../src/core/maps/index.js';

const VERBOSE = process.argv.includes('--verbose');
const MAP_ID = process.argv.includes('--map')
  ? process.argv[process.argv.indexOf('--map') + 1]
  : 'facility';

function run(difficulty, seed, seconds) {
  const game = createGame({ difficulty, seed });
  const map = game.map || getMap(MAP_ID);
  const grid = getNavGrid(map);
  const coordinator = createCoordinator();
  const bots = game.match.actors.filter((a) => a.brain);
  if (!bots.length) throw new Error('bu maçta bot yok');

  const states = {};
  const kinds = {};
  let visibleFrames = 0;
  let frames = 0;
  const frames_total = Math.round(seconds * 60);

  for (let i = 0; i < frames_total; i++) {
    game.match.time += 1 / 60;
    for (const bot of bots) {
      updateBot(game.match, bot, 1 / 60, { grid, boxes: map.aabbs, coordinator });
      frames++;
      if (bot.brain.targetVisible) visibleFrames++;
      states[bot.brain.state] = (states[bot.brain.state] || 0) + 1;
      if (VERBOSE) {
        for (const kind of Object.keys(STIMULUS)) {
          const rec = bot.brain.memory[kind];
          if (rec && Math.abs(rec.time - game.match.time) < 1 / 60) {
            kinds[kind] = (kinds[kind] || 0) + 1;
          }
        }
      }
    }
  }
  const pct = (v) => `${((v / frames) * 100).toFixed(1)}%`;
  const sorted = Object.entries(states).sort((a, b) => b[1] - a[1]);
  return {
    seen: visibleFrames / frames,
    states: sorted.map(([k, v]) => `${k} ${pct(v)}`).join(' · '),
    kinds,
  };
}

console.log(`\nBot denetimi — harita ${MAP_ID}, ${30} sn × 3 zorluk × 3 tohum\n`);
for (const difficulty of ['easy', 'normal', 'hard']) {
  const rows = [7, 21, 99].map((seed) => run(difficulty, seed, 30));
  const seenAvg = rows.reduce((s, r) => s + r.seen, 0) / rows.length;
  console.log(`${difficulty.padEnd(7)} görüş ${(seenAvg * 100).toFixed(1)}%`);
  console.log(`        ${rows[0].states}`);
  if (VERBOSE) {
    const totals = {};
    for (const r of rows) for (const [k, v] of Object.entries(r.kinds)) totals[k] = (totals[k] || 0) + v;
    console.log(`        duyu yazımları: ${Object.entries(totals).map(([k, v]) => `${k}=${v}`).join(' ')}`);
  }
}
console.log('');
