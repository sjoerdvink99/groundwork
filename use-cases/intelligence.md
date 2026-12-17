\subsection{Intelligence: Comparing Competing Judgments}

Strategic intelligence assessments often require analysts to compare competing judgments, examine assumptions, and assess evidence against alternatives \cite{primer2009structured,heuer1999psychology}.
We demonstrate this with an analyst assessing whether the United States can close the rare-earth permanent-magnet supply gap within five years and which assumptions support that judgment.
The scenario foregrounds \textbf{R3} by comparing two opposed judgments against the same body of evidence.

\vspace{0.5em}\noindent\textbf{Corpus.}
The analyst uses five public assessments of the rare-earth permanent-magnet supply chain: the USGS Mineral Commodity Summaries \cite{usgs2025rareearths}, two GAO reports \cite{gao2024criticalmaterials,gao2016rareearths}, a RAND study \cite{willis2023criticalmaterials}, and a Department of Energy report on the NdFeB magnet supply chain \cite{smith2022rareearthmagnets}.
These documents broadly agree that the supply chain is vulnerable due to supply concentration, defense demand, limited substitution, and processing bottlenecks, but provide less consistent evidence about whether the gap can be closed within five years.

\vspace{0.5em}\noindent\textbf{Analysis.}
The analyst authors two competing five-year judgments in the workbench.
\begin{itemize}
\item[\textbf{C1}] The United States \textbf{cannot} close the rare-earth permanent-magnet supply gap within five years.
\item[\textbf{C2}] The United States \textbf{can} close the rare-earth permanent-magnet supply gap within five years.
\end{itemize}

The analyst then evaluates both judgments against the corpus.
\toolname retrieves evidence relevant to either claim, assigns each piece a stance toward both judgments, and presents the results as a matrix with one row per piece (Figure~\ref{fig:intelligence-usecase}).
Neither judgment is well supported, and the more useful finding is that the evidence does not separate them.
Much of the evidence instead describes conditions shared by both sides, including limited domestic magnet production, reliance on China, constrained separation and refining capacity, and opportunities in refining, alloying, and magnet manufacturing.
Because these conditions underlie both judgments, apparent support for one side often reflects the shared problem rather than evidence that distinguishes the two outcomes.

The analyst treats this lack of separation as the main finding.
Evidence of current vulnerability does not establish whether the gap will close within five years, while identified mitigation opportunities do not show that new capacity can be built, qualified, and scaled within that period.
Reading the matrix alongside the underlying sources reveals that the judgment ultimately depends on whether domestic or allied processing and magnet manufacturing can scale fast enough to reduce dependence on China.
The analyst records these milestones as indicators to watch and adds a qualifier that treats stockpiling as a short-term measure rather than a solution.

\vspace{0.5em}\noindent\textbf{Takeaway.}
A conventional summary would report that the corpus contains both vulnerability findings and mitigation options.
The comparison shows why that is not enough to support a five-year judgment.
The corpus supports a general assessment of exposure and does not support a stable conclusion about closing the gap in time.
What the analyst receives is a structure that can be monitored, holding the two judgments, the evidence that establishes exposure, the options that partly address it, and the milestones that would change the answer.

\begin{figure*}[t]
\centering
\includegraphics[width=\linewidth]{figs/intelligence.pdf}
\caption{\textbf{\toolname compares two competing claims} about whether the United States can close the rare-earth permanent-magnet supply gap within five years.
The workbench shows source-linked argument components connected to each claim, while the comparison window lists the retrieved evidence and its stance toward each judgment.}
\label{fig:intelligence-usecase}
\end{figure*}
