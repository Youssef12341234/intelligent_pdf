from __future__ import annotations

import os
import re
import sqlite3
from collections import defaultdict
from pathlib import Path

import numpy as np
from fastembed import TextEmbedding

MAX_CHUNK_CHARS = 400
CHUNK_OVERLAP_CHARS = 60
MAX_SEARCH_RESULTS = 5
EMBEDDING_MODEL_NAME = "sentence-transformers/paraphrase-multilingual-MiniLM-L12-v2"
EMBEDDING_INDEX_ID = EMBEDDING_MODEL_NAME + "|chunks-400-v2"
_RRF_K = 60
_EMBEDDING_MODEL: TextEmbedding | None = None

_STOP_WORDS = {
    "a", "au", "aux", "avec", "ce", "ces", "dans", "de", "des", "du", "elle",
    "en", "et", "eux", "il", "ils", "je", "la", "le", "les", "leur", "lui",
    "ma", "mais", "me", "mes", "moi", "mon", "ne", "nos", "notre", "nous",
    "on", "ou", "par", "pas", "pour", "qu", "que", "qui", "sa", "se", "ses",
    "son", "sur", "ta", "te", "tes", "toi", "ton", "tu", "un", "une", "vos",
    "votre", "vous", "y", "the", "and", "for", "from", "how", "is", "of",
    "or", "that", "to", "what", "when", "where", "which", "who",
}


def _embedding_model() -> TextEmbedding:
    global _EMBEDDING_MODEL
    if _EMBEDDING_MODEL is None:
        storage_dir = Path(
            os.getenv("PDF_ASSISTANT_STORAGE", Path(__file__).resolve().parent.parent / "storage")
        ).resolve()
        cache_dir = storage_dir / "embedding_models"
        cache_dir.mkdir(parents=True, exist_ok=True)
        _EMBEDDING_MODEL = TextEmbedding(
            model_name=EMBEDDING_MODEL_NAME,
            cache_dir=str(cache_dir),
        )
    return _EMBEDDING_MODEL


def question_answer_similarity(question: str, answer: str) -> float:
    """Return an indicative local cosine similarity percentage for a Q/A pair."""
    vectors = list(_embedding_model().embed([question.strip(), answer.strip()]))
    question_vector, answer_vector = (
        np.asarray(vector, dtype=np.float32) for vector in vectors
    )
    denominator = float(np.linalg.norm(question_vector) * np.linalg.norm(answer_vector))
    cosine = float(question_vector @ answer_vector) / max(denominator, 1e-12)
    return round(max(0.0, min(1.0, cosine)) * 100, 1)


def evaluate_answer_quality(answer: str, sources: list[dict]) -> dict:
    """Compute local citation and abstention indicators; these are review aids, not truth scores."""
    source_by_id = {source["id"]: source for source in sources}
    cited_ids = re.findall(r"\bS\d+\b", answer)
    valid_ids = [source_id for source_id in cited_ids if source_id in source_by_id]
    citation_validity = (
        round(100 * len(valid_ids) / len(cited_ids), 1) if cited_ids else None
    )

    segments = [
        re.sub(r"^\s*(?:[-*+]\s+|\d+[.)]\s+|#{1,3}\s+)", "", part).strip()
        for part in re.split(r"\r?\n+|(?<=[.!?])\s+", answer)
    ]
    segments = [segment for segment in segments if len(segment) >= 8]
    cited_segments = [
        segment for segment in segments
        if any(source_id in source_by_id for source_id in re.findall(r"\bS\d+\b", segment))
    ]
    citation_coverage = (
        round(100 * len(cited_segments) / len(segments), 1) if segments else 0.0
    )

    relevance_values: list[float] = []
    if cited_segments:
        pairs: list[tuple[str, str]] = []
        for segment in cited_segments:
            for source_id in re.findall(r"\bS\d+\b", segment):
                source = source_by_id.get(source_id)
                if source and source.get("excerpt"):
                    pairs.append((segment, source["excerpt"]))
        if pairs:
            vectors = list(
                _embedding_model().embed([text for pair in pairs for text in pair])
            )
            for index in range(0, len(vectors), 2):
                left = np.asarray(vectors[index], dtype=np.float32)
                right = np.asarray(vectors[index + 1], dtype=np.float32)
                denominator = float(np.linalg.norm(left) * np.linalg.norm(right))
                cosine = float(left @ right) / max(denominator, 1e-12)
                relevance_values.append(max(0.0, min(1.0, cosine)) * 100)
    citation_relevance = (
        round(sum(relevance_values) / len(relevance_values), 1)
        if relevance_values
        else None
    )

    abstains = bool(
        re.search(
            r"\b(?:je ne trouve pas|je n['’]ai pas trouvé|je ne peux pas répondre|"
            r"les documents ne (?:précisent|mentionnent|permettent)|"
            r"aucune? (?:information|réponse|passage) (?:ne )?(?:figure|n['’]est|"
            r"n['’]a été)|information absente)\b",
            answer.casefold(),
        )
    )
    safe_abstention = bool(not sources and abstains)

    return {
        "citation_validity_pct": citation_validity,
        "citation_coverage_pct": citation_coverage,
        "citation_relevance_pct": citation_relevance,
        "abstained": abstains,
        "safe_abstention": safe_abstention,
        "needs_review": bool(
            (sources and (abstains or citation_validity is None or citation_validity < 100 or citation_coverage < 100))
            or (not sources and not abstains)
        ),
    }


def create_chunk_index(connection: sqlite3.Connection) -> None:
    connection.execute(
        """
        CREATE VIRTUAL TABLE IF NOT EXISTS document_chunks USING fts5(
            content,
            document_id UNINDEXED,
            filename UNINDEXED,
            page_number UNINDEXED,
            chunk_number UNINDEXED,
            tokenize = 'unicode61 remove_diacritics 2'
        )
        """
    )
    connection.execute(
        """
        CREATE TABLE IF NOT EXISTS document_chunk_embeddings (
            document_id TEXT NOT NULL REFERENCES documents(id) ON DELETE CASCADE,
            filename TEXT NOT NULL,
            page_number INTEGER NOT NULL,
            chunk_number INTEGER NOT NULL,
            content TEXT NOT NULL,
            model_name TEXT NOT NULL,
            embedding BLOB NOT NULL,
            PRIMARY KEY (document_id, page_number, chunk_number)
        )
        """
    )


def split_page_into_chunks(text: str) -> list[str]:
    normalized = re.sub(r"\s+", " ", text).strip()
    if not normalized:
        return []

    chunks: list[str] = []
    start = 0
    while start < len(normalized):
        end = min(start + MAX_CHUNK_CHARS, len(normalized))
        if end < len(normalized):
            boundary = max(
                normalized.rfind(". ", start + MAX_CHUNK_CHARS // 2, end),
                normalized.rfind("; ", start + MAX_CHUNK_CHARS // 2, end),
                normalized.rfind(" ", start + MAX_CHUNK_CHARS // 2, end),
            )
            if boundary > start:
                end = boundary + 1

        chunk = normalized[start:end].strip()
        if chunk:
            chunks.append(chunk)
        if end >= len(normalized):
            break
        start = max(start + 1, end - CHUNK_OVERLAP_CHARS)

    return chunks


def index_document(
    connection: sqlite3.Connection,
    document_id: str,
    filename: str,
    page_texts: list[str],
) -> int:
    connection.execute("DELETE FROM document_chunks WHERE document_id = ?", (document_id,))
    connection.execute(
        "DELETE FROM document_chunk_embeddings WHERE document_id = ?", (document_id,)
    )

    chunks: list[tuple[int, int, str]] = []
    for page_number, text in enumerate(page_texts, 1):
        chunks.extend(
            (page_number, chunk_number, chunk)
            for chunk_number, chunk in enumerate(split_page_into_chunks(text), 1)
        )

    if not chunks:
        return 0

    connection.executemany(
        """
        INSERT INTO document_chunks
            (content, document_id, filename, page_number, chunk_number)
        VALUES (?, ?, ?, ?, ?)
        """,
        [
            (chunk, document_id, filename, page_number, chunk_number)
            for page_number, chunk_number, chunk in chunks
        ],
    )

    passage_inputs = [chunk for _, _, chunk in chunks]
    vectors = _embedding_model().embed(passage_inputs)
    for (page_number, chunk_number, chunk), vector in zip(chunks, vectors):
        vector_bytes = np.asarray(vector, dtype=np.float32).tobytes()
        connection.execute(
            """
            INSERT INTO document_chunk_embeddings
                (document_id, filename, page_number, chunk_number, content, model_name, embedding)
            VALUES (?, ?, ?, ?, ?, ?, ?)
            """,
            (
                document_id,
                filename,
                page_number,
                chunk_number,
                chunk,
                EMBEDDING_INDEX_ID,
                vector_bytes,
            ),
        )
    return len(chunks)


def build_search_expression(question: str) -> str:
    tokens = re.findall(r"[^\W_]+", question.casefold(), flags=re.UNICODE)
    tokens = list(dict.fromkeys(
        token for token in tokens
        if len(token) >= 2 and token not in _STOP_WORDS
    ))
    if not tokens:
        return ""
    return " OR ".join(f'"{token}"' for token in tokens[:12])


def search_chunks(
    connection: sqlite3.Connection,
    question: str,
    document_ids: list[str] | None = None,
    limit: int = MAX_SEARCH_RESULTS,
) -> list[dict]:
    candidate_limit = max(20, min(limit * 5, 100))
    combined: dict[tuple[str, int, int], dict] = {}
    scores: defaultdict[tuple[str, int, int], float] = defaultdict(float)

    expression = build_search_expression(question)
    if expression:
        sql = """
            SELECT
                content,
                document_id,
                filename,
                CAST(page_number AS INTEGER) AS page_number,
                CAST(chunk_number AS INTEGER) AS chunk_number
            FROM document_chunks
            WHERE document_chunks MATCH ?
        """
        params: list[object] = [expression]
        if document_ids:
            placeholders = ",".join("?" for _ in document_ids)
            sql += f" AND document_id IN ({placeholders})"
            params.extend(document_ids)
        sql += " ORDER BY bm25(document_chunks) LIMIT ?"
        params.append(candidate_limit)
        try:
            lexical_rows = connection.execute(sql, params).fetchall()
        except sqlite3.OperationalError:
            lexical_rows = []

        for rank, row in enumerate(lexical_rows, 1):
            key = (row["document_id"], row["page_number"], row["chunk_number"])
            combined[key] = {
                "document_id": row["document_id"],
                "filename": row["filename"],
                "page_number": row["page_number"],
                "chunk_number": row["chunk_number"],
                "excerpt": row["content"],
            }
            scores[key] += 1.0 / (_RRF_K + rank)

    vector_sql = """
        SELECT document_id, filename, page_number, chunk_number, content, embedding
        FROM document_chunk_embeddings
        WHERE model_name = ?
    """
    vector_params: list[object] = [EMBEDDING_INDEX_ID]
    if document_ids:
        placeholders = ",".join("?" for _ in document_ids)
        vector_sql += f" AND document_id IN ({placeholders})"
        vector_params.extend(document_ids)
    vector_rows = connection.execute(vector_sql, vector_params).fetchall()

    if vector_rows:
        query_vector = np.asarray(
            next(_embedding_model().embed([question.strip()])),
            dtype=np.float32,
        )
        matrix = np.vstack(
            [np.frombuffer(row["embedding"], dtype=np.float32) for row in vector_rows]
        )
        query_norm = float(np.linalg.norm(query_vector))
        row_norms = np.linalg.norm(matrix, axis=1)
        similarities = (matrix @ query_vector) / np.maximum(row_norms * query_norm, 1e-12)
        top_indices = np.argsort(similarities)[::-1][:candidate_limit]

        for rank, index in enumerate(top_indices, 1):
            row = vector_rows[int(index)]
            key = (row["document_id"], row["page_number"], row["chunk_number"])
            combined.setdefault(
                key,
                {
                    "document_id": row["document_id"],
                    "filename": row["filename"],
                    "page_number": row["page_number"],
                    "chunk_number": row["chunk_number"],
                    "excerpt": row["content"],
                },
            )
            scores[key] += 1.0 / (_RRF_K + rank)

    max_results = max(1, min(limit, 10))
    ordered_keys = sorted(scores, key=scores.get, reverse=True)
    results: list[dict] = []
    seen_pages: set[tuple[str, int]] = set()
    for key in ordered_keys:
        page_key = (key[0], key[1])
        if page_key in seen_pages:
            continue
        seen_pages.add(page_key)
        results.append(combined[key])
        if len(results) >= max_results:
            break
    return results
