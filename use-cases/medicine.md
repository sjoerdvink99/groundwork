\subsection{Medicine: Tracing Translational Assumptions}

Translational review often requires researchers to judge whether preclinical findings hold in human patients, examine the assumptions that carry a result across species, and revise claims whose scope proves narrower than stated \cite{van2010can,pound2018possible}.
We demonstrate this with a researcher assessing engineered interleukin-2 (IL-2) cancer therapies, redesigned over the past decade to preserve the cytokine's anti-tumor activity while reducing the toxicity that limits its clinical use.
The researcher asks whether those redesigns improve outcomes in patients rather than in animal models.
The scenario foregrounds \textbf{R1} and \textbf{R5} as the researcher moves from a corpus-level pattern to a single argument, traces evidence to its source passages, and confronts a decisive inferential step that no source states.

\vspace{0.5em}\noindent\textbf{Corpus.}
The researcher uses six papers on engineered IL-2: four preclinical studies in mice, each testing a different redesign and reporting retained anti-tumor activity with reduced toxicity \cite{levin2012superkine,sun2019nextgen,sharma2020bempegaldesleukin,quijanorubio2023split}; the phase III trial of one such redesign, bempegaldesleukin, in advanced melanoma, which did not meet its endpoints \cite{diab2023pivotio001}; and a 2025 review of the field \cite{salazar2025cytokine}.
Together, they place preclinical results and clinical outcomes in the same corpus, where the underlying biology is largely agreed and the inference from model to patient is not.
Extraction yields 194 arguments with 1,280 nodes.

\vspace{0.5em}\noindent\textbf{Analysis.}
The researcher authors the claim that redesigned IL-2 improves patient outcomes when added to an existing immunotherapy.
She asks \toolname to gather relevant evidence, which is placed around the claim and is predominantly supportive, at sixteen supporting pieces against four opposing.
Binding the substrate color channel to the source document reveals what the count alone does not, that twelve of the sixteen supporting pieces come from the four preclinical studies (Figure~\ref{fig:medical-usecase}).
The one trial piece among them states the drug's design rationale rather than an outcome, so the apparent support rests almost entirely on animal evidence.

She expands the argument behind the trial's opposing piece, which places the study's own conclusion on the canvas, that the combination provides no additional clinical benefit over the existing therapy alone.
Its grounds arrive with it and trace to the reported figures: an objective response rate of 27.7\% against 36.0\%, progression-free survival of 4.17 months against 4.99, and grade 3--4 adverse events rising from 11.5\% to 21.7\%.
Read by source rather than by count, the evidence separates into two populations the claim had conflated.

The researcher then scopes the evidence to the claim.
Two opposing pieces describe the toxicity of native high-dose IL-2, which is the problem the redesigns were built to solve rather than evidence about the redesigns themselves, and she sets them aside.
She marks each preclinical result as questioned for applicability rather than removing it, since the finding stands and only its reach is in doubt.
The support count updates immediately from the revised graph state.

The decisive step is the warrant, which holds that therapeutic synergy observed across multiple mouse tumor models is sufficient rationale to take the combination into clinical trials.
No source states this, so there is no passage to inspect, and \toolname marks the warrant as inferred.
The same preclinical paper supplies a rebuttal cautioning that its results may not transfer to human patients because of species differences, which she promotes so that it stands against the claim.

She then authors a narrower claim, that redesigning IL-2 reduces toxicity while preserving anti-tumor activity in mouse models, and gathering evidence for it returns fifteen supporting pieces and none from the trial.
The corpus supports the narrow claim and does not support the broad one, and she qualifies the surviving claim to animal models.

\vspace{0.5em}\noindent\textbf{Takeaway.}
A plain summary of these six papers would report that engineered IL-2 succeeds in mice and that one trial failed.
The argument graph instead shows where those two findings meet, at a single inferential step that no paper states.
That step becomes an object the researcher can select, assess, and set aside, re-counting the claim from the revised graph state.
What she leaves with is not a literature summary but a claim whose scope is marked, together with a record of which evidence ceased to count and why.

\begin{figure*}[t]
\centering
\includegraphics[width=\linewidth]{figs/medical.pdf}
\caption{\textbf{\toolname traces a translational assumption} across a corpus of six engineered {IL-2} studies.
The substrate (center) projects all 194 extracted arguments, colored by source document; the workbench (right) holds the authored claim that redesigned {IL-2} improves patient outcomes, whose evidence tallies sixteen supporting against four opposing, though twelve of the sixteen come from the four mouse studies.
Expanding the trial's argument places its own conclusion and outcome grounds beside the claim, and the reader (left) shows the passage those grounds are anchored to.}
\label{fig:medical-usecase}
\end{figure*}

---

# Figure plan (working notes, not part of the paper)

One figure, `figs/medical.pdf`, a full-interface teaser.

**Step-by-step reproduction: `figs/medicine/REPRODUCE.md`.** Follow that rather than these notes;
it carries the exact button titles, the ordering constraints, and the checkpoints.

**What is in frame, left to right.** Sources with the six papers and the trial selected; the reader
showing the PIVOT IO 001 passage the outcome grounds are anchored to; the four substrate panels
colored by source document with legends; and the workbench holding the C1 claim at **+16 / −4**, the
trial's own claim and its two outcome grounds, and the expanded **Find evidence** card with the
`SUPPORTING 16` ledger.

**Numbers the figure must agree with.** Pool of 23 retrieved (8 grounds, 5 backing, 4 rebuttal,
6 claim) from 17 arguments; **16 supporting / 4 opposing**; twelve of the sixteen supporting pieces
from the four mouse papers, one from the trial (`A15.C`, its design rationale), three from the
review. The narrow claim returns **15 supporting, 4 opposing, no trial pieces**. Measured
9 September 2026 on `llama3.1:8b`. Retrieval is deterministic; stance classification is not, so
capture everything from one run.

**The three traps.** Deleting a pill to tidy the graph re-tallies the claim (`+15 / −4`) and breaks
agreement with the prose. Panning the canvas clears the document selection, so open the reader last.
The result card's evidence ledger only renders at canvas zoom ≥ 0.65.
