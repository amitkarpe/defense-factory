// One count and one word, for every screen, log line and proof: "1 patch", "10 patches", "2 servers".
// Only the last word changes. Words that end in s, x, z, ch or sh take "es" (patches, fixes, boxes);
// a consonant and y take "ies" (libraries, vulnerabilities), and "day" stays "days".

/** The plural of one word: "patch" → "patches", "rule fix" → "rule fixes", "server" → "servers". */
export const plurals = (word: string): string =>
  /[^aeiou]y$/i.test(word) ? `${word.slice(0, -1)}ies` : word + (/(s|x|z|ch|sh)$/i.test(word) ? "es" : "s");

/** A count and its word: plural(1, "patch") → "1 patch", plural(10, "patch") → "10 patches". */
export const plural = (n: number, word: string): string => `${n} ${n === 1 ? word : plurals(word)}`;
