const STOPWORDS = new Set([
  "the",
  "and",
  "for",
  "that",
  "this",
  "with",
  "from",
  "are",
  "was",
  "were",
  "has",
  "have",
  "had",
  "not",
  "but",
  "its",
  "his",
  "her",
  "their",
  "our",
  "your",
  "can",
  "will",
  "would",
  "could",
  "should",
  "may",
  "might",
  "must",
  "shall",
  "such",
  "than",
  "then",
  "there",
  "these",
  "those",
  "which",
  "who",
  "whom",
  "what",
  "when",
  "where",
  "why",
  "how",
  "all",
  "any",
  "both",
  "each",
  "few",
  "more",
  "most",
  "other",
  "some",
  "only",
  "own",
  "same",
  "too",
  "very",
  "into",
  "over",
  "under",
  "between",
  "through",
  "during",
  "before",
  "after",
  "above",
  "below",
  "about",
  "against",
  "because",
  "while",
  "also",
  "however",
  "therefore",
  "thus",
  "hence",
  "within",
  "without",
  "upon",
  "per",
  "one",
  "two",
  "three",
  "many",
  "much",
  "often",
  "likely",
  "given",
  "based",
  "using",
  "used",
  "including",
  "e.g",
  "i.e",
  "et",
  "al",
  "does",
  "did",
  "been",
  "being",
  "they",
  "them",
  "it's",
]);

function tokenize(text: string): string[] {
  return (text.toLowerCase().match(/[a-z][a-z-]{2,}/g) ?? []).filter((w) => !STOPWORDS.has(w));
}

function titleCase(word: string): string {
  return word.charAt(0).toUpperCase() + word.slice(1);
}

export function topTermsPerGroup(docs: Map<string, string>, topK = 2): Map<string, string> {
  const groups = [...docs.entries()];
  const total = groups.length;
  const termFreq = new Map<string, Map<string, number>>();
  const docFreq = new Map<string, number>();

  for (const [id, text] of groups) {
    const counts = new Map<string, number>();
    for (const word of tokenize(text)) counts.set(word, (counts.get(word) ?? 0) + 1);
    termFreq.set(id, counts);
    for (const term of counts.keys()) docFreq.set(term, (docFreq.get(term) ?? 0) + 1);
  }

  const labels = new Map<string, string>();
  for (const [id, counts] of termFreq) {
    const sum = [...counts.values()].reduce((a, b) => a + b, 0);
    if (sum === 0) continue;
    const scored = [...counts.entries()]
      .map(([term, count]) => {
        const idf = Math.log((total + 1) / ((docFreq.get(term) ?? 0) + 1)) + 1;
        return { term, score: (count / sum) * idf };
      })
      .sort((a, b) => b.score - a.score || a.term.localeCompare(b.term));
    const top = scored.slice(0, topK).map((s) => titleCase(s.term));
    if (top.length > 0) labels.set(id, top.join(" "));
  }
  return labels;
}
