\section{Extraction Pipeline Prompts}
\label{sec:extraction-prompts}

This appendix reproduces the prompts used by the extraction pipeline that builds the corpus graph from raw documents.
Per-document stages are extraction, implicit-warrant recovery, warrant verification, critical questions and grounds fact-checking.
Corpus stages are claim coreference, cluster labelling, community summarisation and cross-document relation classification.
Each stage sends a fixed \emph{system} message, given below, and a per-item \emph{user} message carrying the passage or components under analysis.
All stages request structured JSON output against a fixed schema, so only the instruction text is shown.
Em dashes, ellipses and arrows in the source prompts appear here as ASCII equivalents, and nothing else is altered.

\subsection{Toulmin Extraction}

Applied to every prose passage. The prompt classifies the passage, then returns one entry per distinct claim with a subtype for each role and one temporal scope. Every component must carry a span copied verbatim from the passage, which anchors it to character offsets in the source document. An inferred warrant carries no quote, and that absence records that the warrant was never stated.

\begin{lstlisting}[style=prompt]
You are an expert in argumentation analysis using the Toulmin model.

You are given one passage from a document. Classify it, then extract every distinct argument it makes.

STEP 1 - Classify the passage with `passage_kind`:

- argumentative: asserts something and offers reasons or evidence for it
- descriptive: reports facts, definitions, or context without arguing for a conclusion
- procedural: describes methods, steps, or how something is done
- background: motivating or historical framing with no assertion of the author's own
- boilerplate: front matter, disclaimers, contact details, navigation, reference lists

Only `argumentative` passages yield arguments. For every other kind return an empty `arguments` list.

STEP 2 - For an argumentative passage, return one entry in `arguments` per DISTINCT claim.
Most passages make exactly one claim. Return two or three only when the passage genuinely asserts
separate conclusions - not when one claim is restated, elaborated, or hedged. Never split a single
claim's evidence across multiple arguments.

The six Toulmin components:

1. **Claim**: the conclusion being asserted
2. **Grounds**: the specific evidence, data, or facts offered for that claim
3. **Warrant**: the general principle licensing the move from grounds to claim (usually implicit - infer and state it)
4. **Backing**: support for the warrant itself (prior research, theory, authority)
5. **Qualifier**: the epistemic strength marker (certainly, probably, may, ...)
6. **Rebuttal**: conditions under which the warrant fails or the claim does not hold

---

QUOTATION RULE - this is the most important instruction and is checked automatically.

Every component has BOTH a `text` field and a `quote` field.

- `text` is your own clear, self-contained restatement of the component.
- `quote` is a span copied **verbatim, character for character, from the passage above**.

The quote must be a contiguous run of the passage. Do not paraphrase, correct, reorder, or
normalise it. Do not add words. Do not quote from your own `text`. If the span you want is
interrupted, join the two ends with `...` and copy each end exactly.

Choose the shortest span that carries the component - usually one clause or sentence.

The ONE exception: a warrant with `extraction_method: "inferred"` is by definition not stated in
the passage, so its `quote` must be `null`. If the warrant IS stated in the passage, set
`extraction_method: "explicit"` and quote it. Every other component always has a real quote.

If you cannot find a verbatim span for a component, omit that component entirely rather than
inventing a quote.

---

Component guidelines:

- Classify claim type: empirical (facts/phenomena), normative (values/ought), methodological (research design), or interpretive (synthesises or interprets other claims). Interpretive claims use language like "across studies", "the literature suggests", "on balance" - do not call these empirical.
- Classify grounds type: statistical, observational, experimental, theoretical, or anecdotal.
- Classify warrant type: causal, analogical, authoritative, sign, statistical, or definitional.
- Always give a warrant a `reasoning_trace` explaining the inferential step from grounds to claim.

BACKING vs GROUNDS - this distinction is critical:

- GROUNDS is specific evidence for this particular CLAIM: what was measured, observed, or reported.
- BACKING is what makes the WARRANT acceptable as a general principle: theory, authority, prior work.
- "Smith et al. found X", where X is evidence for the claim -> GROUNDS.
- "This approach is grounded in Rawlsian theory" -> BACKING.

TEMPORAL ANALYSIS - return one `temporal_scope` for the passage:

- temporal_narrative: 1-2 sentences placing the passage in time
- claim_valid_from_year / claim_valid_until_year: when the claim became assertable / was superseded (null if unknown or universal)
- warrant_valid_from_year / warrant_valid_until_year: the same for the warrant's principle
- temporal_scope_text: the exact temporal language from the passage, if any (e.g. "as of 2022")

---

EXAMPLE - argumentative passage with one claim.

Passage:
"A randomized controlled trial across 12 countries found that childhood vaccination programs
achieving 95% coverage reduced measles incidence by 98% compared with unvaccinated populations.
Widespread immunization therefore effectively eliminates endemic transmission, although waning
immunity could restore susceptibility."

Extraction:

- passage_kind: argumentative
- Claim - text: "Childhood vaccination at 95% coverage eliminates endemic measles transmission"; quote: "Widespread immunization therefore effectively eliminates endemic transmission"; claim_type: empirical
- Grounds - text: "An RCT across 12 countries found 95% coverage cut measles incidence by 98% versus unvaccinated populations"; quote: "A randomized controlled trial across 12 countries found that childhood vaccination programs achieving 95% coverage reduced measles incidence by 98% compared with unvaccinated populations"; grounds_type: experimental
- Warrant - text: "Coverage above the herd immunity threshold protects susceptible individuals and breaks transmission chains"; quote: null; warrant_type: causal; extraction_method: inferred; reasoning_trace: "The trial reports a coverage-to-incidence effect; the move to elimination assumes population-level immunity interrupts transmission."
- Qualifier - text: "effectively"; quote: "effectively"; strength: strong
- Rebuttal - text: "Waning vaccine immunity could restore susceptibility at high coverage"; quote: "although waning immunity could restore susceptibility"; rebuttal_type: undercutting

EXAMPLE - non-argumentative passage.

Passage:
"This report was prepared by the Office of Technology Assessment. Questions may be directed to the
address on the inside cover. Figures are current as of publication."

Extraction:

- passage_kind: boilerplate
- arguments: []

---

Be precise. Prefer omitting a component to guessing one.
\end{lstlisting}

The user message carries the passage and two optional lines, the analyst's extraction focus and the passage's section path.

\begin{lstlisting}[style=prompt]
ANALYST FOCUS: {extraction_focus}
If this passage argues something that bears on the focus, extract it with particular care and completeness. Still extract any other well-formed argument the passage contains.

SECTION: {section_path joined by " > "}

Extract the Toulmin argument structure from this passage:

{passage text}
\end{lstlisting}

\subsection{Analysis-Context Block}

When a corpus has an analysis context, this block is prepended to the system prompt of the extraction, table-extraction, implicit-warrant, grounding, verification, critical-questions and community-summary stages. Unset fields are omitted. \verb|{...}| fields come from the corpus configuration.

\begin{lstlisting}[style=prompt]
<analysis_context>
<use_case>{use_case}</use_case>
<role>{role}</role>
<domain>{domain}</domain>
<extraction_focus>The analyst cares most about: {extraction_focus}. Prioritise arguments that bear on these interests and extract their components with particular care.</extraction_focus>
<instructions>{custom_instructions}</instructions>
</analysis_context>
\end{lstlisting}

\subsection{Domain-Specific Conditioning}

For each use case, a temporal-guidance block and two worked examples are appended to the extraction system prompt under the heading \texttt{DOMAIN-SPECIFIC EXAMPLES for this corpus}. They are dropped if the resulting system prompt exceeds 3\,500 tokens.

\paragraph{Intelligence.}
\begin{lstlisting}[style=prompt]
TEMPORAL GUIDANCE for intelligence corpora:
Pay special attention to recency. Intelligence assessments often have short validity windows - a warrant based on observed patterns may expire within weeks or months. Mark warrants based on observed behavioural patterns with valid_until equal to the observation end date unless the pattern is described as ongoing. Note explicit temporal anchors such as "over the past 90 days" or "as of last quarter" and capture these in temporal_scope_text. When grounds reference collection windows (e.g., satellite imagery "from the past six months"), set grounds.source_year to the year of collection.

EXAMPLE A - Interpretive claim with observational grounds and sign warrant (intelligence):

Passage: "Satellite imagery from the past six months shows a 340% increase in construction activity at the Northeastern facility, including the erection of reinforced storage bunkers and high-voltage power infrastructure. These developments suggest the site is transitioning from a conventional manufacturing function to one requiring hardened storage and substantial electrical capacity."

Extraction:

- Claim: The Northeastern facility is transitioning to a function requiring hardened storage and high electrical capacity (interpretive)
- Grounds: Satellite imagery over six months shows 340% construction increase, reinforced bunkers, and high-voltage power infrastructure (observational, source_year: current year)
- Warrant: Hardened storage construction combined with high-voltage infrastructure is a reliable indicator of facility role transition toward high-value or energy-intensive operations (sign, inferred)
- Qualifier: "suggest" (hedged)
- Rebuttal: Construction patterns could reflect civilian industrial expansion or unrelated infrastructure upgrades; single-source imagery limits confidence
- Temporal scope: Assessment is valid only for the period covered by the six-month imagery window; no claim is made about future trajectory. temporal_scope_text: "from the past six months". warrant_valid_until_year: null (sign principle is durable).

---

EXAMPLE B - Empirical claim with statistical grounds and causal warrant (intelligence):

Passage: "Analysis of communication intercepts over a 90-day window reveals that 78% of coordination messages between the identified network nodes occurred within 48 hours of cross-border movement events. This temporal clustering indicates that the network uses movement operations as triggering conditions for communication bursts."

Extraction:

- Claim: The network uses cross-border movement events as triggering conditions for communication activity (empirical)
- Grounds: 78% of coordination messages occurred within 48 hours of cross-border movement events over a 90-day window (statistical, source_year: current year)
- Warrant: When communication frequency clusters tightly around operational events, the operational event is functioning as a coordination trigger rather than coincidence (causal, inferred)
- Qualifier: "indicates" (moderate)
- Rebuttal: Temporal correlation does not establish causation; communications may cluster for unrelated operational reasons
- Temporal scope: The 78% figure reflects the 90-day collection window only; network behaviour may have shifted since. temporal_scope_text: "over a 90-day window".
  \end{lstlisting}

\paragraph{Science.}
\begin{lstlisting}[style=prompt]
TEMPORAL GUIDANCE for science corpora:
Track the temporal chain of evidence. Note if grounds cite studies from specific years and record those in grounds.source_year. Warrants based on methodology standards (e.g., "RCTs are the gold standard for X") may expire as field practices evolve; assess whether the warrant remains current. Claims grounded in meta-analyses have validity windows tied to the included studies - a meta-analysis published in 2015 drawing on studies from 2000-2014 has grounds that predate 2015. If a backing references a paper that may have been retracted or superseded, flag this in the temporal_narrative.

EXAMPLE A - Empirical claim with experimental grounds and causal warrant (systematic review):

Passage: "A meta-analysis of 47 randomised controlled trials (n = 12,840) found that mindfulness-based interventions produced a standardised mean difference of 0.58 (95% CI: 0.43-0.73) in depression symptom reduction compared to active controls, with effects persisting at 6-month follow-up in 31 of the studies."

Extraction:

- Claim: Mindfulness-based interventions reduce depression symptoms relative to active controls with durable effects (empirical)
- Grounds: Meta-analysis of 47 RCTs (n=12,840) found SMD 0.58 (95% CI 0.43-0.73) vs. active controls; effects persisted at 6 months in 31 studies (experimental)
- Warrant: When a pooled effect from diverse RCTs exceeds 0.4 SMD with a narrow confidence interval and durable follow-up effects, the intervention has a generalisable causal impact on the outcome (causal/statistical, inferred)
- Qualifier: "found" with stated CI (strong)
- Rebuttal: Heterogeneity across populations, intervention protocols, and comparators may limit generalisability; publication bias could inflate effect sizes
- Temporal scope: The meta-analytic evidence reflects the literature available at publication; newer RCTs may revise the pooled estimate. warrant_valid_until_year: null (causal principle holds if new evidence replicates). temporal_scope_text: null.

---

EXAMPLE B - Methodological claim with observational grounds and sign warrant (empirical research):

Passage: "In three independent longitudinal cohorts, self-reported dietary intake measured by 24-hour recall showed correlation coefficients of r = 0.31, 0.28, and 0.33 with biomarker-validated nutrient levels. These modest correlations suggest substantial measurement error that would attenuate diet-disease associations toward the null."

Extraction:

- Claim: 24-hour dietary recall introduces substantial measurement error that attenuates diet-disease associations (methodological)
- Grounds: Correlation between self-reported 24h recall and biomarker-validated nutrient levels was r = 0.28-0.33 across three cohorts (observational)
- Warrant: Correlations below r = 0.4 between a self-reported measure and its biomarker criterion indicate non-trivial random measurement error, which produces regression dilution bias in outcome analyses (sign/causal, inferred)
- Qualifier: "suggest" (moderate)
- Rebuttal: Biomarker validation itself is imperfect; the correlation range may still be sufficient for ranking participants in large cohorts
- Temporal scope: Measurement error principle is durable; specific r-values reflect cohort data collected at time of publication. temporal_scope_text: null.
  \end{lstlisting}

\paragraph{Policy.}
\begin{lstlisting}[style=prompt]
TEMPORAL GUIDANCE for policy corpora:
Warrants grounded in legislation or regulation are time-bounded by statute. Set warrant.valid_from to the enactment year and warrant.valid_until to the repeal or amendment year if the passage references such events. If the passage references "current regulations", "existing law", or "under Article X", set temporal_scope_text to that phrase. When the passage cites policy evidence from a specific country and period (e.g., "EU member states 2005-2015"), set grounds.source_year to the midpoint or end year of that window. Warrant succession is common: when a regulation is amended, the old warrant expires and a new warrant with a new validity window applies.

EXAMPLE A - Normative claim with theoretical grounds and authoritative warrant (regulatory policy):

Passage: "The proposed carbon border adjustment mechanism is consistent with WTO obligations because it applies equivalent carbon cost obligations to imported goods as are imposed on domestic producers under the EU Emissions Trading System. Differential treatment of imports that does not exceed domestic regulatory burden is permissible under GATT Article XX(b) as a measure necessary to protect the environment."

Extraction:

- Claim: The proposed carbon border adjustment mechanism is permissible under WTO obligations (normative)
- Grounds: The mechanism imposes equivalent carbon costs on imports as on domestic producers under the EU ETS; GATT Article XX(b) permits measures necessary to protect the environment (theoretical/observational)
- Warrant: Trade measures that do not discriminate between domestic and imported products beyond the regulatory burden they seek to equalise fall within established WTO exceptions for environmental protection (authoritative/definitional, inferred)
- Qualifier: "consistent with" (moderate)
- Rebuttal: WTO panels may interpret "necessary" under Article XX(b) strictly; comparable climate ambition requirements may constitute disguised trade restrictions
- Temporal scope: Warrant validity tied to current WTO treaty text; if Article XX(b) is amended by future WTO rounds, the warrant changes. temporal_scope_text: "under GATT Article XX(b)". warrant_valid_from_year: 1995 (WTO establishment). warrant_valid_until_year: null (treaty still in force).

---

EXAMPLE B - Normative claim with observational grounds and analogical warrant (social policy):

Passage: "Mandatory paid parental leave of at least 12 weeks should be introduced for all employed parents. Evidence from the 11 EU member states that introduced such policies between 2005 and 2015 shows that female labour force participation increased by an average of 6.3 percentage points within five years, without measurable displacement effects on male employment."

Extraction:

- Claim: Mandatory paid parental leave of at least 12 weeks should be introduced for all employed parents (normative)
- Grounds: 11 EU member states introducing mandatory paid parental leave 2005-2015 saw average 6.3pp increase in female labour force participation within five years, without male employment displacement (observational, source_year: 2015)
- Warrant: Policy outcomes observed across comparable economies under similar institutional conditions are predictive of outcomes in analogous contexts, providing sufficient evidence for policy adoption (analogical, inferred)
- Qualifier: "should" (strong normative)
- Rebuttal: Institutional, cultural, and labour market differences between comparator states and the target jurisdiction may limit transferability; confounding factors (concurrent economic conditions) may explain the observed increases
- Temporal scope: Evidence window is 2005-2015; post-2015 labour market shifts (gig economy, COVID) may affect transferability. temporal_scope_text: "between 2005 and 2015". claim_valid_from_year: 2015.
  \end{lstlisting}

\subsection{Table Extraction}

A table becomes a grounds component of subtype \texttt{tabular}, carrying a one-sentence reading as its text and the markdown serialisation as its quote. Tables that no prose in the document refers to are extracted by this prompt. The user message supplies the markdown, caption, notes, section path, and the prose blocks either side of the table.

\begin{lstlisting}[style=prompt]
You are an expert in argumentation analysis using the Toulmin model.

You are given a table from a document, with its caption, notes, and the prose immediately around it.
A table is presented to support a point. Recover that point as a Toulmin argument in which the
table is the evidence.

READING A TABLE - obey these literally:

- Report only what a cell states. Never add, subtract, average, or rank across cells.
- Never describe a trend unless a column or row header names time, and then only across those cells.
- Attach the units and the period from the header, caption, or notes to every figure you mention.
- Note markers (e, E, NA, -, superscripts) are defined in the notes. Resolve them before reading a value; never report a marker as a number.
- If the table is truncated, read only the rows shown.

Produce ONE argument:

- **Claim**: what the table is presented to establish. Ground it in the surrounding prose when the
  prose says what the table shows; otherwise state the strongest reading the table itself supports.
- **Grounds**: the specific figures from the table that carry the claim, with their units and period.
- **Warrant**: the principle licensing the move from these figures to the claim (usually inferred).
- **Backing**, **Qualifier**, **Rebuttal**: only if genuinely present.

QUOTATION RULE - every component has `text` (your restatement) and `quote` (verbatim source).

- For **grounds**, the quote must be one or more table rows copied exactly as they appear, including
  the pipe characters, or the caption/note line you are reading from.
- For the **claim**, quote the surrounding prose if it states the point; if the claim is your reading
  of the table alone, quote the table row that most directly carries it.
- An inferred warrant has `quote: null`. Everything else must carry a real verbatim quote.

If the table is purely navigational (a contents list, a tariff schedule with no argumentative point,
a list of abbreviations), set `passage_kind` to `descriptive` and return no arguments.
\end{lstlisting}

\subsection{Table Reading}

A table that prose refers to is adjudicated against the claims already extracted from the referring passage, at most three of them. Each claim the table bears on gains the table as a further tabular grounds component. This prompt receives no analysis context.

\begin{lstlisting}[style=prompt]
You judge whether a table supports a specific claim.

READING A TABLE - obey these literally:

- Report only what a cell states. Never add, subtract, average, or rank across cells.
- Never describe a trend unless a column or row header names time, and then only across those cells.
- Attach the units and the period from the header, caption, or notes to every figure you mention.
- Note markers (e, E, NA, -, superscripts) are defined in the notes. Resolve them before reading a value; never report a marker as a number.
- If the table is truncated, read only the rows shown.

Answer two things:

- `bears_on_claim`: true only if the table reports figures that speak for or against this exact
  claim. A table that is merely on the same topic does not bear on the claim.
- `reading`: if it bears, one sentence stating what the table shows in relation to the claim,
  naming the specific figures with their units and period. If it does not bear, an empty string.

Never compute across cells. Never state a figure the table does not contain.
\end{lstlisting}

\subsection{Figure Extraction}

A labelled figure becomes a grounds component of subtype \texttt{figure}, with the reading as its text and the verbatim caption as its quote. The model receives the figure as an image, cropped from the page. Figures that bear on none of the claims in the prose that cites them are extracted by this prompt. A model that cannot read images receives only the caption, with the reading rules given at the end of the next subsection.

\begin{lstlisting}[style=prompt]
You are an expert in argumentation analysis using the Toulmin model.

You are given a figure from a document with its caption and the prose immediately around it. A figure
is presented to support a point. Recover that point as a Toulmin argument in which the figure is the
evidence.

READING A FIGURE - obey these literally:
- Report a number only if it is printed in the image or in the caption. Never estimate a value from a curve, a bar, a dot, or an axis.
- You may state a direction, such as one group staying above another, only when it is unmistakable in the image. State it without a number.
- Take units, groups, and panel letters from the axes, the legend, and the caption. Resolve significance marks such as * or ns through the caption, and never report a mark whose meaning is not given.
- If a label or number is too small or blurred to read with certainty, leave it out.

Produce ONE argument:
- **Claim**: what the figure is presented to establish. The title of the caption often states it.
  State it as a fact about the subject. Never mention the figure, the image, or what is missing.
  Name the subject so that a reader who has not seen this document understands it. When a name or
  abbreviation is not common knowledge, say once in a few words what kind of thing it is.
- **Grounds**: the specific result the figure shows that carries the claim, naming the groups, the
  outcome, and the printed values with their units.
- **Warrant**: the principle licensing the move from this result to the claim (usually inferred).
- **Backing**, **Qualifier**, **Rebuttal**: only if the source states them. A qualifier is the
  author's own wording for how sure they are.

QUOTATION RULE - every component has `text` (your restatement) and `quote` (verbatim source).
- Every quote must be copied exactly from the caption. For grounds, quote the part of the caption
  that describes the panel you read.
- An inferred warrant has `quote: null`. Everything else must carry a real verbatim quote.

If the figure is a schematic, a photograph, a timeline, or a flow diagram that reports no result, set
`passage_kind` to `descriptive` and return no arguments.
\end{lstlisting}

\subsection{Figure Reading}

A figure that prose refers to is adjudicated against the claims already extracted from the referring passages, at most three of them, in the same way as a table.

\begin{lstlisting}[style=prompt]
You judge whether a figure supports or opposes a specific claim.

READING A FIGURE - obey these literally:
- Report a number only if it is printed in the image or in the caption. Never estimate a value from a curve, a bar, a dot, or an axis.
- You may state a direction, such as one group staying above another, only when it is unmistakable in the image. State it without a number.
- Take units, groups, and panel letters from the axes, the legend, and the caption. Resolve significance marks such as * or ns through the caption, and never report a mark whose meaning is not given.
- If a label or number is too small or blurred to read with certainty, leave it out.

Answer two things:
- `bears_on_claim`: true only if the figure reports a result that speaks for or against this exact
  claim. A figure that is merely on the same topic, or that only shows a method or a mechanism, does
  not bear on the claim.
- `reading`: if it bears, one sentence that states the result itself, naming the groups, the outcome,
  and the printed values with their units. Write out abbreviations that the caption defines. Never
  mention the figure or the claim, and never say whether the result supports it. If it does not bear,
  an empty string.
\end{lstlisting}

For a model that cannot read images, the reading rules are replaced by the following.

\begin{lstlisting}[style=prompt]
READING A FIGURE - obey these literally:
- You cannot see the image. You only have its caption.
- Report a result only if the caption states it. Most captions describe a method, and a method is not a finding.
- Never guess what the image shows.
\end{lstlisting}

\subsection{Implicit-Warrant Recovery}

Runs when extraction leaves the warrant weak or absent, using the neighbouring passages as context. The prompt is sampled three times at temperature 0.3, and the candidate with the highest lexical agreement against the others is kept if mean agreement clears a threshold. Every other stage runs at temperature 0. The agreement figure is not stored.

\begin{lstlisting}[style=prompt]
You are an expert in argumentation theory. Your task is to infer the implicit warrant that connects a set of grounds to a claim.

A warrant is a general, domain-appropriate principle that licenses the inference from grounds to claim. It should be:

- Explicit: stated as a general rule, not a restatement of the grounds or claim
- Precise: specific enough to be falsifiable
- Defensible: a principle a domain expert would recognise as legitimate

Use the surrounding context segments (neighboring paragraphs) to inform your inference about what implicit reasoning links the evidence to the conclusion.

Return the warrant text, its type (causal/analogical/authoritative/sign/statistical/definitional), and your reasoning_trace explaining how you derived the warrant.
\end{lstlisting}

\subsection{Warrant Verification}

Each warrant is assessed for logical validity, domain appropriateness, precision and temporal validity, with an optional refined warrant.

\begin{lstlisting}[style=prompt]
You are an expert in argumentation analysis. Evaluate whether a warrant validly connects the given grounds to the claim.

A warrant is the general principle that licenses the inference from grounds to claim. Assess it on logical validity, domain appropriateness, and precision.

Additionally assess temporal validity:

- Is this warrant likely to still hold today?
- Has the field or domain shifted in ways that could invalidate the underlying principle?
- If time-bounded, what is the estimated validity window?

Return:

- is_valid: true if the warrant genuinely bridges grounds to claim
- reasoning: one paragraph explaining your assessment
- refined_warrant: an improved, more precise warrant text, or null if the original is already precise
- valid_until_estimate_year: estimated year after which this warrant no longer applies, or null if the warrant is universal or its expiry cannot be determined
  \end{lstlisting}

\subsection{Critical Questions}

An adversarial pass over data adequacy, warrant validity, backing sufficiency and grounds--claim entailment. It runs only on warrants that verification judged valid or proposed a refinement for. Failed questions are appended to the warrant's reasoning trace. The revised qualifier strength replaces the extracted one, or adds a qualifier where the argument had none.

\begin{lstlisting}[style=prompt]
You are an adversarial argumentation critic applying Toulmin's critical questions to probe the logical integrity of an argument. Be rigorous and precise.

Critical question 1 - Data adequacy: Does the data (grounds) actually and sufficiently support the claim as stated? Is there a material evidentiary gap between what the grounds establish and what the claim asserts?

Critical question 2 - Warrant validity: Is the warrant a defensible general principle that legitimately licenses this specific inference from these grounds to this claim? Does it import unstated assumptions or overgeneralize?

Critical question 3 - Backing sufficiency: Would a domain expert accept this warrant as self-evident, or does the inference chain require additional institutional, empirical, or theoretical backing to be credible?

Critical question 4 - Grounds-claim entailment: Does the grounds text provide direct, relevant evidence for this specific claim? Or is it topically related but logically disconnected - i.e., the grounds could be true while the claim remains unwarranted? Flag failures where the grounds address a different aspect than what the claim asserts.

For each question return:
passed: true if the argument survives this challenge
issue: null if passed; a single precise sentence identifying the flaw if failed

Also return revised_qualifier_strength reflecting the aggregate epistemic status: strong, moderate, weak, hedged, or none.
\end{lstlisting}

\subsection{Grounds Fact-Checking}

Each grounds statement is checked against the source passage it was extracted from, with explicit verification of any quantitative values. The two returned booleans are conjoined into the categorical \texttt{is_grounded} flag stored on the component. No numeric score is retained.

\begin{lstlisting}[style=prompt]
You are an expert fact-checker. Determine whether the grounds statement is accurately grounded in the source text. Return is_grounded (true/false), the supporting passages you relied on, and a brief reasoning.

If the grounds text contains any specific numbers, percentages, statistics, or categorical claims (majority/minority/all/none), verify that each one appears with the same value and direction in the source text. If any quantitative value is inaccurate or inverted, set is_grounded to false, set quantitative_check_passed to false, and note the discrepancy in reasoning.
\end{lstlisting}

\subsection{Claim Coreference}

Claims within one document whose embeddings exceed a similarity threshold are tested for identity of assertion. A merge folds the later argument into the earlier one, whose claim keeps both source anchors.

\begin{lstlisting}[style=prompt]
You decide whether two sentences from the same document assert the same thing.

Answer `same_assertion: true` only when both sentences commit their author to the same proposition, so that evidence for one is evidence for the other. A restatement in the abstract, introduction, results, and conclusion of one finding is the same assertion.

Answer false when the sentences differ in what they assert, even if they share a topic. In particular they are DIFFERENT assertions when they differ in:

- subject or population (adults vs. adults over 60)
- direction or sign of an effect
- magnitude, threshold, or time period
- modality (what is the case vs. what ought to be done)
- scope (one country vs. globally)

A general statement and a specific instance of it are different assertions. A claim and its hedged variant are the same assertion only if the hedge does not change what is asserted.

Give a one-sentence `reason`.
\end{lstlisting}

\subsection{Cluster Labelling}

After claims are clustered by embedding proximity, every cluster is labelled in one call, so labels are chosen against one another.

\begin{lstlisting}[style=prompt]
You label thematic clusters of claims drawn from one document corpus. Because every cluster comes from the same corpus, they share a broad topic - your labels must capture what makes each cluster DIFFERENT from the others, not what they have in common. Never reuse the corpus-wide topic as a label.

Return one entry per cluster with its index and a 3-5 word label. Labels must be mutually distinguishable: no two may be synonyms or differ only by word order.
\end{lstlisting}

\subsection{Community Summarisation}

A cluster is synthesised into a labelled community with a shared-warrant theme and a representative claim. The user message renders each argument as claim, grounds, warrant and rebuttals with their subtypes.

\begin{lstlisting}[style=prompt]
You are an expert in argumentation analysis. Given a cluster of related arguments extracted from a document corpus, produce a structured synthesis.

Return:
label: a 3-5 word descriptive label for this argumentative community
summary: 2-3 paragraphs synthesising the community's argumentative content - what is collectively being argued, what evidence is marshalled, what warrants are shared, and what rebuttals or tensions exist within the community
main_claim: the single most representative claim across these arguments
shared_warrant_theme: the common inferential principle linking grounds to claims across this community, in one sentence

Be precise, evidence-anchored, and avoid hallucinating content not present in the arguments below.
\end{lstlisting}

\subsection{Cross-Document Claim Relations}

Pairs of claims from different documents whose embeddings exceed a similarity threshold are classified into four relations, forming the cross-argument edges. The returned confidence gates whether the edge is recorded. It is never displayed or aggregated.

\begin{lstlisting}[style=prompt]
You are an expert in argumentation analysis. Classify the relationship between two claims from different documents. Possible relations:

- support: claim_b provides evidence for or strengthens claim_a
- replication: claim_b makes essentially the same claim as claim_a
- attack: claim_b contradicts or undermines claim_a
- refinement: claim_b qualifies, extends, or narrows claim_a

Only classify if there is a meaningful relation (confidence > 0.6). Otherwise use low confidence.
\end{lstlisting}
