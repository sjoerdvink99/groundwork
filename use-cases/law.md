\subsection{Law: Testing a Causal Argument}

Legal analysis often requires practitioners to connect facts to governing rules, test competing interpretations, and construct defensible conclusions \cite{neumann2005legal,walton2005argumentation}.
We demonstrate this with a fictive Air Force lawyer defending against claims arising from the Sutherland Springs shooting \footnote{\emph{Holcombe v. United States}, 516 F. Supp. 3d 660 (W.D. Tex. 2021).}.
The lawyer asks whether the Air Force's failure to report Devin Kelley's criminal record to the FBI is sufficiently connected to the later shooting to establish causation.
The scenario foregrounds \textbf{R2} and \textbf{R4} as the lawyer curates the retrieved argument, adds missing components, and tests the claim by revising its structure.

\vspace{0.5em}\noindent\textbf{Corpus.}
The lawyer uses six public documents on the reporting failure: the trial court's findings \cite{holcombe2021findings}, the government's appeal brief \cite{usa2023holcombebrief}, an inspector general investigation \cite{dodig2018kelley}, two reporting rules \cite{dodi5505.11,dafi71-101v1}, and a law review note on government liability \cite{note2024discretionary}.
Together, they place findings of fact, party arguments, reporting duties, and legal conclusions in the same corpus.
Extraction yields 383 arguments with 2,458 nodes.

\vspace{0.5em}\noindent\textbf{Analysis.}
The lawyer begins with the families' claim that the Air Force's failure to report Kelley's fingerprints caused the deaths.
She asks \toolname to gather relevant evidence, which is placed around the claim and is predominantly supportive.
The resulting structure captures the expected causal chain: the record was not filed, the background-check system therefore contained no disqualifying record, and Kelley was able to purchase firearms.
This chain is assembled across the trial court's findings, the government's brief, and the inspector general report.

Two supporting pieces are redundant, so the lawyer sets one aside.
Only two pieces oppose the claim, both attributing responsibility to Kelley rather than the reporting failure.
She marks grounds she verified in the record as confirmed and an unverified inference as questioned.
The support count updates immediately from the revised graph state, while the existing summary is marked out of date.

The lawyer then adds two missing components herself.
First, she adds that Kelley passed a federal background check and purchased his rifle because the conviction was absent from the FBI database.
\toolname identifies this fact as strengthening eight existing pieces and weakening none, including evidence that the sale proceeded because the background check returned clean.
She then adds the defense's rebuttal that Kelley planned and carried out the shooting himself, five years after his discharge and six hundred miles from the original investigation.
This joins the two objections already retrieved from the corpus.

Finally, she sets aside evidence from the inspector general report to test how the argument changes without relying on that source.
Half of the supporting evidence disappears, leaving support primarily from the trial court's findings and the government's brief.
The resulting structure shows which parts of the causal argument depend on the inspector general report and which remain supported without it.

\vspace{0.5em}\noindent\textbf{Takeaway.}
A plain summary of these six documents could report the reporting failure, the trial court's finding, and the government's answer.
The argument graph instead shows how that material bears on one claim the lawyer keeps editing.
She builds the case against her client, keeps the objections the corpus already held, writes in the fact she cannot avoid and the answer to it, and keeps only what survives her own reading.
What she leaves with is not a case summary but a readable chain, from the duty to report, to the failure to report, to the missing background check, and to the causal step that ties them together.
