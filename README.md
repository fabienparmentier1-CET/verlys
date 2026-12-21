# Verlys

Outil logiciel **souverain français** tout-en-un pour TPE/PME — ambition : une
alternative française à Google Workspace et aux ERP type SAP.

Nom choisi le 7 nov. 2026 : vert (jade) + lys (fleur de lys, souveraineté).
Héritage : marque de verrerie Art Déco 1925-1946, dormant, sans collision logicielle.

## Structure

```
verlys/
├── index.html                  Landing page (marque Verlys, logo « V »)
├── assets/scss/                SCSS, architecture 7-1 allégée
│   ├── main.scss               Point d'entrée (@use)
│   ├── abstracts/              _variables.scss, _mixins.scss
│   ├── base/                   _reset.scss, _typography.scss
│   ├── layout/                 _container, _header, _footer
│   ├── components/             _nav, _badges, _buttons, _cards
│   └── pages/                  _home
├── dist/main.css               CSS compilé (généré, ne pas éditer à la main)
└── tools/compile-scss.mjs       Compilateur SCSS maison, sans dépendance
```

## Compilation

Aucune dépendance npm requise :

```sh
node tools/compile-scss.mjs
```

Le compilateur gère : `@use`/`@import` de partiels (fallback `_name.scss`),
commentaires `//`, variables `$` + interpolation `#{$var}`, mixins sans
arguments, imbrication `&`, et `& @media` relevés hors de la règle avec le
sélecteur parent re-déclaré dans le bloc média.

## Design system V3 « vert fun » (validé)

- Jade signature `#00a86b`, lime `#b4ec00` (réservé aux CTA et au badge « Fabriqué en France »)
- Neutres à pointe verte : fond `#fbfdf8`, texte `#152a1f`, bordures `#dceee2`
- Couleurs plaisir en réserve : `#ff5d8f`, `#ffc93c`, `#4cc9f0`
- Pastilles `999px`, cartes `16px` de rayon, `-4px` au hover
- Max 3 boutons par vue, mobile-first, breakpoints 640/768/1024/1280
- Typographie Marianne (fallback système), logo carré arrondi jade + « V » crème + point lime

## Voir aussi

- [BACKLOG.md](BACKLOG.md) — priorités (forge souveraine, INPI, domaines)
