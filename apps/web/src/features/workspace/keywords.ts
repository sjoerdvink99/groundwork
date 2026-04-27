const STOPWORDS = new Set([
  "the",
  "a",
  "an",
  "and",
  "or",
  "but",
  "if",
  "then",
  "else",
  "for",
  "of",
  "to",
  "in",
  "on",
  "at",
  "by",
  "with",
  "from",
  "as",
  "is",
  "are",
  "was",
  "were",
  "be",
  "been",
  "being",
  "it",
  "its",
  "this",
  "that",
  "these",
  "those",
  "there",
  "their",
  "them",
  "they",
  "he",
  "she",
  "his",
  "her",
  "we",
  "our",
  "you",
  "your",
  "not",
  "no",
  "can",
  "will",
  "would",
  "should",
  "could",
  "may",
  "might",
  "must",
  "have",
  "has",
  "had",
  "do",
  "does",
  "did",
  "which",
  "who",
  "whom",
  "what",
  "when",
  "where",
  "how",
  "why",
  "than",
  "such",
  "so",
  "more",
  "most",
  "some",
  "any",
  "all",
  "both",
  "each",
  "other",
  "into",
  "over",
  "under",
  "about",
  "also",
  "because",
  "while",
  "between",
  "through",
  "during",
  "against",
  "however",
  "therefore",
  "thus",
]);

export interface KeywordDoc {
  id: string;
  text: string;
}

function tokenize(text: string): string[] {
  return text
    .toLowerCase()
    .split(/[^a-z]+/)
    .filter((t) => t.length >= 3 && !STOPWORDS.has(t));
}

export function keywordsByNode(docs: KeywordDoc[], perNode = 2): Map<string, string[]> {
  const tokensById = new Map<string, string[]>();
  const documentFrequency = new Map<string, number>();

  for (const doc of docs) {
    const tokens = tokenize(doc.text);
    tokensById.set(doc.id, tokens);
    for (const term of new Set(tokens)) {
      documentFrequency.set(term, (documentFrequency.get(term) ?? 0) + 1);
    }
  }

  const total = docs.length;
  const result = new Map<string, string[]>();

  for (const doc of docs) {
    const tokens = tokensById.get(doc.id) ?? [];
    if (tokens.length === 0) {
      result.set(doc.id, []);
      continue;
    }
    const termFrequency = new Map<string, number>();
    for (const term of tokens) {
      termFrequency.set(term, (termFrequency.get(term) ?? 0) + 1);
    }
    const scored = [...termFrequency.entries()].map(([term, tf]) => {
      const df = documentFrequency.get(term) ?? 1;
      const idf = total > 1 ? Math.log(total / df) : 1;
      return { term, score: tf * idf };
    });
    scored.sort((a, b) => b.score - a.score || b.term.length - a.term.length);
    result.set(
      doc.id,
      scored.slice(0, perNode).map((s) => s.term),
    );
  }

  return result;
}
