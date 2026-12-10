# Assistant intelligent de documents PDF

Application locale de questions-réponses sur des PDF : import, extraction page par page, recherche RAG hybride et réponses générées avec références vérifiables.

## Démarrage rapide

Ouvrir deux fenêtres PowerShell dans le dossier du projet.

### API backend

    cd "C:\Users\user\Desktop\Intelligent PDF Document Query Assistant\backend"
    python -m venv .venv
    .\.venv\Scripts\python.exe -m pip install -r requirements.txt
    .\.venv\Scripts\python.exe -m uvicorn app.main:app --reload

### Interface web

    cd "C:\Users\user\Desktop\Intelligent PDF Document Query Assistant\frontend"
    npm.cmd install
    npm.cmd run dev

Ouvrir ensuite http://localhost:5173. La documentation interactive de l’API est disponible à http://127.0.0.1:8000/docs.

## Fonctionnalités livrées (prototype local)

- Vérification de l’extension, de la signature PDF, de la taille et du nombre de pages.
- Rejet des PDF protégés par mot de passe ou illisibles.
- Stockage local privé des originaux, métadonnées et textes extraits.
- Extraction page par page avec numérotation conservée.
- Prévisualisation du PDF et du texte extrait dans l’interface.
- OCR local avec Tesseract lorsqu’il est installé.
- Recherche hybride combinant SQLite FTS5 et embeddings multilingues FastEmbed calculés localement.
- Réponses générées par Gemini avec passages sources et pages correspondantes.
- Historique local des conversations et des échanges, avec une page Statistiques et un graphique de similarité sémantique question-réponse.
- Indicateurs de revue des réponses : références valides, couverture des affirmations par les citations, similarité sémantique aux extraits cités et abstention sans source.
- Comptes sécurisés par mot de passe haché et session HttpOnly, espaces personnels et espaces d’équipe isolés, invitations à usage unique et rôles propriétaire/éditeur/lecteur.

Les fichiers importés, les index et les embeddings sont enregistrés dans backend/storage, exclu du contrôle de version. À la première inscription, les anciens documents et conversations locaux sont rattachés à l’espace personnel du premier compte créé. Les nouveaux comptes ne peuvent pas consulter les données des autres espaces sans invitation.

Pour une mise en ligne, utiliser HTTPS, configurer `SESSION_COOKIE_SECURE=true` dans `backend/.env` et placer l’interface et l’API derrière une origine sécurisée. Le projet reste un prototype : il ne comprend pas encore la vérification d’adresse e-mail, la récupération de mot de passe ni la limitation automatisée des tentatives de connexion.

La similarité affichée dans les statistiques est calculée localement avec des embeddings et mesure la proximité sémantique entre la question et la réponse. Elle ne certifie pas l’exactitude de la réponse ; les passages cités restent la référence pour vérifier son contenu.

## Documents du projet

- [Cadrage](docs/01-cadrage.md)
- [Périmètre fonctionnel](docs/02-perimetre-fonctionnel.md)
- [Parcours et maquettes](docs/03-parcours-et-maquettes.md)
- [Architecture technique](docs/04-architecture-technique.md)



## OCR facultatif

La reconnaissance OCR est exécutée localement par Tesseract. Pour traiter les pages scannées, installez Tesseract OCR avec les langues française et anglaise, ajoutez son exécutable au PATH de Windows, puis redémarrez le serveur API. La langue peut être modifiée avec la variable PDF_ASSISTANT_OCR_LANGUAGE, par exemple fra+eng. Sans Tesseract, l’import reste fonctionnel et un message indique que le PDF nécessite une reconnaissance OCR.

Les modèles OCR français et anglais sont conservés localement dans backend/storage/tessdata. Ce dossier est exclu du contrôle de version.

## Activer les réponses générées avec Gemini

Le chat utilise l’API Google Gemini. L’offre gratuite comporte des limites de quota qui peuvent varier selon le modèle, le pays et les règles Google. Dans l’offre gratuite, Google indique que les contenus transmis peuvent servir à améliorer ses produits. Consultez les conditions et quotas affichés dans AI Studio avant d’envoyer des documents sensibles.

Pour configurer une clé dans PowerShell :

    cd "C:\Users\user\Desktop\Intelligent PDF Document Query Assistant\backend"
    Copy-Item .env.example .env
    notepad .env

Créez votre clé dans [Google AI Studio](https://aistudio.google.com/app/apikey), puis ajoutez-la à la ligne GEMINI_API_KEY dans backend/.env. Gardez cette clé privée et ne la collez pas dans le chat. Redémarrez ensuite le backend. Sans clé, l’importation et la recherche locale fonctionnent, mais la génération est désactivée.

Les PDF, leur extraction et la recherche des passages restent sur votre ordinateur. Pour répondre, seuls les passages pertinents récupérés et la question sont transmis à Gemini. La recherche combine SQLite FTS5 et des embeddings multilingues calculés localement avec FastEmbed. Le modèle paraphrase-multilingual-MiniLM-L12-v2 est téléchargé une seule fois au premier indexage (environ 0,22 Go) ; les PDF et textes ne sont pas envoyés à un service d’embeddings.
