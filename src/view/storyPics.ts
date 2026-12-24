// Written by scripts/story-art.mjs: change it there.

/** The people of the stories; `footX` is the middle of the body, `footY` where the picture ends. */
export const PEOPLE = {
  'chief-talk': { key: 'chief-talk', w: 424, h: 802, footX: 213, footY: 802 },
  'chief-ask': { key: 'chief-ask', w: 466, h: 801, footX: 244, footY: 801 },
  'chief-glad': { key: 'chief-glad', w: 380, h: 804, footX: 194, footY: 804 },
  'smith1-back': { key: 'smith1-back', w: 486, h: 680, footX: 254, footY: 680 },
  'smith1-raised': { key: 'smith1-raised', w: 461, h: 840, footX: 209, footY: 840 },
  'smith1-struck': { key: 'smith1-struck', w: 628, h: 662, footX: 193, footY: 662 },
  'smith1-tongs': { key: 'smith1-tongs', w: 594, h: 568, footX: 216, footY: 568 },
  'smith1-give': { key: 'smith1-give', w: 516, h: 581, footX: 251, footY: 581 },
  'smith2-frozen': { key: 'smith2-frozen', w: 526, h: 644, footX: 264, footY: 644 },
  'smith2-cracking': { key: 'smith2-cracking', w: 525, h: 644, footX: 261, footY: 644 },
  'smith2-raised': { key: 'smith2-raised', w: 708, h: 803, footX: 344, footY: 803 },
  'smith2-struck': { key: 'smith2-struck', w: 945, h: 591, footX: 347, footY: 591 },
  'smith2-give': { key: 'smith2-give', w: 686, h: 586, footX: 460, footY: 586 },
  'smith3-arms': { key: 'smith3-arms', w: 693, h: 898, footX: 337, footY: 898 },
  'smith3-raised': { key: 'smith3-raised', w: 697, h: 835, footX: 348, footY: 835 },
  'smith3-struck': { key: 'smith3-struck', w: 723, h: 675, footX: 288, footY: 675 },
  'smith3-breath': { key: 'smith3-breath', w: 688, h: 690, footX: 282, footY: 690 },
  'smith3-give': { key: 'smith3-give', w: 673, h: 697, footX: 430, footY: 697 },
  'smith4-calm': { key: 'smith4-calm', w: 432, h: 657, footX: 179, footY: 657 },
  'smith4-raised': { key: 'smith4-raised', w: 688, h: 851, footX: 451, footY: 851 },
  'smith4-struck': { key: 'smith4-struck', w: 792, h: 629, footX: 336, footY: 629 },
  'smith4-reach': { key: 'smith4-reach', w: 847, h: 757, footX: 342, footY: 757 },
  'smith4-give': { key: 'smith4-give', w: 554, h: 628, footX: 266, footY: 628 },
  'smith5-back': { key: 'smith5-back', w: 779, h: 881, footX: 350, footY: 881 },
  'smith5-raised': { key: 'smith5-raised', w: 723, h: 811, footX: 483, footY: 811 },
  'smith5-struck': { key: 'smith5-struck', w: 803, h: 646, footX: 290, footY: 646 },
  'smith5-quench': { key: 'smith5-quench', w: 707, h: 606, footX: 251, footY: 606 },
  'smith5-give': { key: 'smith5-give', w: 797, h: 622, footX: 320, footY: 622 },
} as const;

/** What the game must know of a set's pictures: `hammer` lies with its head to the left (`head`: where the head ends,
 * `y`: the middle of the handle), `ring.inner` is its inner radius, `gauge.x, y` the corner of its 60x540 hole. */
export interface Kit {
  hammer: { w: number; h: number; head: number; y: number; handle: number };
  ring: { w: number; h: number; inner: number };
  target: { w: number; h: number };
  gauge: { w: number; h: number; x: number; y: number };
  panel: { w: number; h: number };
  button: { w: number; h: number };
}
export const KITS: Record<string, Kit> = {
  'village': { hammer: { w: 440, h: 226, head: 122, y: 114, handle: 43 }, ring: { w: 400, h: 400, inner: 148 }, target: { w: 280, h: 280 }, gauge: { w: 175, h: 789, x: 57, y: 127 }, panel: { w: 260, h: 260 }, button: { w: 339, h: 120 } },
  'ice': { hammer: { w: 440, h: 240, head: 132, y: 121, handle: 59 }, ring: { w: 400, h: 399, inner: 132 }, target: { w: 280, h: 279 }, gauge: { w: 196, h: 811, x: 67, y: 138 }, panel: { w: 260, h: 262 }, button: { w: 333, h: 120 } },
  'dragon': { hammer: { w: 440, h: 224, head: 128, y: 111, handle: 38 }, ring: { w: 400, h: 402, inner: 146 }, target: { w: 280, h: 279 }, gauge: { w: 188, h: 831, x: 64, y: 137 }, panel: { w: 260, h: 260 }, button: { w: 316, h: 120 } },
  'moon': { hammer: { w: 440, h: 240, head: 96, y: 123, handle: 41 }, ring: { w: 400, h: 401, inner: 147 }, target: { w: 280, h: 280 }, gauge: { w: 189, h: 787, x: 64, y: 131 }, panel: { w: 260, h: 265 }, button: { w: 339, h: 120 } },
  'dwarf': { hammer: { w: 440, h: 255, head: 143, y: 127, handle: 46 }, ring: { w: 400, h: 401, inner: 130 }, target: { w: 280, h: 279 }, gauge: { w: 178, h: 843, x: 58, y: 134 }, panel: { w: 260, h: 265 }, button: { w: 325, h: 120 } },
};
