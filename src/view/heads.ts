/**
 * Where the head is in each adventurer's portrait, in the picture's own pixels, horns and ears included:
 * its left, top and right, then the chin and the eye line.
 */
export const HEADS: Record<string, readonly [number, number, number, number, number]> = {
  'adv-1-ok': [150, 5, 325, 157, 95],
  'adv-2-ok': [68, 78, 282, 258, 190],
  'adv-3-ok': [178, 2, 362, 175, 95],
  'adv-4-ok': [65, 17, 282, 265, 185],
  'adv-5-ok': [50, 3, 248, 202, 145],
  'adv-6-ok': [115, 30, 368, 303, 238],
  'adv-7-ok': [85, 0, 400, 282, 190],
  'adv-8-ok': [98, 0, 345, 278, 198],
  'adv-1-hurt': [248, 3, 478, 235, 155],
  'adv-2-hurt': [128, 3, 408, 250, 170],
  'adv-3-hurt': [215, 3, 440, 222, 135],
  'adv-4-hurt': [255, 14, 548, 242, 155],
  'adv-5-hurt': [188, 2, 495, 232, 160],
  'adv-6-hurt': [128, 10, 385, 310, 245],
  'adv-7-hurt': [222, 5, 530, 270, 185],
  'adv-8-hurt': [135, 2, 410, 330, 262],
  'adv-9-ok': [76, 1, 254, 198, 125],
  'adv-9-hurt': [220, 5, 466, 222, 149],
  'adv-10-ok': [96, 0, 272, 167, 97],
  'adv-10-hurt': [234, 2, 460, 227, 156],
  'adv-11-ok': [154, 3, 309, 163, 90],
  'adv-11-hurt': [196, 4, 394, 200, 121],
  'adv-12-ok': [31, 0, 318, 201, 132],
  'adv-12-hurt': [140, 0, 468, 239, 177],
};

/**
 * The square of a portrait to show: every face about the same size, the head centred and whole, the eyes
 * on one line where the head allows it, and the shoulders under the chin. May reach outside the picture.
 */
export function headSquare(key: string): { x: number; y: number; side: number } | null {
  const head = HEADS[key];
  if (!head) return null;
  const [left, top, right, chin, eye] = head;
  const side = Math.max((chin - eye) / 0.27, (chin - top) / 0.8, (right - left) * 1.06);
  return { x: (left + right - side) / 2, y: Math.min(top - side * 0.04, eye - side * 0.48), side };
}
