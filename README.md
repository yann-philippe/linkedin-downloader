[English version](README.en.md)

# LinkedIn Downloader

Extension Chrome qui exporte vos posts LinkedIn sauvegardés en PDF, un fichier par année.

## Fonctionnalités

- Récupération des posts de la page LinkedIn des éléments sauvegardés (`https://www.linkedin.com/my-items/saved-posts/`).
- Bouton « Récupérer les nouveaux posts » : les posts sont enregistrés localement dans le navigateur (stockage de l'extension).
- Téléchargement des images au moment de la récupération : tentative en haute définition, puis repli sur la miniature. Les images sont stockées localement.
- Génération d'un PDF par année, avec texte sélectionnable et images.
- Date exacte du post déduite de son identifiant ; l'année du PDF est celle du post.
- Identifiant stable : une nouvelle récupération ne crée plus de doublons.
- Réparation automatique, à la récupération suivante, des posts déjà stockés sans auteur ou sans image.
- Journal dans le popup : couche DOM utilisée, sources de l'auteur, images en HD, en miniature ou en échec.

## Installation

L'extension n'est pas publiée sur le Chrome Web Store : elle se charge en mode développeur.

1. Téléchargez ou clonez ce dépôt, puis décompressez-le si nécessaire.
2. Ouvrez `chrome://extensions`.
3. Activez le « Mode développeur ».
4. Cliquez sur « Charger l'extension non empaquetée » et sélectionnez le dossier du projet (le dossier qui contient `manifest.json`).
5. Si l'extension est déjà installée, cliquez sur « Recharger ».

Aucune compilation ni dépendance n'est nécessaire.

## Utilisation

1. Ouvrez `https://www.linkedin.com/my-items/saved-posts/` et faites défiler la page jusqu'en bas pour tout charger.
2. Cliquez sur l'icône de l'extension.
3. Cliquez sur « Récupérer les nouveaux posts ».
4. Cliquez sur « Générer les PDF » : un PDF est produit par année.

Note pour la version 1.2.1 : la base locale est remise à zéro automatiquement (schéma 2). Une nouvelle récupération est donc nécessaire après la mise à jour.

## Permissions

Déclarées dans `manifest.json` : `activeTab`, `scripting`, `storage`, `unlimitedStorage`, ainsi que l'accès à `https://www.linkedin.com/*` et `https://media.licdn.com/*` (pour les images).

## Structure du projet

```
manifest.json      Déclaration de l'extension (Manifest V3)
popup.html         Interface du popup
popup.js           Logique du popup
lib/common.js      Logique pure
lib/scraper.js     Script injecté dans la page LinkedIn
lib/pdf.js         Écriture des fichiers PDF
lib/content.js     Content script
icons/             Icônes de l'extension
```

## Licence

MIT

## Auteur

Yann PHILIPPE - FLOWIM
