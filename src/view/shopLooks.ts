/** Each size of the shop, one row each: its room's picture, its name, and the light that lives in it. */
export interface ShopLook {
  room: string;
  /** The key of its name in the words. */
  name: string;
  /** Lamps and fires to waver, on the room's picture (720x1280): where, how wide, what colour. */
  glows: [x: number, y: number, size: number, color: number][];
  /** Specks of light in the air. */
  motes: number;
}

const FIRE = 0xff8a20;
const LAMP = 0xffb040;
const CRYSTAL = 0xffe27a;

export const SHOP_LOOKS: ShopLook[] = [
  { room: 'bg-shop', name: 'shop.size.1', glows: [], motes: 0 },
  { room: 'bg-shop-2', name: 'shop.size.2', glows: [[674, 705, 240, FIRE], [268, 240, 150, LAMP]], motes: 0 },
  { room: 'bg-shop-3', name: 'shop.size.3', glows: [[672, 660, 230, FIRE], [430, 225, 240, LAMP]], motes: 6 },
  { room: 'bg-shop-4', name: 'shop.size.4', glows: [[672, 655, 220, FIRE], [212, 80, 220, LAMP], [402, 255, 170, LAMP]], motes: 14 },
  {
    room: 'bg-shop-5', name: 'shop.size.5', motes: 24,
    glows: [[668, 665, 260, FIRE], [280, 256, 100, CRYSTAL], [332, 318, 100, CRYSTAL], [564, 342, 100, CRYSTAL], [564, 436, 90, CRYSTAL]],
  },
];

export const lookOf = (size: number): ShopLook => SHOP_LOOKS[Math.min(SHOP_LOOKS.length, Math.max(1, size)) - 1]!;
