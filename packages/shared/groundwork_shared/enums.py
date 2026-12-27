from enum import StrEnum


class ClaimType(StrEnum):
    EMPIRICAL = "empirical"
    NORMATIVE = "normative"
    METHODOLOGICAL = "methodological"
    INTERPRETIVE = "interpretive"


class WarrantType(StrEnum):
    CAUSAL = "causal"
    ANALOGICAL = "analogical"
    AUTHORITATIVE = "authoritative"
    SIGN = "sign"
    STATISTICAL = "statistical"
    DEFINITIONAL = "definitional"


class QualifierStrength(StrEnum):
    STRONG = "strong"
    MODERATE = "moderate"
    WEAK = "weak"
    HEDGED = "hedged"
    NONE = "none"


class GroundsType(StrEnum):
    STATISTICAL = "statistical"
    OBSERVATIONAL = "observational"
    EXPERIMENTAL = "experimental"
    THEORETICAL = "theoretical"
    ANECDOTAL = "anecdotal"
    TABULAR = "tabular"
    FIGURE = "figure"


class BlockKind(StrEnum):
    TITLE = "title"
    SECTION_HEADER = "section_header"
    TEXT = "text"
    LIST_ITEM = "list_item"
    CAPTION = "caption"
    FOOTNOTE = "footnote"
    FORMULA = "formula"
    CODE = "code"
    TABLE = "table"
    PICTURE = "picture"


class PassageKind(StrEnum):
    ARGUMENTATIVE = "argumentative"
    DESCRIPTIVE = "descriptive"
    PROCEDURAL = "procedural"
    BACKGROUND = "background"
    BOILERPLATE = "boilerplate"


class SegmentKind(StrEnum):
    PROSE = "prose"
    TABLE = "table"
    FIGURE = "figure"


class RebuttalType(StrEnum):
    UNDERCUTTING = "undercutting"
    REBUTTING = "rebutting"
    UNDERMINING = "undermining"


class RebuttalAddressed(StrEnum):
    YES = "yes"
    NO = "no"
    PARTIAL = "partial"


class RelationType(StrEnum):
    SUPPORT = "support"
    REPLICATION = "replication"
    ATTACK = "attack"
    REFINEMENT = "refinement"


class ValidationStatus(StrEnum):
    PENDING = "pending"
    CONFIRMED = "confirmed"
    MODIFIED = "modified"
    REJECTED = "rejected"


class ComponentOrigin(StrEnum):
    EXTRACTED = "extracted"
    ANNOTATED = "annotated"


class ExtractionMethod(StrEnum):
    INFERRED = "inferred"
    EXPLICIT = "explicit"


class PipelineStage(StrEnum):
    QUEUED = "queued"
    PARSING = "parsing"
    SEGMENTING = "segmenting"
    EXTRACTING = "extracting"
    VERIFYING = "verifying"
    GROUNDING = "grounding"
    EMBEDDING = "embedding"
    COREFERRING = "coreferring"
    CLUSTERING = "clustering"
    RELATING = "relating"
    RESOLVING_TEMPORAL = "resolving_temporal"
    PROJECTING = "projecting"
    COMPLETED = "completed"
    FAILED = "failed"


class RelationSource(StrEnum):
    SAME_DOC = "same_doc"
    CORPUS = "corpus"
    EXTERNAL = "external"


class UseCase(StrEnum):
    INTELLIGENCE = "intelligence"
    SCIENCE = "science"
    POLICY = "policy"


class OperationType(StrEnum):
    SUMMARIZE = "summarize"
    TRACE = "trace"
    COMPARE = "compare"
    GAP = "gap"
    STABILITY = "stability"
    WEAKNESS = "weakness"
    REBUTTAL = "rebuttal"
    COMPLETE = "complete"
    CLAIM = "claim"
    EVIDENCE = "evidence"
    WEIGH = "weigh"
    IMPACT = "impact"
    INQUIRE = "inquire"


class Stance(StrEnum):
    SUPPORT = "support"
    ATTACK = "attack"
    NEUTRAL = "neutral"


class RetractionStatus(StrEnum):
    ACTIVE = "active"
    RETRACTED = "retracted"
    CORRECTED = "corrected"
    EXPRESSION_OF_CONCERN = "expression_of_concern"


class LlmSlot(StrEnum):
    EXTRACTION = "extraction"
    WORKBENCH = "workbench"


class LlmProvider(StrEnum):
    LOCAL = "local"
    OPENAI = "openai"
    CLAUDE = "claude"


class TaskQueue(StrEnum):
    DEFAULT = "default"
    LLM = "llm"
