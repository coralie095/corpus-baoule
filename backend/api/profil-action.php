<?php
/*=========================================================================================
PROJET : PLATEFORME CORPUS BAOULÉ
FICHIER : profil-action.php

DESCRIPTION : 
 * point d'entrée API pour la gestion de la suppression des données
 * permet de supprimer soit uniquement les enregistrements, soit le compte complet

CONFORMITE RGPD :
 * ce script implémente le droit à l'effacement 
 * l'utilisateur peut retirer son consentement et supprimer ses traces de manière autonome et instantanée

ARCHITECTURE TECHNIQUE :
 * validation du token de session avant toute action destructive
 * on essaye de supprimer des fichiers sur les clouds via WebDAV
 * on supprime des entrées en bdd (MySQL)
 * utilisation de blocs try/catch et masquage des erreurs HTML pour garantir une réponse json pure au frontend

DATE : 20/02/2026
========================================================================================= */// désactivation de l'affichage des erreurs html pour éviter de casser le json du frontend
ini_set('display_errors', 0);
error_reporting(E_ALL);
register_shutdown_function(function () {
    $error = error_get_last();
    if ($error && ($error['type'] === E_ERROR || $error['type'] === E_PARSE || $error['type'] === E_COMPILE_ERROR)) {
        http_response_code(500);
        header('Content-Type: application/json');
        echo json_encode([
            'success' => false,
            'error' => 'fatal_error',
            'message' => 'erreur critique de serveur: ' . $error['message']
        ]);
        exit;
    }
});

header('Content-Type: application/json');
header('Access-Control-Allow-Origin: *');
header('Access-Control-Allow-Methods: POST, OPTIONS');
header('Access-Control-Allow-Headers: Content-Type, Authorization');

if ($_SERVER['REQUEST_METHOD'] === 'OPTIONS') {
    http_response_code(200);
    exit;
}

if (!file_exists(__DIR__ . '/../config/database.php') || !file_exists(__DIR__ . '/../config/cloud.php')) {
    http_response_code(500);
    echo json_encode([
        'success' => false, 
        'error' => 'config_missing',
        'message' => 'Fichiers de configuration manquants (database.php ou cloud.php). Veuillez dupliquer les fichiers .example et les compléter.'
    ]);
    exit;
}

require_once __DIR__ . '/../config/database.php';
require_once __DIR__ . '/../config/cloud.php';
require_once __DIR__ . '/../lib/WebDAVClient.php';

if ($_SERVER['REQUEST_METHOD'] !== 'POST') {
    http_response_code(405);
    echo json_encode(['success' => false, 'error' => 'method_not_allowed']);
    exit;
}

$input = json_decode(file_get_contents('php://input'), true);
$sessionToken = $input['session_token'] ?? '';
$action = $input['action'] ?? 'delete_all';

if (empty($sessionToken)) {
    http_response_code(401);
    echo json_encode(['success' => false, 'error' => 'missing_session_token']);
    exit;
}

try {
    $pdo = getDatabaseConnection();

    $stmt = $pdo->prepare("SELECT user_hash_id FROM session_tokens WHERE token = ? AND expires_at > NOW()");
    $stmt->execute([$sessionToken]);
    $userHashId = $stmt->fetchColumn();

    if (!$userHashId) {
        http_response_code(401);
        echo json_encode(['success' => false, 'error' => 'invalid_or_expired_session']);
        exit;
    }
    $stmt = $pdo->prepare("SELECT id, audio_filename, theme, primary_cloud_path, backup_cloud_path FROM recordings WHERE user_hash_id = ?");
    $stmt->execute([$userHashId]);
    $recordings = $stmt->fetchAll(PDO::FETCH_ASSOC);

    $cloudErrors = [];

    foreach ($recordings as $rec) {
        try {
            if (!empty($rec['primary_cloud_path'])) {
                $client = createPrimaryClient();
                if (!$client->deleteFile($rec['primary_cloud_path'])) {
                    $cloudErrors[] = 'primary_fail:' . $rec['audio_filename'];
                }
            }
        } catch (Throwable $e) {
            $cloudErrors[] = 'primary_error:' . $e->getMessage();
        }
        try {
            if (!empty($rec['backup_cloud_path'])) {
                $client = createBackupClient();
                if (!$client->deleteFile($rec['backup_cloud_path'])) {
                    $cloudErrors[] = 'backup_fail:' . $rec['audio_filename'];
                }
            }
        } catch (Throwable $e) {
            $cloudErrors[] = 'backup_error:' . $e->getMessage();
        }
    }


    $stmt = $pdo->prepare("DELETE FROM recordings WHERE user_hash_id = ?");
    $stmt->execute([$userHashId]);
    $deletedRecordings = $stmt->rowCount();

    if ($action === 'delete_all') {
        $stmt = $pdo->prepare("DELETE FROM session_tokens WHERE user_hash_id = ?");
        $stmt->execute([$userHashId]);

        $stmt = $pdo->prepare("DELETE FROM users WHERE hash_id = ?");
        $stmt->execute([$userHashId]);
    }

    echo json_encode([
        'success' => true,
        'action' => $action,
        'deleted_recordings' => $deletedRecordings,
        'cloud_warnings' => $cloudErrors    ]);

} catch (Throwable $e) {
    error_log("Suppression de compte erreur critique : " . $e->getMessage());
    http_response_code(500);
    echo json_encode(['success' => false, 'error' => 'server_error', 'message' => $e->getMessage()]);
}