INTELLIGENCE_TEMPORAL_GUIDANCE = """
TEMPORAL GUIDANCE for intelligence corpora:
Pay special attention to recency. Intelligence assessments often have short validity windows — a warrant based on observed patterns may expire within weeks or months. Mark warrants based on observed behavioural patterns with valid_until equal to the observation end date unless the pattern is described as ongoing. Note explicit temporal anchors such as "over the past 90 days" or "as of last quarter" and capture these in temporal_scope_text. When grounds reference collection windows (e.g., satellite imagery "from the past six months"), set grounds.source_year to the year of collection.
"""

SCIENCE_TEMPORAL_GUIDANCE = """
TEMPORAL GUIDANCE for science corpora:
Track the temporal chain of evidence. Note if grounds cite studies from specific years and record those in grounds.source_year. Warrants based on methodology standards (e.g., "RCTs are the gold standard for X") may expire as field practices evolve; assess whether the warrant remains current. Claims grounded in meta-analyses have validity windows tied to the included studies — a meta-analysis published in 2015 drawing on studies from 2000–2014 has grounds that predate 2015. If a backing references a paper that may have been retracted or superseded, flag this in the temporal_narrative.
"""

POLICY_TEMPORAL_GUIDANCE = """
TEMPORAL GUIDANCE for policy corpora:
Warrants grounded in legislation or regulation are time-bounded by statute. Set warrant.valid_from to the enactment year and warrant.valid_until to the repeal or amendment year if the passage references such events. If the passage references "current regulations", "existing law", or "under Article X", set temporal_scope_text to that phrase. When the passage cites policy evidence from a specific country and period (e.g., "EU member states 2005–2015"), set grounds.source_year to the midpoint or end year of that window. Warrant succession is common: when a regulation is amended, the old warrant expires and a new warrant with a new validity window applies.
"""

INTELLIGENCE_EXAMPLES = """
EXAMPLE A — Interpretive claim with observational grounds and sign warrant (intelligence):

Passage: "Satellite imagery from the past six months shows a 340% increase in construction activity at the Northeastern facility, including the erection of reinforced storage bunkers and high-voltage power infrastructure. These developments suggest the site is transitioning from a conventional manufacturing function to one requiring hardened storage and substantial electrical capacity."

Extraction:
- Claim: The Northeastern facility is transitioning to a function requiring hardened storage and high electrical capacity (interpretive)
- Grounds: Satellite imagery over six months shows 340% construction increase, reinforced bunkers, and high-voltage power infrastructure (observational, source_year: current year)
- Warrant: Hardened storage construction combined with high-voltage infrastructure is a reliable indicator of facility role transition toward high-value or energy-intensive operations (sign, inferred)
- Qualifier: "suggest" (hedged)
- Rebuttal: Construction patterns could reflect civilian industrial expansion or unrelated infrastructure upgrades; single-source imagery limits confidence
- Temporal scope: Assessment is valid only for the period covered by the six-month imagery window; no claim is made about future trajectory. temporal_scope_text: "from the past six months". warrant_valid_until_year: null (sign principle is durable).

---

EXAMPLE B — Empirical claim with statistical grounds and causal warrant (intelligence):

Passage: "Analysis of communication intercepts over a 90-day window reveals that 78% of coordination messages between the identified network nodes occurred within 48 hours of cross-border movement events. This temporal clustering indicates that the network uses movement operations as triggering conditions for communication bursts."

Extraction:
- Claim: The network uses cross-border movement events as triggering conditions for communication activity (empirical)
- Grounds: 78% of coordination messages occurred within 48 hours of cross-border movement events over a 90-day window (statistical, source_year: current year)
- Warrant: When communication frequency clusters tightly around operational events, the operational event is functioning as a coordination trigger rather than coincidence (causal, inferred)
- Qualifier: "indicates" (moderate)
- Rebuttal: Temporal correlation does not establish causation; communications may cluster for unrelated operational reasons
- Temporal scope: The 78% figure reflects the 90-day collection window only; network behaviour may have shifted since. temporal_scope_text: "over a 90-day window".
"""

SCIENCE_EXAMPLES = """
EXAMPLE A — Empirical claim with experimental grounds and causal warrant (systematic review):

Passage: "A meta-analysis of 47 randomised controlled trials (n = 12,840) found that mindfulness-based interventions produced a standardised mean difference of 0.58 (95% CI: 0.43–0.73) in depression symptom reduction compared to active controls, with effects persisting at 6-month follow-up in 31 of the studies."

Extraction:
- Claim: Mindfulness-based interventions reduce depression symptoms relative to active controls with durable effects (empirical)
- Grounds: Meta-analysis of 47 RCTs (n=12,840) found SMD 0.58 (95% CI 0.43–0.73) vs. active controls; effects persisted at 6 months in 31 studies (experimental)
- Warrant: When a pooled effect from diverse RCTs exceeds 0.4 SMD with a narrow confidence interval and durable follow-up effects, the intervention has a generalisable causal impact on the outcome (causal/statistical, inferred)
- Qualifier: "found" with stated CI (strong)
- Rebuttal: Heterogeneity across populations, intervention protocols, and comparators may limit generalisability; publication bias could inflate effect sizes
- Temporal scope: The meta-analytic evidence reflects the literature available at publication; newer RCTs may revise the pooled estimate. warrant_valid_until_year: null (causal principle holds if new evidence replicates). temporal_scope_text: null.

---

EXAMPLE B — Methodological claim with observational grounds and sign warrant (empirical research):

Passage: "In three independent longitudinal cohorts, self-reported dietary intake measured by 24-hour recall showed correlation coefficients of r = 0.31, 0.28, and 0.33 with biomarker-validated nutrient levels. These modest correlations suggest substantial measurement error that would attenuate diet-disease associations toward the null."

Extraction:
- Claim: 24-hour dietary recall introduces substantial measurement error that attenuates diet-disease associations (methodological)
- Grounds: Correlation between self-reported 24h recall and biomarker-validated nutrient levels was r = 0.28–0.33 across three cohorts (observational)
- Warrant: Correlations below r = 0.4 between a self-reported measure and its biomarker criterion indicate non-trivial random measurement error, which produces regression dilution bias in outcome analyses (sign/causal, inferred)
- Qualifier: "suggest" (moderate)
- Rebuttal: Biomarker validation itself is imperfect; the correlation range may still be sufficient for ranking participants in large cohorts
- Temporal scope: Measurement error principle is durable; specific r-values reflect cohort data collected at time of publication. temporal_scope_text: null.
"""

POLICY_EXAMPLES = """
EXAMPLE A — Normative claim with theoretical grounds and authoritative warrant (regulatory policy):

Passage: "The proposed carbon border adjustment mechanism is consistent with WTO obligations because it applies equivalent carbon cost obligations to imported goods as are imposed on domestic producers under the EU Emissions Trading System. Differential treatment of imports that does not exceed domestic regulatory burden is permissible under GATT Article XX(b) as a measure necessary to protect the environment."

Extraction:
- Claim: The proposed carbon border adjustment mechanism is permissible under WTO obligations (normative)
- Grounds: The mechanism imposes equivalent carbon costs on imports as on domestic producers under the EU ETS; GATT Article XX(b) permits measures necessary to protect the environment (theoretical/observational)
- Warrant: Trade measures that do not discriminate between domestic and imported products beyond the regulatory burden they seek to equalise fall within established WTO exceptions for environmental protection (authoritative/definitional, inferred)
- Qualifier: "consistent with" (moderate)
- Rebuttal: WTO panels may interpret "necessary" under Article XX(b) strictly; comparable climate ambition requirements may constitute disguised trade restrictions
- Temporal scope: Warrant validity tied to current WTO treaty text; if Article XX(b) is amended by future WTO rounds, the warrant changes. temporal_scope_text: "under GATT Article XX(b)". warrant_valid_from_year: 1995 (WTO establishment). warrant_valid_until_year: null (treaty still in force).

---

EXAMPLE B — Normative claim with observational grounds and analogical warrant (social policy):

Passage: "Mandatory paid parental leave of at least 12 weeks should be introduced for all employed parents. Evidence from the 11 EU member states that introduced such policies between 2005 and 2015 shows that female labour force participation increased by an average of 6.3 percentage points within five years, without measurable displacement effects on male employment."

Extraction:
- Claim: Mandatory paid parental leave of at least 12 weeks should be introduced for all employed parents (normative)
- Grounds: 11 EU member states introducing mandatory paid parental leave 2005–2015 saw average 6.3pp increase in female labour force participation within five years, without male employment displacement (observational, source_year: 2015)
- Warrant: Policy outcomes observed across comparable economies under similar institutional conditions are predictive of outcomes in analogous contexts, providing sufficient evidence for policy adoption (analogical, inferred)
- Qualifier: "should" (strong normative)
- Rebuttal: Institutional, cultural, and labour market differences between comparator states and the target jurisdiction may limit transferability; confounding factors (concurrent economic conditions) may explain the observed increases
- Temporal scope: Evidence window is 2005–2015; post-2015 labour market shifts (gig economy, COVID) may affect transferability. temporal_scope_text: "between 2005 and 2015". claim_valid_from_year: 2015.
"""

USE_CASE_TEMPORAL_GUIDANCE: dict[str, str] = {
    "intelligence": INTELLIGENCE_TEMPORAL_GUIDANCE,
    "science": SCIENCE_TEMPORAL_GUIDANCE,
    "policy": POLICY_TEMPORAL_GUIDANCE,
}

USE_CASE_EXAMPLES: dict[str, str] = {
    "intelligence": INTELLIGENCE_EXAMPLES,
    "science": SCIENCE_EXAMPLES,
    "policy": POLICY_EXAMPLES,
}
