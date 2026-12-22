# Watchlist (web et téléphone)

App web sans serveur, sans compte et sans bibliothèque externe. Ce dépôt public ne contient **que du code** : ni listes, ni clés, ni nom du dépôt des listes.

## Où sont les données

| Donnée | Où |
|---|---|
| Listes | dépôt GitHub privé, lu directement par l'appareil |
| Clés GitHub et TMDB | uniquement sur l'appareil où elles ont été saisies |
| Affiches et fiches | TMDB, gardées sur l'appareil |
| Affiches choisies (`posters.csv`, `posters/`) | dépôt privé des listes, gardées sur l'appareil |

Le navigateur n'a le droit de contacter que `api.github.com`, `api.themoviedb.org` et `image.tmdb.org` (règle `Content-Security-Policy` dans `index.html`). Les modifications sont affichées tout de suite, envoyées quelques secondes plus tard (le temps d'annuler) et gardées sur l'appareil sans réseau. Chaque envoi est un commit posé sur la dernière version, jamais forcé : si le dépôt a changé entre-temps, les modifications sont rejouées dessus.

## Clé GitHub

*Settings > Developer settings > Fine-grained tokens > Generate new token*

- Repository access : **Only select repositories**, le dépôt des listes seulement
- Permissions > Repository : **Contents, Read and write** (rien d'autre ; *Read-only* suffit pour seulement consulter)
- Une date d'expiration

L'app refuse les anciennes clés `ghp_`, qui ouvrent tous les dépôts, et les dépôts de listes publics. Appareil perdu : supprimer la clé sur GitHub.

Les autres sites publiés sous la même adresse `<compte>.github.io` partagent le stockage du navigateur : n'y publier que du code de confiance.

## iPhone

Safari > Partager > **Sur l'écran d'accueil**, puis saisir les clés **dans l'app installée** (son stockage est séparé de celui de Safari).

## Développement

```bash
python -m http.server 8000     # puis http://localhost:8000
node --test tests/core.test.mjs
```

`js/core.js` listes, tris, grille, modifications ; `js/net.js` tout le réseau ; `js/app.js` écrans. La grille et les fichiers écrits suivent exactement l'app terminal (`build_model()`, `watchlist_core.py`). Polices : Archivo et JetBrains Mono (SIL Open Font License).
