# Legal use case — claim-first walkthrough

This scenario shows how a lawyer starts with a claim and works backward through the record.
The goal is to show how Groundwork supports one legal theory: the lawyer authors the claim, gathers evidence from the corpus, opens the source passages, and checks rebuttals before deciding whether the chain is strong enough.

## The case, in one paragraph

On 5 November 2017, Devin Kelley shot and killed 26 people at a church in Sutherland Springs, Texas.
He had been court-martialed by the Air Force in 2012 for domestic assault, which should have barred him from buying firearms.
The Air Force never submitted his fingerprints or the final disposition report to the FBI, so the NICS background-check system never flagged him, and he passed every check he took.
The victims' families sued the United States under the Federal Tort Claims Act.
The central legal question is whether the reporting failure is close enough to the shooting to count as its proximate cause.

That is why this corpus works as a claim-first walkthrough.
The parties mostly agree on the facts and dispute the legal inference.
The corpus provides the extracted claims, grounds, warrants, backings, rebuttals, and source quotes.
The proximate-cause claim is not extracted from the corpus; the lawyer authors it first, then asks Groundwork to gather evidence for it.

## The six documents

| #   | Document                                            | What it is                                                                                                                                             | Date             | Whose voice              |
| --- | --------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------ | ---------------- | ------------------------ |
| 1   | `Holcombe-v-United-States-findings-and-conclusions` | District court's findings of fact and conclusions of law after a bench trial (W.D. Tex., No. SA-18-CV-555-XR). Holds the **United States 60% liable**. | 2021             | The trial court          |
| 2   | `2023.01.09-USA-Appellate-Brief…`                   | The government's opening brief on appeal to the **Fifth Circuit** (No. 22-50458), asking that ruling to be overturned.                                 | 9 Jan 2023       | The defendant, appealing |
| 3   | `DODIG-2019-030_REDACTED`                           | DoD Inspector General investigation into why the Air Force failed to report Kelley — and how widespread the failure was.                               | 6 Dec 2018       | Internal investigator    |
| 4   | `550511p`                                           | **DoD Instruction 5505.11**, "Fingerprint Reporting Requirements" — the regulation creating the duty to submit.                                        | eff. 31 Oct 2019 | The rule itself          |
| 5   | `dafi71-101v1`                                      | **Air Force Instruction 71-101 Vol. 1**, Criminal Investigations Program — the matrix splitting responsibility between AFOSI and Security Forces.      | 24 Jan 2025      | The rule itself          |
| 6   | `138-Harv.-L.-Rev.-654`                             | Law review note, "Recovering the Lost Meaning of the FTCA's Discretionary Function Exception" — the doctrine the government relies on for immunity.    | 2025             | Legal scholarship        |

Read as a set: the trial court and the government's brief frame the legal dispute, the inspector general report gives the factual record, the two instructions define the reporting duty, and the law review note supplies the immunity argument.

> **Temporal caveat, and an expert will notice it.** Documents 4 and 5 post-date the shooting.
> They are the current rules, not the versions in force in 2012.
> Say this before you are asked.

## What extraction produced

| Document                        | Segments | Arguments |
| ------------------------------- | -------- | --------- |
| DODIG-2019-030                  | 217      | 136       |
| Holcombe findings & conclusions | 126      | 116       |
| USA appellate brief             | 77       | 80        |
| DAFI 71-101                     | 46       | 11        |
| 138 Harv. L. Rev. 654           | 31       | 39        |
| DoDI 5505.11 (`550511p`)        | 11       | **1**     |

**383 arguments · 2,458 components** — 383 claims, 607 grounds, 383 warrants, 373 backings,
405 qualifiers, 307 rebuttals.

**192 cross-document relations**: 119 `support`, **44 `attack`**, 27 `refinement`, 2 `replication`.
Every one of them crosses a document boundary.

Largest topic clusters: FTCA Immunity (55 claims) · Negligent Undertaking (33) ·
AFOSI Fingerprinting (22) · AFOSI Review Failures (20) · Kelley's Firearms (19) ·
DAF Coordination (14) · AF Behavior Assessment (14) · Foreseeable Threat (12) ·
Data Submission Issues (12) · Texas Negligence (11). 22 clusters in total.

Structural signals worth showing: warrants are **85% inferred** (327 of 383; only 51 explicit) ·
qualifiers are overwhelmingly `hedged` (308 of 405, only 3 `strong`) · **60 undercutting rebuttals
sit unaddressed** · 46 grounds are `tabular`.

## Walkthrough

The lawyer opens the workbench with a single claim:

> The Air Force's failure to submit Kelley's fingerprints was a proximate cause of the Sutherland Springs deaths.

This claim is user-authored, not corpus-extracted.
At first it is just a claim pill in the workspace.
The next click is the evidence action.
Groundwork turns the claim into a policy brief: 1 claim under test, 0 analyst evidence notes, 0 findings, and a contested result of +8 / -1 over 12 corpus arguments.

The support is concrete. The corpus says the Air Force's omission kept NICS from flagging the prohibition, let Kelley buy firearms, increased the risk of harm, repeated across multiple missed chances to submit the record, and persisted even after domestic-violence allegations.
The source material behind the brief is equally clear: five corpus claims and one rebuttal.
The rebuttal is the only live opposing point: Kelley's actions and statements may not have been directly influenced by the USAF's failure to report his fingerprints.

The lawyer opens that rebuttal, reads the source passages behind the supported claims, and checks the reporting duty in DoDI 5505.11 and the AFOSI/Security Forces split in DAFI 71-101.
That is the actual sequence: claim first, evidence second, rebuttal third, source text last.
Weakness and stability then show the practical boundary of the case: the duty is visible, but the real dispute is whether the reporting failure is close enough to the shooting to count as proximate cause.

## Takeaway

This legal scenario stays focused on one authored claim and one corpus-grounded chain.
The concrete impact is that the lawyer leaves with a clear answer to where the case turns: not on whether the reporting duty existed, but on whether the failure to report is legally close enough to the shooting.
The output is a legible causal-and-doctrinal chain: the duty to report, the reporting failure, the background-check failure, and the proximate-cause argument that connects them.
