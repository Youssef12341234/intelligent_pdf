# 4. Architecture technique et choix proposés

## Objectif

Commencer par une version réalisable sur un ordinateur de développement, avec des composants séparés pour faciliter une évolution vers plusieurs utilisateurs et un hébergement professionnel.

## Vue générale

Navigateur web → interface React → API FastAPI avec sessions sécurisées → espaces et contrôles d’accès → recherche RAG hybride locale (SQLite FTS5 + FastEmbed). PostgreSQL + pgvector reste une évolution possible pour une charge plus élevée.

L’API et un processus de traitement documentaire utilisent un stockage privé pour les PDF. Le service RAG appelle un fournisseur de modèles derrière une interface interchangeable.

## Composants recommandés

| Besoin | Choix de départ | Rôle |
|---|---|---|
| Interface web | React + TypeScript | Bibliothèque, conversation, lecteur PDF |
| API | Python + FastAPI | Import, documents, questions et réponses |
| Extraction PDF | PyMuPDF | Extraire le texte page par page et conserver les références |
| OCR | Tesseract local | Lire les pages qui sont des images sans envoyer le PDF à un service OCR |
| Données et recherche vectorielle | SQLite + FTS5 + FastEmbed en local ; PostgreSQL + pgvector à l’échelle | Métadonnées, textes, embeddings locaux et recherche hybride |
| Fichiers PDF | Dossier privé en développement ; stockage objet en hébergement | Conserver les originaux hors de la base relationnelle |
| Modèle génératif et embeddings | Fournisseur configurable derrière un adaptateur | Garder la possibilité de changer de fournisseur |
| Environnement | Docker Compose en développement | Démarrer les composants avec une configuration reproductible |

## Flux d’importation

1. L’API valide le type et la taille du fichier.
2. Le fichier original est enregistré dans un emplacement privé.
3. Un traitement extrait le texte page par page.
4. Les pages sans texte exploitable sont signalées ; si Tesseract local est disponible, la reconnaissance OCR est essayée avec les langues configurées.
5. Le texte est découpé en passages avec chevauchement contrôlé.
6. Chaque passage conserve l’identifiant du document et le numéro de page.
7. FastEmbed transforme localement les passages en vecteurs avec un modèle multilingue.
8. Les passages, métadonnées et vecteurs sont enregistrés dans SQLite pour le prototype local.
9. Le document passe à l’état « prêt » ou « erreur » avec une explication.

## Flux de question

1. L’API reçoit la question et la sélection des documents.
2. La recherche hybride combine SQLite FTS5 et la similarité vectorielle locale, uniquement parmi les documents sélectionnés.
3. L’application transmet ces passages au modèle avec la consigne de répondre à partir des sources.
4. La réponse et les références sont renvoyées séparément.
5. L’interface affiche les extraits, fichiers et pages.
6. Si les résultats sont insuffisants, l’application indique qu’elle n’a pas trouvé la réponse.

## Données principales

- Document : identifiant, nom, emplacement privé, nombre de pages, statut et dates.
- Passage : identifiant, document, numéro de page, texte, position et vecteur.
- Compte : e-mail, nom affiché et empreinte du mot de passe salée ; les sessions sont des jetons aléatoires dont seul le hachage est conservé.
- Espace de travail : nom, créateur, membres et rôle (propriétaire, éditeur, lecteur).
- Document et conversation : liés à un espace de travail ; chaque route vérifie l’appartenance avant de lire ou modifier les données.
- Message : conversation, rôle, texte et références aux passages utilisés.

Les espaces personnels sont créés à l’inscription. Les propriétaires peuvent créer un code d’invitation à usage unique valable 7 jours, avec un rôle éditeur ou lecteur. Les lecteurs consultent les PDF et les conversations ; seuls les propriétaires et éditeurs peuvent importer, interroger, renommer ou supprimer.

## Sécurité et exploitation

- Ne jamais exposer directement le dossier des PDF dans l’interface publique.
- Garder les clés d’API et mots de passe dans des variables d’environnement, jamais dans les fichiers versionnés.
- Vérifier l’accès au document avant chaque recherche et ouverture.
- Supprimer ensemble le fichier, ses passages et ses vecteurs.
- Limiter taille et type des fichiers et isoler les erreurs d’import.
- En production, imposer HTTPS et le cookie Secure, prévoir sauvegardes, limitation des tentatives de connexion, vérification d’adresse e-mail et récupération de compte.
- Traiter le texte des PDF comme une donnée non fiable qui ne peut pas remplacer les règles de l’assistant.

## Questions à trancher avant le développement

1. Le contenu des PDF peut-il être transmis à un fournisseur d’IA externe, ou doit-il rester local / dans un environnement privé ?
2. Quelle quantité et quelle taille de PDF sont prévues ?
3. Les PDF scannés doivent-ils être pris en charge dès le MVP ?
4. L’application sera-t-elle utilisée par une personne ou plusieurs comptes ?
5. Où l’application devra-t-elle être hébergée ?

## Stratégie professionnelle recommandée pour l’IA

Pour le MVP professionnel, retenir une approche hybride :

- Les PDF originaux et l’index restent dans un stockage privé contrôlé par l’application.
- À chaque question, seuls les passages nécessaires à la réponse sont transmis au service d’IA.
- L’application ne transmet pas toute la bibliothèque ni le PDF complet à chaque requête.
- Le fournisseur est utilisé via un adaptateur afin de pouvoir le remplacer sans réécrire la logique métier.
- Les clés d’accès restent côté serveur et ne sont jamais envoyées au navigateur.

Avant de transmettre des documents réels, vérifier les conditions du fournisseur : absence d’utilisation des données pour entraîner les modèles, durée de conservation, région de traitement, chiffrement, contrôle d’accès, contrat de traitement des données et procédure de suppression. Valider aussi que la transmission est autorisée par la politique de l’organisation propriétaire des PDF.

Si les documents sont très sensibles ou si leur transmission est interdite, utiliser un modèle hébergé dans un environnement privé ou local. Ce choix augmente généralement les besoins d’exploitation et de matériel ; il devra être évalué selon le volume, la qualité attendue en français et les contraintes de latence.

En attendant le choix du fournisseur et la validation des conditions, développer avec une interface fournisseur configurable et des documents de test non sensibles.

## Références techniques officielles

- FastAPI : déploiement en conteneur Docker — https://fastapi.tiangolo.com/deployment/docker/
- PyMuPDF : extraction de texte et limites d’ordre — https://pymupdf.readthedocs.io/en/latest/recipes-text.html
- PyMuPDF : OCR de pages image — https://pymupdf.readthedocs.io/en/latest/page.html
- pgvector : recherche vectorielle dans PostgreSQL — https://github.com/pgvector/pgvector


## Écart contrôlé pour le premier incrément

Le code utilise SQLite, inclus dans Python, pour persister la bibliothèque, les textes extraits et les vecteurs calculés localement. FastEmbed et paraphrase-multilingual-MiniLM-L12-v2 produisent les embeddings sans transmettre les textes à un fournisseur d’embeddings. La recherche vectorielle locale est combinée à SQLite FTS5 par Reciprocal Rank Fusion (RRF). Pour une montée en charge multi-utilisateur, une migration vers PostgreSQL avec pgvector reste recommandée.


## État de la première intégration du chat

La chaîne RAG combine le découpage des pages, la recherche lexicale locale SQLite FTS5 et la recherche vectorielle multilingue calculée par FastEmbed ; les résultats sont fusionnés avec RRF. Les embeddings et l’index restent locaux. Pour la génération, seuls les extraits récupérés et la question sont transmis à Google Gemini. La clé est lue depuis backend/.env et ne doit jamais être envoyée au navigateur. PostgreSQL + pgvector reste une évolution de déploiement pour les grands volumes et les accès multi-utilisateur.

## Comptes et espaces de travail intégrés

Les comptes utilisent un hachage scrypt avec sel et une session opaque dans un cookie HttpOnly SameSite=Lax. Les PDF et conversations portent un identifiant d’espace ; la recherche, les pages, l’aperçu PDF et les statistiques filtrent tous sur cet espace. Le premier compte créé rattache les données locales antérieures à son espace personnel pour préserver la bibliothèque existante. Les invitations sont stockées sous forme hachée et ne sont utilisables qu’une fois.
