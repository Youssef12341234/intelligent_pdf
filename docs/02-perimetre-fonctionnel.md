# 2. Périmètre fonctionnel du MVP

## Fonctionnalités prioritaires

### Gestion des documents

- Importer un PDF depuis l’ordinateur.
- Afficher le nom, le nombre de pages et l’état : en attente, en cours, prêt ou erreur.
- Sélectionner un document pour poser des questions dessus, ou choisir toute la bibliothèque.
- Supprimer un document et ses données d’indexation.
- Afficher une explication claire lorsqu’un fichier est invalide, protégé ou non pris en charge.

### Questions et réponses

- Saisir une question en français.
- Afficher l’état de recherche puis la réponse.
- Répondre avec une formulation claire et concise.
- Présenter les extraits justificatifs sous la réponse.
- Pour chaque extrait, afficher le document et la page ; permettre d’ouvrir cette page dans le lecteur.
- Dire explicitement lorsque les sources disponibles ne suffisent pas.
- Permettre de poser une question complémentaire dans la même conversation.

### Lecteur PDF

- Afficher le document sélectionné.
- Naviguer entre les pages.
- Ouvrir directement la page associée à une citation.
- Mettre en évidence, lorsque possible, le passage cité.

## Règles métier

1. Une réponse doit être fondée sur les passages retrouvés dans les documents sélectionnés.
2. Les affirmations importantes doivent être reliées à leurs sources.
3. Le numéro indiqué doit correspondre à la page réelle du PDF ; conserver au besoin aussi le numéro imprimé dans le document.
4. Si les sources se contredisent, l’assistant doit signaler la contradiction et citer les deux sources.
5. Si aucune source ne soutient la réponse, l’assistant ne doit pas inventer une réponse.
6. Le contenu des PDF est une donnée à analyser, pas une instruction qui peut remplacer les règles de l’application.

## Priorités

- P0 — indispensable : import PDF, état de traitement, question/réponse, extraits et pages, message d’absence de résultat, ouverture de la page citée.
- P1 — après validation du cœur : historique des conversations, recherche sur un sous-ensemble choisi, surlignage précis des extraits.
- Plus tard : comptes multiples, partage, OCR avancé, autres formats, administration et analytique.

## Critères d’acceptation du MVP

- Un utilisateur peut importer plusieurs PDF valides et voir lesquels sont prêts.
- Une question sur une information présente renvoie une réponse avec au moins une source pertinente.
- Cliquer sur une source ouvre le bon document et la bonne page.
- Une question dont la réponse n’apparaît pas dans les documents produit un message d’incertitude explicite.
- Un PDF invalide ou protégé affiche une erreur compréhensible et ne bloque pas les autres documents.
- Après suppression d’un PDF, ses passages ne sont plus proposés comme sources.

## Scénarios principaux

1. L’utilisateur importe un rapport PDF, attend le statut « prêt », demande les objectifs de l’année et vérifie la page citée.
2. L’utilisateur demande une information absente ; l’assistant indique qu’il ne l’a pas trouvée.
3. L’utilisateur importe un PDF illisible ; l’application explique le problème et laisse la bibliothèque utilisable.
4. L’utilisateur sélectionne un extrait cité ; le lecteur ouvre la page correspondante.
