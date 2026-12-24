/**
 * How long a name looks. Thai marks above and below a letter and the vowels written before it (เ แ โ ใ ไ)
 * do not count, so โรงตีเหล็กพรเทพ is 10.
 */
export function nameLength(name: string): number {
  const visible = name.replace(/[เ-ไ]/g, '');
  const Segmenter = (Intl as { Segmenter?: new () => { segment(s: string): Iterable<unknown> } }).Segmenter;
  return Segmenter ? [...new Segmenter().segment(visible)].length : [...visible.replace(/\p{M}/gu, '')].length;
}

/** The trimmed name, or null when it is empty or longer than `max`. */
export function validName(name: string, max: number): string | null {
  const clean = name.trim();
  const length = nameLength(clean);
  // the second bound stops a single letter carrying a tower of marks
  return clean && length <= max && [...clean].length <= max * 3 ? clean : null;
}
