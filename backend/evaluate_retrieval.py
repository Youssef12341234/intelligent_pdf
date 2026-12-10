from __future__ import annotations

import argparse
import json
import sqlite3
from pathlib import Path

from app.rag import search_chunks

BACKEND_DIR = Path(__file__).resolve().parent
DEFAULT_DATASET = BACKEND_DIR / "storage" / "evaluation_cases.jsonl"
DEFAULT_DATABASE = BACKEND_DIR / "storage" / "assistant.sqlite3"


def load_cases(path: Path) -> list[dict]:
    if not path.is_file():
        raise SystemExit(
            f"Jeu d’évaluation introuvable : {path}\n"
            "Copiez evaluation/cases.example.jsonl vers storage/evaluation_cases.jsonl "
            "et adaptez les fichiers/pages aux documents importés."
        )
    cases = []
    for line_number, raw_line in enumerate(path.read_text(encoding="utf-8").splitlines(), 1):
        if not raw_line.strip():
            continue
        try:
            item = json.loads(raw_line)
        except json.JSONDecodeError as error:
            raise SystemExit(f"JSON invalide, ligne {line_number} : {error.msg}") from error
        if not item.get("question") or not item.get("relevant_sources"):
            raise SystemExit(
                f"Chaque ligne doit contenir question et relevant_sources (ligne {line_number})."
            )
        cases.append(item)
    if not cases:
        raise SystemExit("Le jeu d’évaluation ne contient aucun cas.")
    return cases


def main() -> None:
    parser = argparse.ArgumentParser(
        description="Évalue localement la recherche de passages, sans appeler Gemini."
    )
    parser.add_argument("--dataset", type=Path, default=DEFAULT_DATASET)
    parser.add_argument("--k", type=int, default=5, help="Nombre de passages évalués (défaut : 5).")
    args = parser.parse_args()
    if not 1 <= args.k <= 10:
        raise SystemExit("k doit être compris entre 1 et 10.")

    cases = load_cases(args.dataset)
    if not DEFAULT_DATABASE.is_file():
        raise SystemExit(f"Base documentaire introuvable : {DEFAULT_DATABASE}")

    connection = sqlite3.connect(f"file:{DEFAULT_DATABASE.as_posix()}?mode=ro", uri=True)
    connection.row_factory = sqlite3.Row
    documents = {
        row["original_filename"]: row["id"]
        for row in connection.execute("SELECT id, original_filename FROM documents")
    }

    names_by_id = {document_id: filename for filename, document_id in documents.items()}
    hits_at_k: list[float] = []
    recall_at_k: list[float] = []
    reciprocal_ranks: list[float] = []
    try:
        for case_number, case in enumerate(cases, 1):
            gold_sources: set[tuple[str, int]] = set()
            missing_files = []
            for source in case["relevant_sources"]:
                filename = source["filename"]
                document_id = documents.get(filename)
                if document_id is None:
                    missing_files.append(filename)
                    continue
                gold_sources.add((document_id, int(source["page_number"])))
            if missing_files:
                raise SystemExit(
                    "Document(s) absent(s) de la bibliothèque : " + ", ".join(sorted(set(missing_files)))
                )
            if not gold_sources:
                raise SystemExit(f"Aucune source de référence valide pour le cas {case_number}.")

            found = search_chunks(
                connection,
                case["question"],
                document_ids=case.get("document_ids") or list({doc_id for doc_id, _ in gold_sources}),
                limit=args.k,
            )
            ranked_pages = [
                (row["document_id"], int(row["page_number"]))
                for row in found
            ]
            relevant_ranks = [
                rank for rank, page in enumerate(ranked_pages, 1) if page in gold_sources
            ]
            hit = 1.0 if relevant_ranks else 0.0
            recall = len({page for page in ranked_pages if page in gold_sources}) / len(gold_sources)
            reciprocal_rank = 1.0 / relevant_ranks[0] if relevant_ranks else 0.0
            hits_at_k.append(hit)
            recall_at_k.append(recall)
            reciprocal_ranks.append(reciprocal_rank)
            pages_text = ", ".join(
                f"{names_by_id[doc_id]} p.{page_number}"
                for doc_id, page_number in ranked_pages
            ) or "aucune source"
            print(
                f"{case_number}. Hit@{args.k}={hit:.0f} | Recall@{args.k}={recall:.2f} "
                f"| MRR@{args.k}={reciprocal_rank:.2f} | {pages_text}"
            )
    finally:
        connection.close()

    count = len(cases)
    print(
        f"MOYENNE ({count} questions) — Hit@{args.k}: {sum(hits_at_k)/count:.2f} | "
        f"Recall@{args.k}: {sum(recall_at_k)/count:.2f} | "
        f"MRR@{args.k}: {sum(reciprocal_ranks)/count:.2f}"
    )
    print("Aucun appel à Gemini n’a été effectué.")


if __name__ == "__main__":
    main()
