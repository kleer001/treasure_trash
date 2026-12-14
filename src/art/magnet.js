// The magnet is a horseshoe with one red arm, one blue arm and silver tips that carry its letters.
// The light is from the upper left in every facing.
//   Grid: k ink, r body, R body lit, d body shade, m tip, M tip lit, n tip shade.
import { drawingOf, pixelsOf } from './pile.js';

/** Each arm's `[body, lit, shade]`, by pole. */
const ARM = { S: ['#c8453f', '#e77a5f', '#8a2a26'], N: ['#3f6cc4', '#7ea6e8', '#28427f'] };
const INK = '#19152b', TIP = { m: '#9aa2a9', M: '#d6d9dd', n: '#67819e' };
const LETTERS = {
  S: ['.xxx', 'x...', '.xx.', '...x', 'xxx.'],
  N: ['x..x', 'xx.x', 'x.xx', 'x..x', 'x..x'],
};
const VIEWS = {
  u: [
    '.kkkkkk........kkkkkk.',
    'kMMMMMmk......kMMMMMmk',
    'kMmmmmnk......kMmmmmnk',
    'kMmmmmnk......kMmmmmnk',
    'kMmmmmnk......kMmmmmnk',
    'kMmmmmnk......kMmmmmnk',
    'kMmmmmnk......kMmmmmnk',
    'kmnnnnnk......kmnnnnnk',
    'kkkkkkkk......kkkkkkkk',
    'kRrrrrdk......kRrrrrdk',
    'kRrrrrdk......kRrrrrdk',
    'kRrrrrdk......kRrrrrdk',
    'kRrrrrdk......kRrrrrdk',
    'kRrrrrrrk....kRrrrrrdk',
    'krrrrrrrrkkkkRrrrrrrdk',
    '.kRrrrrrrRRRRrrrrrrdk.',
    '.krrrrrrrrrrrrrrrrrdk.',
    '..krrrrrrrrrrrrrrrdk..',
    '...krrrrrrrrrrrrrdk...',
    '....krdrrrrrrrrddk....',
    '.....kkrdddddddkk.....',
    '.......kkkkkkkk.......',
  ],
  d: [
    '.......kkkkkkkk.......',
    '.....kkRRRRRRRrkk.....',
    '....kRRrrrrrrrrRrk....',
    '...kRrrrrrrrrrrrrrk...',
    '..kRrrrrrrrrrrrrrrrk..',
    '.kRrrrrrrrrrrrrrrrrrk.',
    '.kRrrrrrrddddrrrrrrdk.',
    'kRrrrrrrdkkkkrrrrrrrrk',
    'kRrrrrrdk....krrrrrrdk',
    'kRrrrrdk......kRrrrrdk',
    'kRrrrrdk......kRrrrrdk',
    'kRrrrrdk......kRrrrrdk',
    'kRrrrrdk......kRrrrrdk',
    'kkkkkkkk......kkkkkkkk',
    'kMMMMMmk......kMMMMMmk',
    'kMmmmmnk......kMmmmmnk',
    'kMmmmmnk......kMmmmmnk',
    'kMmmmmnk......kMmmmmnk',
    'kMmmmmnk......kMmmmmnk',
    'kMmmmmnk......kMmmmmnk',
    'kmnnnnnk......kmnnnnnk',
    '.kkkkkk........kkkkkk.',
  ],
  l: [
    '.kkkkkkkkkkkkkk.......',
    'kMMMMMmkRRRRRRrkk.....',
    'kMmmmmnkrrrrrrrRrk....',
    'kMmmmmnkrrrrrrrrrrk...',
    'kMmmmmnkrrrrrrrrrrrk..',
    'kMmmmmnkrrrrrrrrrrrrk.',
    'kMmmmmnkrrrrrrrrrrrdk.',
    'kmnnnnnkddddrrrrrrrrrk',
    '.kkkkkkkkkkkrrrrrrrrdk',
    '............krrrrrrrdk',
    '.............kRrrrrrdk',
    '.............kRrrrrrdk',
    '............kRrrrrrrdk',
    '.kkkkkkkkkkkRrrrrrrrdk',
    'kMMMMMmkRRRRrrrrrrrrdk',
    'kMmmmmnkrrrrrrrrrrrdk.',
    'kMmmmmnkrrrrrrrrrrrdk.',
    'kMmmmmnkrrrrrrrrrrdk..',
    'kMmmmmnkrrrrrrrrrdk...',
    'kMmmmmnkrrrrrrrddk....',
    'kmnnnnnkdddddddkk.....',
    '.kkkkkkkkkkkkkk.......',
  ],
  r: [
    '.......kkkkkkkkkkkkkk.',
    '.....kkRRRRRRRkMMMMMmk',
    '....kRRrrrrrrrkMmmmmnk',
    '...kRrrrrrrrrrkMmmmmnk',
    '..kRrrrrrrrrrrkMmmmmnk',
    '.kRrrrrrrrrrrrkMmmmmnk',
    '.kRrrrrrrrrrrrkMmmmmnk',
    'kRrrrrrrrrddddkmnnnnnk',
    'kRrrrrrrrdkkkkkkkkkkk.',
    'kRrrrrrrdk............',
    'kRrrrrrdk.............',
    'kRrrrrrdk.............',
    'kRrrrrrrrk............',
    'kRrrrrrrrrkkkkkkkkkkk.',
    'krrrrrrrrrRRRRkMMMMMmk',
    '.kRrrrrrrrrrrrkMmmmmnk',
    '.krrrrrrrrrrrrkMmmmmnk',
    '..krrrrrrrrrrrkMmmmmnk',
    '...krrrrrrrrrrkMmmmmnk',
    '....krdrrrrrrrkMmmmmnk',
    '.....kkrddddddkmnnnnnk',
    '.......kkkkkkkkkkkkkk.',
  ],
};
/** By facing: where each tip's letter goes, and which pole each arm has on the magnet whose S is on
 *  its left tip when it faces up. The first arm is the left one, or the upper one. */
const ARMS = {
  u: { at: [[2, 2], [16, 2]], poles: ['S', 'N'] },
  d: { at: [[2, 15], [16, 15]], poles: ['N', 'S'] },
  l: { at: [[2, 2], [2, 15]], poles: ['N', 'S'] },
  r: { at: [[16, 2], [16, 15]], poles: ['S', 'N'] },
};
const OTHER = { S: 'N', N: 'S' };

/** A magnet in each facing, `{ w, h, px, tips }`, where `tips` is the middle of each tip by its pole. `left` is the pole of its left tip when it faces up. */
function views(left) {
  return Object.fromEntries(Object.entries(VIEWS).map(([f, rows]) => {
    const w = rows[0].length, h = rows.length, lies = f === 'l' || f === 'r';
    const poles = ARMS[f].poles.map(p => (left === 'S' ? p : OTHER[p]));
    const arms = poles.map(p => { const [r, R, d] = ARM[p]; return drawingOf(rows, { k: INK, ...TIP, r, R, d }).px; });
    const px = arms.flatMap((a, i) => a.filter(([x, y]) => ((lies ? y * 2 >= h : x * 2 >= w) ? 1 : 0) === i));
    const letters = poles.flatMap((p, i) => pixelsOf(LETTERS[p], { x: INK })
      .map(([x, y, c]) => [x + ARMS[f].at[i][0], y + ARMS[f].at[i][1], c]));
    const under = new Set(letters.map(([x, y]) => `${x},${y}`));
    const tips = Object.fromEntries(poles.map((p, i) => [p, [ARMS[f].at[i][0] + 2, ARMS[f].at[i][1] + 2.5]]));
    return [f, { w, h, tips, px: [...px.filter(([x, y]) => !under.has(`${x},${y}`)), ...letters] }];
  }));
}
/** By the pole of its left tip when it faces up, then by facing. */
export const MAGNET = { S: views('S'), N: views('N') };
