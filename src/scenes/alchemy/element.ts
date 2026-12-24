import { MATERIALS } from '../../core/data';
import type { Element } from '../../core/types';
import { PALETTE, type Palette, paletteOf } from '../../view/fx/palette';

/** The element of the first ingredient that has one; a mix with none burns orange. */
export function paletteFor(ids: string[]): Palette {
  for (const id of ids) {
    const trait = MATERIALS.find(m => m.id === id)?.traits.find(it => it in PALETTE);
    if (trait) return paletteOf(trait as Element);
  }
  return PALETTE.none;
}
