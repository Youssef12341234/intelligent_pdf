# Évaluation RAG locale

## Préparer les cas

Copiez `cases.example.jsonl` vers `backend/storage/evaluation_cases.jsonl`. Remplacez les noms de PDF, pages de référence, questions et réponses attendues par des éléments vérifiés dans vos documents. Gardez ce jeu local si les documents sont confidentiels. Chaque ligne JSONL représente une question.

Champs requis : `question`, `relevant_sources` (liste de `{filename, page_number}`). `reference_answer` est facultatif pour l’évaluation automatique et sert à la revue manuelle.

## Mesures de recherche

- `Hit@5` : au moins une page de référence apparaît dans les cinq premiers passages.
- `Recall@5` : part des pages de référence retrouvées parmi ces passages.
- `MRR@5` : rang du premier passage de référence ; un meilleur rang donne une valeur plus élevée.

Ces scores évaluent la récupération des passages, pas la vérité de la réponse Gemini. Pour chaque réponse, vérifier manuellement : fidélité aux PDF, exactitude des citations et abstention quand aucune preuve suffisante n’existe.

## Revue des réponses dans l’application

La page **Statistiques** suit aussi les réponses enregistrées : références citées qui correspondent aux sources retournées, part estimée des phrases portant une référence, similarité sémantique locale entre chaque phrase citée et son extrait, et abstention lorsque la recherche ne retourne aucun passage. Les cas incomplets sont signalés **À relire**.

Ces indicateurs vérifient la cohérence des références ou la proximité du texte ; ils ne prouvent pas qu’une affirmation est vraie. La similarité est un signal automatique à examiner avec le PDF.

## Lancer

Depuis le dossier `backend` :

    .\.venv\Scripts\python.exe evaluate_retrieval.py

La commande lit la base et le jeu localement, sans appeler Gemini.
