type SearchablePlace = {
  title: string;
  subtitle: string;
  description: string;
  locality: string;
  city: string;
  state: string;
  postalCode: string;
};

function tokens(text: string): string[] {
  // Indic vowel signs, viramas and Assamese letters must remain part of the name.
  return text.normalize("NFC").toLowerCase().match(/[\p{L}\p{M}\p{N}]+/gu) ?? [];
}

function editDistance(left: string, right: string, cap: number): number {
  const a = Array.from(left);
  const b = Array.from(right);
  if (Math.abs(a.length - b.length) > cap) return cap + 1;

  // Optimal string alignment: an adjacent transposition is a single typo.
  let prior = Array.from({ length: b.length + 1 }, (_, j) => j);
  let older = prior;
  for (let i = 1; i <= a.length; i++) {
    const row = [i];
    for (let j = 1; j <= b.length; j++) {
      row[j] = Math.min(prior[j] + 1, row[j - 1] + 1, prior[j - 1] + Number(a[i - 1] !== b[j - 1]));
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) {
        row[j] = Math.min(row[j], older[j - 2] + 1);
      }
    }
    older = prior;
    prior = row;
  }
  return prior[b.length];
}

function wordScore(query: string, word: string, allowPrefix: boolean): number {
  if (query === word) return 0;
  // House numbers and PIN codes should never be treated as typos.
  if (/\p{N}/u.test(query) || /\p{N}/u.test(word)) return Infinity;
  if (allowPrefix && word.startsWith(query)) return 1;
  const length = Array.from(query).length;
  if (length < 4) return Infinity;
  const limit = length >= 8 ? 2 : 1;
  const edits = editDistance(query, word, limit);
  return edits <= limit ? edits + 1 : Infinity;
}

function matchScore(query: string[], place: SearchablePlace): [number, number] {
  const title = tokens(place.title);
  if (title.join(" ") === query.join(" ")) return [0, 0];
  if (query.every((part, i) => title[i] !== undefined && wordScore(part, title[i], i === query.length - 1) <= 1)) return [1, 0];
  const parts = [...new Set(tokens([
    place.title, place.subtitle, place.description, place.locality, place.city, place.state, place.postalCode,
  ].join(" ")))];
  const scores = query.map((part, i) => parts.reduce(
    (best, word) => Math.min(best, wordScore(part, word, i === query.length - 1)), Infinity,
  ));
  if (scores.some(score => !Number.isFinite(score))) return [5, 0];
  const typos = scores.filter(score => score > 1).length;
  // Require the context too: "Paltan Bazzar Silchar" must not get a local fuzzy boost
  // for a Paltan Bazaar match that does not match the Silchar query token.
  if (!typos) return [2, scores.reduce((sum, score) => sum + score, 0)];
  if (typos > 1) return [5, 0];
  const titleMatch = query.every((part, i) => title[i] !== undefined && Number.isFinite(wordScore(part, title[i], i === query.length - 1)));
  const editCost = scores.reduce((sum, score) => sum + score, 0);
  // Prefer a similarly spelled place name over a mention in the address subtitle.
  return [titleMatch ? 3 : 4, editCost * 10 + (titleMatch ? Math.min(9, title.length - query.length) : 0)];
}

/** Re-rank only the provider's real candidates; keep provider order for ties/weak matches. */
export function rankPlaceSuggestions<T extends SearchablePlace>(query: string, places: T[]): T[] {
  const words = tokens(query);
  if (!words.length || words.length > 12) return places;
  return places.map((place, index) => ({ place, index, score: matchScore(words, place) }))
    .sort((a, b) => a.score[0] - b.score[0] || a.score[1] - b.score[1] || a.index - b.index)
    .map(({ place }) => place);
}

// Recovery vocabulary only, not a gazetteer. Coordinates always come from the configured provider.
// Do not rewrite arbitrary addresses, partial words, a matching place, or words outside this scope.
const ASSAM_SEARCH_WORDS = [
  "assam", "bongaigaon", "dhemaji", "dhubri", "dibrugarh", "digboi", "dispur", "golaghat",
  "guwahati", "hailakandi", "hojai", "jorhat", "karimganj", "kaziranga", "kokrajhar", "lumding",
  "majuli", "morigaon", "nagaon", "nalbari", "rangia", "sibsagar", "sivasagar", "silchar",
  "sribhumi", "tezpur", "tinsukia", "udalguri",
];

export function correctedAssamPlaceQuery(query: string): string | null {
  // Preserve regional scripts and mixed-script addresses byte for byte.
  if (!/^[a-zA-Z0-9 ,.'-]+$/.test(query)) return null;
  const words = [...query.matchAll(/[a-zA-Z]+/g)];
  const corrections: { original: string; index: number; replacement: string }[] = [];
  for (const match of words) {
    const word = match[0].toLowerCase();
    if (word.length < 6 || ASSAM_SEARCH_WORDS.some(name => name.startsWith(word))) continue;
    const close = ASSAM_SEARCH_WORDS.filter(name => editDistance(word, name, 1) === 1);
    if (close.length > 1) return null;
    if (close.length === 1) corrections.push({ original: match[0], index: match.index ?? 0, replacement: close[0] });
  }
  if (corrections.length !== 1) return null;
  const { original, index, replacement } = corrections[0];
  return query.slice(0, index) + replacement + query.slice(index + original.length);
}

/** Only use a corrected-query response if it still matches the requested words and address numbers. */
export function matchesCorrectedPlaceQuery(query: string, place: SearchablePlace): boolean {
  const [tier] = matchScore(tokens(query), place);
  return tier <= 2;
}
