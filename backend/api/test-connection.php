<?php
/*=========================================================================================
PROJET : PLATEFORME CORPUS BAOULÉ
FICHIER : test-connection.php

DESCRIPTION : 
 * script utilitaire de diagnostic pour vérifier la connectivité de l'infrastructure

Il teste :
 1. la liaison WebDAV avec le cloud principal
 2. la liaison WebDAV avec le backup
 3. la connexion à la base de données locale MySQL. 

DATE : 20/02/2026
========================================================================================= */
require_once __DIR__ . '/../config/cloud.php';

echo "=========================================== \n";
echo "  Commandit - Cloud Connection Test \n";
echo "=========================================== \n\n";

echo "1. Primary \n";
echo "   URL: " . PRIMARY_WEBDAV_URL . "\n";
echo "   User: " . PRIMARY_USERNAME . "\n";

$primaryClient = createPrimaryClient();
$primaryResult = $primaryClient->testConnection();

if ($primaryResult) {
    echo "   [OK] connecion ok \n";
    echo "   Création de la structure de répertoires de base \n";
    if ($primaryClient->createDirectory(PRIMARY_BASE_PATH)) {
        echo "   [OK] Répertoire de base prêt : " . PRIMARY_BASE_PATH . "\n";
    } else {
        echo "   [ATTENTION] Création du répertoire " . $primaryClient->getLastError() . "\n";
    }
} else {
    echo "   [ECHEC] Connexion échouée : " . $primaryClient->getLastError() . "\n";
}

echo "\n";

echo "2. Test du Backup...\n";
echo "   URL: " . BACKUP_WEBDAV_URL . "\n";

if (empty(BACKUP_USERNAME) || empty(BACKUP_PASSWORD)) {
    echo "   [PASSE] Ignoré : identifiants du Backup non configurés\n";
    echo "   Merci de modifier backend/config/cloud.php et d’ajouter :\n";
    echo "   - BACKUP_USERNAME\n";
    echo "   - BACKUP_PASSWORD (utiliser un mot de passe d’application depuis les réglages Nextcloud)\n";
} else {
    echo "   Utilisateur : " . BACKUP_USERNAME . "\n";

    $backupClient = createBackupClient();
    $backupResult = $backupClient->testConnection();

    if ($backupResult) {
        echo "   [OK] Connexion réussie !\n";

        echo "   Création de la structure de répertoires de base...\n";
        if ($backupClient->createDirectory(BACKUP_BASE_PATH)) {
            echo "   [OK] Répertoire de base prêt : " . BACKUP_BASE_PATH . "\n";
        } else {
            echo "   [ATTENTION] Création du répertoire : " . $backupClient->getLastError() . "\n";
        }
    } else {
        echo "   [ECHEC] Connexion échouée : " . $backupClient->getLastError() . "\n";
    }
}

echo "\n";
echo "3. Test de connexion à la base de données...\n";

try {
    require_once __DIR__ . '/../config/database.php';
    $pdo = getDatabaseConnection();
    $stmt = $pdo->query("SELECT 1");
    echo "   [OK] Connexion à la base de données réussie !\n";
    echo "   Host: " . DB_HOST . "\n";
    echo "   Database: " . DB_NAME . "\n";

} catch (Exception $e) {
    echo "   [ECHEC] Connexion à la base de données échouée : " . $e->getMessage() . "\n";
    echo "   Note : la base de données n’est peut-être pas encore configurée. Mettez à jour backend/config/database.php\n";
}
echo "\n";
echo "===================================\n===================================\n===================================\n";
echo "  Configuration Summary\n";
echo "===================================\n";
echo "Paramètres audio :\n";
echo "  - Format : " . AUDIO_FORMAT . "\n";
echo "  - Fréquence d’échantillonnage : " . AUDIO_SAMPLE_RATE . " Hz\n";
echo "  - Canaux : " . (AUDIO_CHANNELS == 1 ? 'Mono' : 'Stéréo') . "\n";
echo "  - Durée min. : " . MIN_RECORDING_DURATION . " s (" . (MIN_RECORDING_DURATION / 60) . " min)\n";
echo "  - Durée max. : " . MAX_RECORDING_DURATION . " s (" . (MAX_RECORDING_DURATION / 60) . " min)\n";

echo "\n Paramètres d’envoi :\n";
echo "  - Envoi vers Primary cloud : " . (UPLOAD_TO_PRIMARY ? 'Oui' : 'Non') . "\n";
echo "  - Envoi vers Backup : " . (UPLOAD_TO_BACKUP ? 'Oui' : 'Non') . "\n";
echo "  - Suppression locale après envoi : " . (DELETE_LOCAL_AFTER_UPLOAD ? 'Oui' : 'Non') . "\n";
echo "\n";