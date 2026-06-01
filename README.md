# Plateforme contributive de collecte du corpus oral Baoulé

![HTML5](https://img.shields.io/badge/html5-%23E34F26.svg?style=for-the-badge&logo=html5&logoColor=white)
![CSS3](https://img.shields.io/badge/css3-%231572B6.svg?style=for-the-badge&logo=css3&logoColor=white)
![JavaScript](https://img.shields.io/badge/javascript-%23323330.svg?style=for-the-badge&logo=javascript&logoColor=%23F7DF1E)
![PHP](https://img.shields.io/badge/php-%23777BB4.svg?style=for-the-badge&logo=php&logoColor=white)
![MariaDB](https://img.shields.io/badge/MariaDB-003545?style=for-the-badge&logo=mariadb&logoColor=white)

> **Projet de Master 2** > Création d'une Single Page Application (SPA) participative qui vise à constituer un corpus oral en langue Baoulé. L'application se distingue par une approche **"zéro texte"** pour garantir l'accessibilité aux locuteurs non lecteurs, tout en assurant une collecte de données scientifiquement pérenne.

---

## Contexte

L'enjeu principal de ce projet est de permettre la collecte de données audio de manière intuitive et sécurisée, depuis des appareils mobiles potentiellement soumis à des connexions instables. L'application respecte rigoureusement les normes RGPD (pseudonymisation dès la saisie) et intègre un système de synchronisation cloud redondant.

## Fonctionnalités clés

* **Interface 100% "zéro texte" :** navigation guidée exclusivement par des consignes vocales et des iconographies culturelles (FontAwesome 6).
* **Authentification innovante et anonyme :** 
  * Inscription via le numéro de téléphone (haché côté serveur, jamais stocké en clair).
  * Connexion sécurisée par schéma tactile (pattern pock).
  * Système de récupération de compte (schéma oublié) basé sur des images totems secrètes.
* **Moteur d'enregistrement hybride :** 
  * Capture audio in-browser fluide via l'API `MediaRecorder`.
  * Système de repli automatique (fallback d'upload manuel) si HTTPS ou le microphone n'est pas disponible.
* **Gamification :** progression structurée par thèmes (cuisine, histoire, arts, espaces, contes) avec déblocage d'exercices et de trophées pour encourager la contribution.
* **Modération participative :** fonctionnalité de signalement des audios problématiques intégrée à l'UI.


## Note sur la confidentialité des données
Pour garantir une protection maximale des données personnelles et respecter le droit à l'image vocale :

- **suppression des ressources audio :** tous les enregistrements vocaux originaux ont été supprimés du dépôt. 

- **compatibilité :** l'application est prête à être utilisée avec de nouveaux fichiers audio. Il vous suffit de déposer vos propres fichiers `.wav` dans le dossier `assets/audios/` en respectant la nomenclature attendue par le code (voir le fichier `cloud.php` pour la structure des noms).

## Architecture de stockage

L'architecture prévoit une redondance des données pour garantir la pérennité scientifique du corpus. Les fichiers audio ne sont pas conservés sur le serveur web, mais envoyés en temps réel via le protocole **WebDAV** :
- **Serveur cloud principal** : dédié à l'archivage scientifique de référence.
- **Serveur cloud de sauvegarde** : miroir de sécurité (type Nextcloud).

*L'envoi se fait par flux de données (stream) pour ne pas saturer la RAM du serveur web.*

## Sécurité et conformité RGPD

* **API stateless :** authentification par Token de session, pas de variables `$_SESSION` PHP classiques.
* **Pseudonymisation :** les clés primaires en base de données sont générées par un hachage SHA-256 (avec sel de sécurité) des numéros de téléphone.
* **Protection anti brute force :** verrouillage temporaire des comptes après 3 tentatives de connexion ou de récupération échouées.
* **Droit à l'oubli :** interface dédiée permettant à l'utilisateur de supprimer définitivement ses enregistrements audio ou l'intégralité de son compte et de ses traces.

## Guide de déploiement

### Prérequis
- Serveur LAMP (Linux, Apache, MariaDB/MySQL, PHP 7.2+)
- Protocole HTTPS obligatoire pour autoriser l'accès au microphone par les navigateurs web.

### Installation locale ou serveur

1. **Cloner le projet :**
   ```bash
   git clone https://github.com/coralie095/corpus-baoule.git
   ```

2. **Base de données :**
   * Créez une base de données MySQL/MariaDB.
   * Importez la structure depuis le fichier `sql/schema.sql`.

3. **Configuration backend :**
   * Dans le dossier `backend/config/`, dupliquez les fichiers d'exemple :
     * Renommez `database_example.php` en `database.php` et renseignez vos identifiants SQL. 
       * /!\ N'oubliez pas de modifier la constante `SECURITY_SALT`.
     * Renommez `cloud_example.php` en `cloud.php` et renseignez les identifiants WebDAV de vos serveurs de stockage (vous pouvez désactiver l'upload distant dans ce fichier pour les tests locaux).

4. **Droits d'accès :**
   * Assurez-vous que le dossier `temp/` a les droits d'écriture nécessaires pour que PHP puisse y stocker brièvement les audios avant leur transfert cloud.

## Structure du projet

```text
📁 /
├── index.html                 # point d'entrée de la Single Page Application
├── main.js                    # logique Vanilla JS (Routage, UI, MediaRecorder)
├── auth-manager.js            # gestionnaire des requêtes API d'authentification
├── pattern-lock.js            # composant canvas interactif pour le schéma de connexion
├── style.css                  # styles (approche mobile first, CSS variables)
├── 📁 assets/                 # médias (audios de guidage, images totems, vidéo tuto)
├── 📁 backend/
│   ├── 📁 api/                # endpoints de l'API REST (login, register, upload...)
│   ├── 📁 config/             # fichiers de configuration (BDD, cloud)
│   └── 📁 lib/                # classes utilitaires (WebDAVClient.php)
└── 📁 sql/
    └── schema.sql             # schéma de la base de données
```

## Équipe

Ce projet a été réalisé dans le cadre du Master 2 à l'université de Grenoble Alpes en collaboration par :

- [Coralie](https://github.com/coralie095)
- [Eloise](https://github.com/Elo-hg)
- [Sorin](https://github.com/thortle)
