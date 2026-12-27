import uuid
from datetime import date

from groundwork_shared.enums import (
    ClaimType,
    ComponentOrigin,
    GroundsType,
    QualifierStrength,
    RebuttalAddressed,
    RebuttalType,
    RelationSource,
    RelationType,
    ValidationStatus,
    WarrantType,
)
from groundwork_shared.grammar import EdgeKind
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from groundwork.domain.entities import (
    TopicCluster,
    ToulminComponentEdge,
    ToulminComponentNode,
    ToulminGraphData,
)
from groundwork.repositories.models import (
    ArgumentModel,
    BackingModel,
    ClaimModel,
    CrossDocRelationModel,
    GroundsModel,
    QualifierModel,
    RebuttalModel,
    TopicClusterModel,
    WarrantModel,
    WarrantSimilarityModel,
)
from groundwork.repositories.views._helpers import _temporal_filter

_RELATION_EDGE: dict[str, EdgeKind] = {
    RelationType.SUPPORT.value: EdgeKind.CORROBORATES,
    RelationType.REPLICATION.value: EdgeKind.REPLICATES,
    RelationType.REFINEMENT.value: EdgeKind.REFINES,
    RelationType.ATTACK.value: EdgeKind.CONTENDS,
}


def _backing_target(
    warrant_id: uuid.UUID | None, own_warrants: list[uuid.UUID]
) -> uuid.UUID | None:
    if warrant_id is not None and warrant_id in own_warrants:
        return warrant_id
    return own_warrants[0] if own_warrants else None


def _rebuttal_edge(
    rebuttal_type: RebuttalType,
    target_warrant_id: uuid.UUID | None,
    own_warrants: list[uuid.UUID],
    own_claim: uuid.UUID | None,
) -> tuple[uuid.UUID, EdgeKind] | None:
    target_warrant = (
        target_warrant_id
        if target_warrant_id is not None and target_warrant_id in own_warrants
        else None
    )
    if target_warrant is None and rebuttal_type == RebuttalType.UNDERCUTTING and own_warrants:
        target_warrant = own_warrants[0]
    if target_warrant is not None:
        return target_warrant, EdgeKind.UNDERMINES
    if own_claim is not None:
        return own_claim, EdgeKind.REBUTS
    return None


class ArgumentGraphRepository:
    def __init__(self, session: AsyncSession) -> None:
        self._session = session

    async def get(self, corpus_id: uuid.UUID, as_of: date | None = None) -> ToulminGraphData:
        args_result = await self._session.execute(
            select(ArgumentModel.id, ArgumentModel.document_id).where(
                ArgumentModel.corpus_id == corpus_id
            )
        )
        arg_rows = args_result.all()
        arg_doc_map: dict[uuid.UUID, uuid.UUID] = {r.id: r.document_id for r in arg_rows}
        arg_ids = list(arg_doc_map.keys())

        nodes: list[ToulminComponentNode] = []
        edges: list[ToulminComponentEdge] = []

        claims_by_arg: dict[uuid.UUID, uuid.UUID] = {}
        claim_stmt = select(ClaimModel).where(ClaimModel.argument_id.in_(arg_ids))
        if as_of is not None:
            claim_stmt = claim_stmt.where(*_temporal_filter(ClaimModel, as_of))
        claim_result = await self._session.execute(claim_stmt)
        for c in claim_result.scalars().all():
            nodes.append(
                ToulminComponentNode(
                    id=c.id,
                    origin=ComponentOrigin(c.origin),
                    component_type="claim",
                    text=c.text,
                    argument_id=c.argument_id,
                    document_id=arg_doc_map[c.argument_id],
                    topic_cluster_id=c.topic_cluster_id,
                    claim_type=ClaimType(c.claim_type) if c.claim_type else None,
                    valid_from=c.valid_from,
                    valid_until=c.valid_until,
                    projection_x=c.projection_x,
                    projection_y=c.projection_y,
                )
            )
            claims_by_arg[c.argument_id] = c.id

        grounds_by_arg: dict[uuid.UUID, list[uuid.UUID]] = {}
        grounds_stmt = select(GroundsModel).where(GroundsModel.argument_id.in_(arg_ids))
        if as_of is not None:
            grounds_stmt = grounds_stmt.where(*_temporal_filter(GroundsModel, as_of))
        grounds_result = await self._session.execute(grounds_stmt)
        for g in grounds_result.scalars().all():
            nodes.append(
                ToulminComponentNode(
                    id=g.id,
                    origin=ComponentOrigin(g.origin),
                    component_type="grounds",
                    text=g.text,
                    argument_id=g.argument_id,
                    document_id=arg_doc_map[g.argument_id],
                    grounds_type=GroundsType(g.grounds_type) if g.grounds_type else None,
                    valid_from=g.valid_from,
                    valid_until=g.valid_until,
                    projection_x=g.projection_x,
                    projection_y=g.projection_y,
                )
            )
            grounds_by_arg.setdefault(g.argument_id, []).append(g.id)
            if g.argument_id in claims_by_arg:
                edges.append(
                    ToulminComponentEdge(
                        source_id=g.id,
                        target_id=claims_by_arg[g.argument_id],
                        edge_type=EdgeKind.GROUNDS_FOR,
                    )
                )

        warrants_by_arg: dict[uuid.UUID, list[uuid.UUID]] = {}
        warrant_stmt = select(WarrantModel).where(WarrantModel.argument_id.in_(arg_ids))
        if as_of is not None:
            warrant_stmt = warrant_stmt.where(*_temporal_filter(WarrantModel, as_of))
        warrant_result = await self._session.execute(warrant_stmt)
        for w in warrant_result.scalars().all():
            nodes.append(
                ToulminComponentNode(
                    id=w.id,
                    origin=ComponentOrigin(w.origin),
                    component_type="warrant",
                    text=w.text,
                    argument_id=w.argument_id,
                    document_id=arg_doc_map[w.argument_id],
                    warrant_type=WarrantType(w.warrant_type) if w.warrant_type else None,
                    validation_status=ValidationStatus(w.validation_status),
                    valid_from=w.valid_from,
                    valid_until=w.valid_until,
                    projection_x=w.projection_x,
                    projection_y=w.projection_y,
                )
            )
            if w.argument_id in claims_by_arg:
                edges.append(
                    ToulminComponentEdge(
                        source_id=w.id,
                        target_id=claims_by_arg[w.argument_id],
                        edge_type=EdgeKind.WARRANTS,
                    )
                )
            warrants_by_arg.setdefault(w.argument_id, []).append(w.id)

        for arg_id, w_ids in warrants_by_arg.items():
            for w_id in w_ids:
                for g_id in grounds_by_arg.get(arg_id, []):
                    edges.append(
                        ToulminComponentEdge(
                            source_id=w_id, target_id=g_id, edge_type=EdgeKind.DRAWS_ON
                        )
                    )

        backing_stmt = select(BackingModel).where(BackingModel.argument_id.in_(arg_ids))
        if as_of is not None:
            backing_stmt = backing_stmt.where(*_temporal_filter(BackingModel, as_of))
        backing_result = await self._session.execute(backing_stmt)
        for b in backing_result.scalars().all():
            nodes.append(
                ToulminComponentNode(
                    id=b.id,
                    origin=ComponentOrigin(b.origin),
                    component_type="backing",
                    text=b.text,
                    argument_id=b.argument_id,
                    document_id=arg_doc_map[b.argument_id],
                    backing_source=RelationSource(b.source) if b.source else None,
                    valid_from=b.valid_from,
                    valid_until=b.valid_until,
                    projection_x=b.projection_x,
                    projection_y=b.projection_y,
                )
            )
            target_warrant = _backing_target(b.warrant_id, warrants_by_arg.get(b.argument_id, []))
            if target_warrant is not None:
                edges.append(
                    ToulminComponentEdge(
                        source_id=b.id,
                        target_id=target_warrant,
                        edge_type=EdgeKind.BACKS,
                    )
                )

        qualifier_result = await self._session.execute(
            select(QualifierModel).where(QualifierModel.argument_id.in_(arg_ids))
        )
        for q in qualifier_result.scalars().all():
            nodes.append(
                ToulminComponentNode(
                    id=q.id,
                    origin=ComponentOrigin(q.origin),
                    component_type="qualifier",
                    text=q.text,
                    argument_id=q.argument_id,
                    document_id=arg_doc_map[q.argument_id],
                    qualifier_strength=QualifierStrength(q.strength) if q.strength else None,
                    projection_x=q.projection_x,
                    projection_y=q.projection_y,
                )
            )
            if q.argument_id in claims_by_arg:
                edges.append(
                    ToulminComponentEdge(
                        source_id=q.id,
                        target_id=claims_by_arg[q.argument_id],
                        edge_type=EdgeKind.QUALIFIES,
                    )
                )

        rebuttal_result = await self._session.execute(
            select(RebuttalModel).where(RebuttalModel.argument_id.in_(arg_ids))
        )
        for r in rebuttal_result.scalars().all():
            nodes.append(
                ToulminComponentNode(
                    id=r.id,
                    origin=ComponentOrigin(r.origin),
                    component_type="rebuttal",
                    text=r.text,
                    argument_id=r.argument_id,
                    document_id=arg_doc_map[r.argument_id],
                    addressed=RebuttalAddressed(r.addressed),
                    projection_x=r.projection_x,
                    projection_y=r.projection_y,
                )
            )
            resolved = _rebuttal_edge(
                RebuttalType(r.rebuttal_type),
                r.target_warrant_id,
                warrants_by_arg.get(r.argument_id, []),
                claims_by_arg.get(r.argument_id),
            )
            if resolved is not None:
                target_id, edge_type = resolved
                edges.append(
                    ToulminComponentEdge(
                        source_id=r.id,
                        target_id=target_id,
                        edge_type=edge_type,
                    )
                )

        relation_result = await self._session.execute(
            select(CrossDocRelationModel).where(
                CrossDocRelationModel.source_argument_id.in_(arg_ids)
            )
        )
        for rel in relation_result.scalars().all():
            src = claims_by_arg.get(rel.source_argument_id)
            tgt = claims_by_arg.get(rel.target_argument_id)
            if src and tgt:
                edges.append(
                    ToulminComponentEdge(
                        source_id=src,
                        target_id=tgt,
                        edge_type=_RELATION_EDGE.get(rel.relation_type, EdgeKind.CORROBORATES),
                    )
                )

        warrant_ids_set = {w_id for w_ids in warrants_by_arg.values() for w_id in w_ids}
        if warrant_ids_set:
            warrant_ids_list = list(warrant_ids_set)
            sim_result = await self._session.execute(
                select(
                    WarrantSimilarityModel.warrant_id_a,
                    WarrantSimilarityModel.warrant_id_b,
                )
                .where(
                    (WarrantSimilarityModel.warrant_id_a.in_(warrant_ids_list))
                    & (WarrantSimilarityModel.warrant_id_b.in_(warrant_ids_list))
                )
                .where(WarrantSimilarityModel.similarity >= 0.85)
            )
            seen_sim: set[frozenset] = set()
            for row in sim_result.all():
                pair: frozenset = frozenset([row.warrant_id_a, row.warrant_id_b])
                if pair not in seen_sim:
                    seen_sim.add(pair)
                    edges.append(
                        ToulminComponentEdge(
                            source_id=row.warrant_id_a,
                            target_id=row.warrant_id_b,
                            edge_type=EdgeKind.SIMILAR,
                        )
                    )

        cluster_result = await self._session.execute(
            select(TopicClusterModel).where(TopicClusterModel.corpus_id == corpus_id)
        )
        topic_clusters = [
            TopicCluster(
                id=tc.id,
                label=tc.label,
                representative_claim=tc.representative_claim,
                argument_count=tc.argument_count,
            )
            for tc in cluster_result.scalars().all()
        ]

        return ToulminGraphData(nodes=nodes, edges=edges, topic_clusters=topic_clusters)
