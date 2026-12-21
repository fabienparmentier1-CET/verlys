# Verlys

Verlys est un outil logiciel souverain français tout-en-un pour les TPE/PME : collaboration, gestion et pilotage dans une suite simple et ouverte. L’ambition est de proposer une alternative française à Google Workspace et aux ERP de type SAP.

Le nom **Verlys** a été choisi le 7 novembre 2026. Il associe le vert jade et le lys, en référence à la souveraineté, à l’héritage de la marque de verrerie Art Déco dormante de 1925 à 1946. Une vérification sans collision logicielle a été effectuée.

> Avant tout engagement commercial ou juridique : déposer la marque à l’INPI dans les classes 9 et 42, et réserver `verlys.fr` et `verlys.com`.

## Applications et URL

Le monorepo contient deux applications web cloisonnées, avec un socle Node.js/SQLite partagé :

| Espace | URL locale | Usage |
|---|---|---|
| Site vitrine | `/` | Présentation de Verlys et bouton **Connexion ERP** |
| ERP entreprise | `/erp/connexion` puis `/erp` | Clients, produits, stocks, tarifs, devis, commandes, livraisons et factures |
| Superadministration | `/superadmin/connexion` puis `/superadmin` | Entreprises clientes, logos/couleurs, comptes et accès aux ERP |

En production, les URL recommandées seront `app.verlys.fr` pour l’ERP et `admin.verlys.fr` pour le superadmin, une fois les domaines réservés. Le portail superadmin n’est pas mis en avant sur le site vitrine.

## Démarrage local

Prérequis : **Node.js 22.5 ou supérieur** pour utiliser le module `node:sqlite` intégré. Aucune dépendance npm n’est nécessaire.

```bash
npm start
```

Le serveur écoute sur `http://127.0.0.1:8000`. Les styles peuvent être recompilés avec :

```bash
npm run compile:css
```

### Compte superadmin local de démonstration

- Email : `fabienparmentier1@gmail.com`
- Mot de passe initial : `1234`
- Le changement de mot de passe n’est pas obligatoire dans cette version de démo.

Ces valeurs peuvent être remplacées au premier démarrage avec les variables `SUPERADMIN_EMAIL` et `SUPERADMIN_PASSWORD`. Pour un usage réel, il faut ensuite durcir la gestion des mots de passe et des sessions.

Le superadmin crée une entreprise avec son logo, ses couleurs, son SIRET et ses coordonnées, puis crée son administrateur initial. Cet administrateur peut ensuite créer les autres comptes de son entreprise. Chaque nouvelle entreprise peut être initialisée avec des données fictives de démonstration.

## Fonctionnalités incluses

La navigation des applications utilise un **menu latéral à gauche** pour les pages listes. Les ressources unitaires (fiches, création et modification) s’ouvrent dans une **popup** ; les URL directes restent utilisables si JavaScript est indisponible.

### Superadministration Verlys

- Tableau de bord des entreprises et de l’activité ;
- Création et modification des fiches entreprises ;
- Upload des logos PNG/JPG/WebP et personnalisation des couleurs ;
- Gestion des comptes et des rôles ;
- Ouverture de l’ERP d’une entreprise en un clic, avec journal de traçabilité et retour au portail superadmin ;
- Isolation stricte des données entre entreprises.

### ERP entreprise

- Clients, produits, données initiales, stocks et tarifs ;
- Devis avec lignes produits et conversion en commande ;
- Commandes avec workflow brouillon → préparation → prêt → livraison ;
- Bons de livraison : la validation décrémente le stock et enregistre les mouvements ;
- Factures avec TVA configurable, numérotation automatique et export PDF ;
- Gestion des utilisateurs par les administrateurs d’entreprise ;
- Rôle de lecture seule et permissions d’écriture.

## Architecture

```text
verlys/
├── index.html                  # Site vitrine
├── assets/                     # Styles du site et JavaScript des formulaires
├── apps/
│   ├── assets/apps.scss        # Styles des applications
│   ├── superadmin/             # Routes et vues du portail Verlys
│   └── erp/                    # Routes, vues et règles métier de l’ERP
├── server/
│   ├── index.mjs               # Serveur HTTP et fichiers statiques
│   ├── db.mjs                  # Schéma SQLite et transactions
│   ├── auth.mjs                # Mots de passe et sessions
│   ├── http.mjs                # Formulaires et réponses HTTP
│   ├── ui.mjs                  # Layout et composants HTML
│   └── pdf.mjs                 # Génération PDF sans dépendance
├── data/                       # Base SQLite et uploads, ignorés par Git
├── dist/                       # CSS compilés
└── tools/compile-scss.mjs      # Compilateur SCSS maison
```

## Design System V3 — vert fun

Le design system est validé et ne doit pas être modifié sans nouvelle décision :

- jade signature : `#00a86b` ;
- dégradé de marque : `linear-gradient(135deg, #00a86b 0%, #4cc9f0 100%)` ;
- lime : `#b4ec00`, réservé aux CTA et au badge « Fabriqué en France » ;
- fond : `#fbfdf8`, texte : `#152a1f`, bordures : `#dceee2` ;
- couleurs plaisir en réserve : `$fun-punch` `#ff5d8f`, `$fun-sun` `#ffc93c`, `$fun-sky` `#4cc9f0` ;
- pastilles : `999px` ; cartes : `16px` de rayon et `-4px` au hover ;
- maximum trois boutons par vue sur la landing page, approche mobile-first ;
- breakpoints : `640`, `768`, `1024` et `1280` pixels ;
- typographie : **Plus Jakarta Sans** auto-hébergée (WOFF2, licence OFL), avec Marianne et fallback système ;
- logo : carré arrondi jade, « V » crème et point lime.

## Compiler le CSS du site

```bash
node tools/compile-scss.mjs
```

Le compilateur ne nécessite aucune dépendance npm. Il génère `dist/main.css` à partir de `assets/scss/main.scss`. Il prend en charge les `@use` et `@import` de partiels avec fallback `_name.scss`, les commentaires `//`, les variables et leur interpolation `#{$var}`, les mixins sans arguments, l’imbrication avec `&` et le relevé des `@media` avec le sélecteur parent redéclaré. Les blocs `@font-face` sont également pris en charge.

## Priorités

Voir `BACKLOG.md`. La décision de forge souveraine reste ouverte ; les démarches INPI et les réservations de domaines sont urgentes. Avant une mise en production, il reste à durcir la sécurité, les invitations par email, les sauvegardes et l’app mobile.
