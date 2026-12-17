System requirements I need to defend:

\begin{itemize}
\item[\textbf{R1}] \textbf{Explore the argument structure of the document corpus}.
The system must help users move from a document collection to an organized view of its argumentative content.
Users must be able to inspect corpus-level patterns, identify recurring claims and evidence, and move from those patterns to local argument structures and source passages without losing context.
This requirement follows from sensemaking and visual analytics work showing that analysis depends on movement between overview, detail, and externalized structure \cite{pirolli2005sensemaking,zhang1994representations,hollan2000distributed}.
It also builds on LLM interfaces that support document synthesis and provenance, but extends the focus from source navigation to argument-structure navigation \cite{martin2026papertrail,suh2023sensecape}.

    \item[\textbf{R2}] \textbf{Curate claims and rebuttals relevant to arguments}.
    The system must support the construction of an argument from extracted, authored, and generated components.
    Users must be able to select relevant claims, evidence, assumptions, qualifiers, and rebuttals while deciding which generated candidates enter the argument state.
    This requirement follows from task practices that ask analysts to generate hypotheses, alternatives, objections, and supporting evidence while preserving control over what is admitted into the analysis \cite{primer2009structured,bardach2023practical}.
    It also follows from mixed-initiative design guidance, where model suggestions should remain inspectable and controllable rather than automatically becoming commitments \cite{horvitz1999mixedinitiative,amershi2019guidelines}.

    \item[\textbf{R3}] \textbf{Compare multiple claims and evidence at once}.
    The system must support side-by-side assessment of competing claims.
    Users must be able to compare the evidence, assumptions, qualifiers, and rebuttals that affect the support for each claim.
    This requirement follows from intelligence and policy methods that emphasize alternatives and tradeoffs, and from medical evidence-to-decision frameworks that separate evidence certainty from other judgment criteria \cite{primer2009structured,heuer1999psychology,bardach2023practical,alonso2016grade}.
    The goal is not only to select a winning claim, but to expose what makes claims differ and which assumptions would change the judgment.

    \item[\textbf{R4}] \textbf{Test argument logic interactively}.
    The system must represent reasoning as an editable structure rather than a transient model response.
    Users must be able to add, remove, merge, split, reconnect, validate, reject, and revise argument components as their understanding changes.
    This requirement follows from work on external representations and epistemic action, where manipulating representations helps people think through a problem rather than merely record a result \cite{kirsh1994epistemic,kirsh2010thinking,zhang1994representations}.
    It also follows from human-AI interaction work showing that users need ways to inspect, correct, and calibrate model outputs rather than passively accept them \cite{amershi2019guidelines,bucinca2021trust,sivaraman2023ignore,cheng2024relic}.
    This means that users must be able to revise stances, mark components as uncertain or incorrect, and observe how these changes affect the current argument state.

    \item[\textbf{R5}] \textbf{Trace evidence back to source documents}.
    The system must link each argument component to its source evidence.
    Users must be able to inspect the source context for claims and evidence, as well as the assumptions and inferential links that connect evidence to claims.
    This requirement follows from provenance work showing that users need to verify how generated claims are grounded in source material \cite{martin2026papertrail}.
    It is also central to structured analytic and evidence-to-decision methods, where the credibility of a conclusion depends on the quality, relevance, and limitations of the evidence supporting it \cite{primer2009structured,alonso2016grade}.

\end{itemize}
