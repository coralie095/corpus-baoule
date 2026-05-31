<?php
/*=========================================================================================
PROJET : PLATEFORME CORPUS BAOULÉ
FICHIER : cloud.php

DESCRIPTION
 * fichier de configuration et factory pour la gestion du stockage cloud
 * gère la connexion aux serveurs de stockage via le protocole WebDAV

ARCHITECTURE
1. stockage primaire : archivage pérenne pour la recherche.
2. stockage secondaire : sauvegarde de sécurité

ROBUSTESSE :
 * implémente un mécanisme de retry en cas de micro-coupure réseau lors de l'upload des fichiers audio

DATE : 20/02/2026
========================================================================================= */

// MODÈLE DE CONFIGURATION CLOUD
if (!class_exists('WebDAVClient')) {
    $webdavPath = __DIR__ . '/../lib/WebDAVClient.php';
    if (file_exists($webdavPath)) { require_once $webdavPath; }
}

define('PRIMARY_WEBDAV_URL', '');
define('PRIMARY_USERNAME', 'votre_identifiant');
define('PRIMARY_PASSWORD', 'votre_mot_de_passe');
define('PRIMARY_BASE_PATH', '');

define('BACKUP_WEBDAV_URL', '');
define('BACKUP_USERNAME', 'votre_identifiant_backup');
define('BACKUP_PASSWORD', 'votre_mot_de_passe_application_backup');
define('BACKUP_BASE_PATH', 'votre_chemin_cloud/');

define('AUDIO_FORMAT', 'wav');
define('AUDIO_SAMPLE_RATE', 16000);
define('AUDIO_CHANNELS', 1);
define('MIN_RECORDING_DURATION', 60);
define('MAX_RECORDING_DURATION', 240);
define('FILENAME_PATTERN', '%s_%s_ex%d_%s.wav');
define('LOCAL_TEMP_PATH', __DIR__ . '/../../temp/audios');

define('UPLOAD_TO_PRIMARY', true);    
define('UPLOAD_TO_BACKUP', true);        
define('DELETE_LOCAL_AFTER_UPLOAD', true);

define('WEBDAV_TIMEOUT', 120);         
define('WEBDAV_RETRY_ATTEMPTS', 3);    
define('WEBDAV_SSL_VERIFY', true);     

if (!function_exists('getPrimaryPath')) {
/** génère le chemin d'accès complet pour le stockage primaire.
  * @param string $filename nom du fichier audio
  * @return string chemin complet
*/
    function getPrimaryPath(string $filename): string
    {
        return PRIMARY_WEBDAV_URL . ltrim(PRIMARY_BASE_PATH, '/') . $filename;
    }
}

if (!function_exists('getBackupPath')) {
    /** génère le chemin d'accès complet pour le stockage de sauvegarde.
     * @param string $filename nom du fichier audio
     * @return string chemin complet pour le cloud de backup
     */
    function getBackupPath(string $filename): string
    {
   
        return BACKUP_WEBDAV_URL . BACKUP_USER_ID . BACKUP_BASE_PATH . $filename;
    }
}

/** * génère un nom de fichier standardisé, sécurisé et anonymisé.
 * @param string     $hashId identifiant chiffré de l'utilisateur
 * @param string     $theme    thème de l'exercice
 * @param string|int $exIndex  numéro de l'exercice (défaut: '1')
 * @param string     $originalExtension extension d'origine du fichier (défaut: 'wav')
 * @return string              nom de fichier final prêt pour le stockage
 */
function generateAudioFilename(string $hashId, string $theme, $exIndex = '1', string $originalExtension = 'wav'): string
{
    $timestamp = date('Ymd_His');
    $shortHash = substr($hashId, 0, 12);
    $safeTheme = preg_replace('/[^a-zA-Z0-9_-]/', '', $theme);
    $safeEx = intval($exIndex);

    $ext = preg_replace('/[^a-z0-9]/i', '', $originalExtension);

    if (strlen($ext) < 2 || strlen($ext) > 4) {
        $ext = 'wav';
    }

    return sprintf(FILENAME_PATTERN, $shortHash, $safeTheme, $safeEx, $timestamp, $ext);
}

if (!function_exists('createPrimaryClient')) {
    /** crée et retourne une instance du client WebDAV pour le stockage primaire
     * @return WebDAVClient L'instance configurée du client WebDAV
    */
    function createPrimaryClient(): WebDAVClient
    {
        return new WebDAVClient(
            PRIMARY_WEBDAV_URL,
            PRIMARY_USERNAME,
            PRIMARY_PASSWORD,
            WEBDAV_SSL_VERIFY
        );
    }
}

if (!function_exists('createBackupClient')) {
    /** crée et retourne une instance du client WebDAV pour le stockage de sauvegarde
     * @return WebDAVClient instance configurée du client WebDAV de backup
     */
    function createBackupClient(): WebDAVClient
    {
        $baseUrl = rtrim(BACKUP_WEBDAV_URL, '/') . '/' . BACKUP_USER_ID . '/';
        return new WebDAVClient(
            $baseUrl,
            BACKUP_USERNAME,
            BACKUP_PASSWORD,
            WEBDAV_SSL_VERIFY
        );
    }
}

/** on tente d'envoyer le fichier sur tous les clouds configurés
 * @param string $localPath     - chemin du fichier temporaire sur le serveur
 * @param string $filename      - nom final du fichier
 * @param string $theme         - classe le fichier dans un sous-dossier
 * @return array                - statut succès/échec pour chaque cloud
 */
if (!function_exists('uploadToAllClouds')) {
    /** tente d'envoyer le fichier sur tous les clouds configurés
     * @param string $localPath chemin du fichier temporaire sur le serveur local
     * @param string $filename    nom final du fichier à sauvegarder
     * @param string $theme       thème (utilisé pour classer le fichier dans un sous-dossier)
     * @return array              tableau contenant le statut (succès/échec) pour chaque cloud
     */
    function uploadToAllClouds(string $localPath, string $filename, string $theme = 'general'): array
    {
        $results = [
            'primary' => ['success' => false, 'error' => null, 'path' => null],
            'backup' => ['success' => false, 'error' => null, 'path' => null]
        ];
   
        if (UPLOAD_TO_PRIMARY) {
            $client = createPrimaryClient();
            $remotePath = PRIMARY_BASE_PATH . $theme . '/' . $filename;
            $client->createDirectory(PRIMARY_BASE_PATH);
            $client->createDirectory(PRIMARY_BASE_PATH . $theme);
            for ($i = 0; $i < WEBDAV_RETRY_ATTEMPTS; $i++) {
                if ($client->uploadFile($localPath, $remotePath)) {
                    $results['primary']['success'] = true;
                    $results['primary']['path'] = $remotePath;
                    break;
                }
                sleep(1);
            }
            if (!$results['primary']['success']) {
                $results['primary']['error'] = $client->getLastError();
            }
        }

   
        if (UPLOAD_TO_BACKUP && !empty(BACKUP_USERNAME)) {
            $client = createBackupClient();
            $remotePath = BACKUP_BASE_PATH . $theme . '/' . $filename;

            $client->createDirectory(BACKUP_BASE_PATH);
            $client->createDirectory(BACKUP_BASE_PATH . $theme);

            for ($i = 0; $i < WEBDAV_RETRY_ATTEMPTS; $i++) {
                if ($client->uploadFile($localPath, $remotePath)) {
                    $results['backup']['success'] = true;
                    $results['backup']['path'] = $remotePath;
                    break;
                }
                sleep(1);
            }
            if (!$results['backup']['success']) {
                $results['backup']['error'] = $client->getLastError();
            }
        }
        return $results;
    }
}
?>