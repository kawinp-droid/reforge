/**
 * Phaser keeps a scene's old data when it is started with none, so what a scene reads is taken out:
 * it counts for that one start only.
 */
export function takeData<T extends object>(data: T): T {
  const taken = { ...data };
  for (const key in data) delete data[key];
  return taken;
}
