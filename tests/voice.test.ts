import { statSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { t } from '../src/i18n';
import { VOICE_MS, voiceMs } from '../src/view/story/voiceMs';

const size = (name: string) => statSync(`public/audio/${name}.mp3`).size;

describe('voices', () => {
  it('has a file for every line, as long as the table says', () => {
    for (const [dungeon, lines] of Object.entries(VOICE_MS)) {
      lines.forEach((ms, i) => {
        const key = `story.${dungeon}.${i + 1}`;
        expect(t(key as never)).not.toBe(key);
        expect(voiceMs(key)).toBe(ms);
        // 64 kbit/s: 8 bytes a millisecond
        expect(Math.abs(size(`voice-story-${dungeon}-${i + 1}`) / 8 - ms)).toBeLessThan(200);
      });
    }
    for (let i = 1; i <= 8; i++) expect(size(`voice-intro-${i}`)).toBeGreaterThan(0);
  });
});
