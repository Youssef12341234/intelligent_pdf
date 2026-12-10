# 1. Cadrage du projet

## Vision

Créer une application web professionnelle qui aide un utilisateur à retrouver des informations dans ses documents PDF. L’assistant répond en français à des questions en langage naturel et justifie ses réponses par des extraits traçables jusqu’au document et à la page d’origine.

## Problème à résoudre

La lecture manuelle de plusieurs documents est lente. Une réponse générée sans preuve est difficile à vérifier. L’application doit donc associer recherche documentaire, génération de réponse et références vérifiables.

## Utilisateurs visés pour le MVP

Un utilisateur individuel qui possède plusieurs PDF et souhaite les consulter dans une interface simple. Le modèle pourra ensuite évoluer vers plusieurs utilisateurs et des espaces de travail partagés.

## Objectifs

- Importer et retrouver les PDF de l’utilisateur.
- Poser des questions en langage naturel sur les documents disponibles.
- Répondre uniquement lorsque les sources retrouvées apportent des éléments suffisants.
- Afficher des extraits justificatifs avec nom du document et numéro de page.
- Permettre d’ouvrir le PDF à la page citée.
- Informer clairement l’utilisateur lorsqu’un fichier ne peut pas être traité ou qu’aucune source pertinente n’est trouvée.

## Indicateurs de réussite

- Les fichiers acceptés sont indexés sans perdre la correspondance entre texte et page.
- Les citations affichées correspondent bien au contenu du PDF et à la page indiquée.
- L’assistant sait dire qu’il ne trouve pas l’information.
- L’utilisateur peut retrouver la source d’une réponse en quelques actions.
- Les erreurs d’import et de traitement sont visibles et compréhensibles.

## Hypothèses de départ

- Première version destinée à un utilisateur individuel.
- Interface et questions principalement en français.
- Les documents de la première version sont des PDF contenant du texte sélectionnable.
- Les PDF scannés seront identifiés ; leur prise en charge par OCR sera décidée lors de la conception technique.
- Les documents restent privés et ne sont pas partagés entre utilisateurs dans le MVP.

## Risques à traiter

- Extraction imparfaite de tableaux, colonnes, en-têtes ou PDF scannés.
- Réponse plausible mais non soutenue par les documents.
- Citation imprécise ou numéro de page incorrect.
- Document volumineux, protégé ou endommagé.
- Contenu du document qui tente d’influencer le comportement de l’assistant.

## Hors périmètre initial

- Collaboration et partage entre utilisateurs.
- Modification du contenu des PDF.
- Réponses basées sur Internet ou des connaissances externes.
- Formats autres que PDF.
- Analyse de documents manuscrits.
