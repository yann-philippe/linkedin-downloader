[Version française](README.md)

# LinkedIn Downloader

Chrome extension that exports your saved LinkedIn posts to PDF, one file per year.

## Features

- Collects the posts from the LinkedIn saved items page (`https://www.linkedin.com/my-items/saved-posts/`).
- "Récupérer les nouveaux posts" button (fetch new posts): posts are stored locally in the browser (extension storage).
- Images are downloaded when posts are collected: an HD version is tried first, with a fallback to the thumbnail. Images are stored locally.
- Generates one PDF per year, with selectable text and images.
- Exact post date derived from the post ID; the PDF year is the year of the post.
- Stable ID: collecting again no longer creates duplicates.
- Posts already stored without an author or without an image are repaired on the next collection.
- Popup log: DOM layer used, author sources, images in HD, thumbnail or failed.

## Installation

The extension is not published on the Chrome Web Store: it is loaded in developer mode.

1. Download or clone this repository, and unzip it if needed.
2. Open `chrome://extensions`.
3. Enable "Developer mode".
4. Click "Load unpacked" and select the project folder (the one containing `manifest.json`).
5. If the extension is already installed, click "Reload".

No build step or dependency is required.

## Usage

1. Open `https://www.linkedin.com/my-items/saved-posts/` and scroll to the bottom so that everything is loaded.
2. Click the extension icon.
3. Click "Récupérer les nouveaux posts".
4. Click "Générer les PDF": one PDF is produced per year.

Note for version 1.2.1: the local database is reset automatically (schema 2). A new collection is therefore required after updating.

## Permissions

Declared in `manifest.json`: `activeTab`, `scripting`, `storage`, `unlimitedStorage`, plus access to `https://www.linkedin.com/*` and `https://media.licdn.com/*` (for images).

## Project structure

```
manifest.json      Extension declaration (Manifest V3)
popup.html         Popup interface
popup.js           Popup logic
lib/common.js      Pure logic
lib/scraper.js     Script injected into the LinkedIn page
lib/pdf.js         PDF writer
lib/content.js     Content script
icons/             Extension icons
```

## License

MIT

## Author

Yann PHILIPPE - FLOWIM
