# 3. Parcours utilisateur et maquettes textuelles

## Parcours principal

1. L’utilisateur ouvre l’application et arrive dans sa bibliothèque.
2. Il importe un ou plusieurs PDF.
3. L’application affiche le traitement de chaque fichier.
4. Quand un fichier est prêt, l’utilisateur le sélectionne.
5. Il pose une question dans la zone de conversation.
6. L’application recherche les passages pertinents puis formule une réponse.
7. La réponse affiche ses sources : extrait, nom du document et page.
8. L’utilisateur clique sur une source et vérifie le passage dans le lecteur PDF.
9. Il pose une question complémentaire ou sélectionne un autre document.

## Maquette textuelle — écran principal

En-tête : Assistant intelligent de documents PDF | Aide | Profil

Colonne gauche — Mes documents
- Bouton Importer un PDF
- Rapport.pdf — Prêt — 120 pages
- Guide.pdf — En cours

Colonne centrale — Conversation
- Question de l’utilisateur
- Réponse de l’assistant
- Sources : extrait | document | page | action Ouvrir la page
- Zone « Poser une question » et bouton Envoyer

Colonne droite — Lecteur PDF
- Nom du document courant
- Navigation par page et zoom
- Page du PDF avec le passage correspondant mis en évidence

## Éléments d’interface

### Bibliothèque

- Bouton d’import visible.
- Liste de fichiers avec nom, statut et nombre de pages lorsqu’il est connu.
- Action de suppression clairement identifiée.
- Erreurs affichées près du fichier concerné.

### Conversation

- Question de l’utilisateur et réponse de l’assistant clairement distinguées.
- Réponse lisible, structurée si elle contient plusieurs éléments.
- Bloc « Sources » sous la réponse, avec un extrait fidèle, le fichier et la page.
- Zone de saisie toujours accessible ; indicateur pendant la recherche.

### Lecteur PDF

- Nom du fichier courant.
- Navigation par page et zoom.
- Ouverture directe à la page citée.
- Mise en évidence du passage lorsque la précision de l’extraction le permet.

## États à concevoir

- Bibliothèque vide avec invitation à importer un PDF.
- Import et indexation en cours.
- Document prêt.
- Échec de lecture avec explication et action possible.
- Recherche en cours.
- Réponse avec sources.
- Aucun passage pertinent trouvé.
- Sources contradictoires.
- Erreur temporaire avec possibilité de réessayer.

## Principes d’ergonomie

- Toujours distinguer la réponse générée de son texte source.
- Rendre les références de pages visibles et cliquables.
- Éviter d’afficher une réponse comme certaine si ses sources sont faibles.
- Garder le contexte du document sélectionné visible pendant la conversation.
- Utiliser des messages d’erreur compréhensibles sans détails techniques inutiles.
