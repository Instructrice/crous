# Menu Resto U' Cap Sud

Petite appli web (PWA) qui affiche le menu du jour du [Resto U' Cap Sud](https://www.crous-bordeaux.fr/restaurant/resto-u-cap-sud/) (Pau).

**Appli : https://instructrice.github.io/crous/**

Sur téléphone, ouvrir le lien puis « Ajouter à l'écran d'accueil » (Safari : bouton Partager ; Chrome : menu ⋮).

## Fonctionnement

- `scripts/fetch-menu.mjs` lit le flux public du CROUS de Bordeaux-Aquitaine (le même qui alimente la page du restaurant) et écrit `site/data/menu.json`.
- `.github/workflows/update.yml` lance le script plusieurs fois par jour, commit le menu s'il a changé et publie `site/` sur GitHub Pages.
- Lancer une mise à jour à la main : onglet **Actions** → *Update menu and deploy* → *Run workflow*.

Appli non officielle, sans lien avec le CROUS.
