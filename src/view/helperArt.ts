/** The helpers' pictures: loaded only by the screens that show them (`lazyArt`). */
import type { HelperId } from '../core/types';

export const HELPER_ART: Record<HelperId, string[]> = {
  cat: ['cat-idle', 'cat-sell', 'cat-happy', 'cat-doze'],
  dwarf: ['dwarf-idle', 'dwarf-up', 'dwarf-down', 'dwarf-happy'],
  rabbit: ['rabbit-idle', 'rabbit-run', 'rabbit-back', 'rabbit-give'],
};

export const HELPER_COLOR: Record<HelperId, number> = { cat: 0xff8fb0, dwarf: 0xff9a3c, rabbit: 0x8fe07a };
