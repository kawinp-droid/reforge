/** How long each story line takes to hear, in ms: `meadow[0]` is `voice-story-meadow-1.mp3`. */
export const VOICE_MS: Record<string, number[]> = {
  meadow: [6742, 3854, 3083, 2950, 2825, 3753, 5518, 5525, 3594],
  mine: [2615, 3164, 3052, 3796, 4732, 3658, 2480],
  firecave: [5802, 3312, 4436, 3958, 3098],
  swamp: [3020, 3655, 2909, 2277, 4315],
  ruins: [2300, 5507, 2990, 9742, 2252, 4682],
};

/** Of the line `story.<dungeon>.<n>`; 0 where nobody voiced it. */
export function voiceMs(line: string): number {
  const [, dungeon, n] = line.split('.');
  return VOICE_MS[dungeon]?.[Number(n) - 1] ?? 0;
}
