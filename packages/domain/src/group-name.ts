/**
 * The name of an identical-part group, true of every member (FR-05, roadmap V1): a cut-list row of
 * six profiles is "LED profile", not "LED profile 1", which names only the leader.
 *
 * The rule, on the members' names (their labels in the model):
 * - **One member**, or every name the same: that name.
 * - **The words they share**: the words of the leader's name that every other name has too, as
 *   whole words, case ignored, kept in the leader's order and spelling. "LED profile 1" to "LED
 *   profile 6" share "LED profile"; "Oak plank 1" and "Plank 2, oak" share "Oak plank". The first
 *   letter is set in capitals when the shared words do not start the leader's name, since a name
 *   starts with one ("Left leg", "Right leg": "Leg").
 * - **No word shared**: the leader's name with a count of the others, "Ring segment 2 and 4 more",
 *   so the name never claims what is not true of all.
 *
 * A word is a run of letters and digits; anything else separates words and is not kept ("Profile,
 * 1 m" is "Profile", "1", "m"). Words made only of digits are kept only when shared, which with
 * numbered names they are not.
 */

/** The words of a name, as they are written: runs of letters and digits. */
const wordsOf = (name: string): string[] => name.match(/[\p{L}\p{N}]+/gu) ?? [];

const capitalised = (text: string): string =>
  text.length === 0 ? text : text.charAt(0).toLocaleUpperCase('en-GB') + text.slice(1);

/** The group's name. `leaderName` first, then the other members' names, in any order. */
export function groupName(leaderName: string, otherNames: readonly string[]): string {
  const others = otherNames.filter((name) => name !== leaderName);
  if (others.length === 0) return leaderName;
  const otherWords = others.map((name) => new Set(wordsOf(name).map((word) => word.toLowerCase())));
  const leaderWords = wordsOf(leaderName);
  const shared = leaderWords.filter((word) => otherWords.every((words) => words.has(word.toLowerCase())));
  if (shared.length === 0) return `${leaderName} and ${otherNames.length} more`;
  const text = shared.join(' ');
  return shared[0] === leaderWords[0] ? text : capitalised(text);
}
