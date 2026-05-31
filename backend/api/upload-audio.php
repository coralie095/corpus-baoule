<?php
/*=========================================================================================
PROJET : PLATEFORME CORPUS BAOULÉ
FICHIER : upload-audio.php

DESCRIPTION : 
 * point d'entrée API pour l'upload des enregistrements audio

ARCHITECTURE TECHNIQUE :
 1. on vérifie le token de session et ke type de fichier 
 2. Envoi primaire et secondaire
    (pérennité des données scientifiques)
 3. enregistrement des métadonnées (durée, thème, hash utilisateur) en bdd

DATE : 20/02/2026
========================================================================================= */
ini_set('display_errors', 0);
error_reporting(E_ALL);

header('Content-Type: application/json');
header('Access-Control-Allow-Origin: *');
header('Access-Control-Allow-Methods: POST, OPTIONS');
header('Access-Control-Allow-Headers: Content-Type, Authorization');

register_shutdown_function(function () {
    $error = error_get_last();
    if ($error && ($error['type'] === E_ERROR || $error['type'] === E_PARSE)) {
        http_response_code(500);
        echo json_encode(['success' => false, 'error' => 'fatal_error', 'message' => $error['message']]);
    }
});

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

if (!is_dir(LOCAL_TEMP_PATH)) {
    mkdir(LOCAL_TEMP_PATH, 0755, true);
}

// FONCTIONS UTILITAIRES
/** envoie une réponse json et arrête le script
 * @param bool $success = état de l'opération
 * @param array $data   = données à renvoyer
 * @param int $httpCode = code HTTP
 */
function sendResponse(bool $success, array $data = [], int $httpCode = 200): void
{
    http_response_code($httpCode);
    echo json_encode(array_merge(['success' => $success], $data));
    exit;
}

/** vérifie si le token de session est valide et pas expiré
 * @param string $token token d'authentification à vérifier
 * @return string|false = hash ID de l'utilisateur ou false
 */
function validateSession(string $token){
    global $pdo;

    $stmt = $pdo->prepare("
        SELECT user_hash_id 
        FROM session_tokens 
        WHERE token = ? AND expires_at > NOW()
    ");
    $stmt->execute([$token]);
    return $stmt->fetchColumn();
}

/** enregistre les métadonnées de l'enregistrement audio dans la base de données
  * @param string $userHashId hash ID unique de l'utilisateur
  * @param string $theme      thème de l'enregistrement
  * @param string $filename   nom du fichier audio généré localement
  * @param float  $duration   durée de l'enregistrement en secondes
  * @param array  $cloudPaths tableau des résultats d'upload contenant les chemins distants
  * @return bool              True si l'insertion en base a réussi, false en cas d'échec
 */
function saveRecordingMetadata(string $userHashId, string $theme, string $filename, float $duration, array $cloudPaths): bool
{
    global $pdo;
    $stmt = $pdo->prepare("
        INSERT INTO recordings 
        (user_hash_id, theme, audio_filename, duration_seconds, primary_cloud_path, backup_cloud_path, created_at) 
        VALUES (?, ?, ?, ?, ?, ?, NOW())
    ");

    return $stmt->execute([
        $userHashId,
        $theme,
        $filename,
        $duration,
        $cloudPaths['primary']['path'] ?? null,
        $cloudPaths['backup']['path'] ?? null
    ]);
}

$pdo = getDatabaseConnection();

if ($_SERVER['REQUEST_METHOD'] !== 'POST') {
    sendResponse(false, ['error' => 'method_not_allowed'], 405);
}

$sessionToken = $_POST['session_token'] ?? $_SERVER['HTTP_AUTHORIZATION'] ?? null;
$theme = $_POST['theme'] ?? null;
$duration = floatval($_POST['duration'] ?? 0);

if (!$sessionToken) {
    sendResponse(false, ['error' => 'missing_session_token'], 401);
}

$userHashId = validateSession($sessionToken);
if (!$userHashId) {
    sendResponse(false, ['error' => 'invalid_or_expired_session'], 401);
}

if (!$theme) {
    sendResponse(false, ['error' => 'missing_theme'], 400);
}

$allowedThemes = ['cuisine', 'histoire', 'arts', 'espaces', 'contes'];
if (!in_array($theme, $allowedThemes)) {
    sendResponse(false, ['error' => 'invalid_theme', 'allowed' => $allowedThemes], 400);
}

$exIndex = $_POST['exercise'] ?? '1';


if (!isset($_FILES['audio']) || $_FILES['audio']['error'] !== UPLOAD_ERR_OK) {
    $uploadErrors = [
        UPLOAD_ERR_INI_SIZE => 'file_too_large_ini',
        UPLOAD_ERR_FORM_SIZE => 'file_too_large_form',
        UPLOAD_ERR_PARTIAL => 'file_partial_upload',
        UPLOAD_ERR_NO_FILE => 'no_file_uploaded',
        UPLOAD_ERR_NO_TMP_DIR => 'server_no_tmp_dir',
        UPLOAD_ERR_CANT_WRITE => 'server_write_error',
    ];
    $errorCode = $_FILES['audio']['error'] ?? UPLOAD_ERR_NO_FILE;
    sendResponse(false, ['error' => $uploadErrors[$errorCode] ?? 'upload_error'], 400);
}
$allowedMimeTypes = [
    'audio/wav',
    'audio/x-wav',
    'audio/wave',
    'audio/mpeg',
    'audio/mp3',
    'audio/mp4',
    'audio/x-m4a',
    'audio/m4a',
    'audio/aac',
    'audio/ogg',
    'audio/webm',
    'audio/flac',
    'audio/x-flac',
    'audio/amr',
    'audio/3gpp',
    'audio/opus',
    'application/octet-stream'
];
$allowedExtensions = ['wav', 'mp3', 'm4a', 'aac', 'ogg', 'webm', 'flac', 'amr', '3gp', 'oga', 'opus', 'wma'];

$uploadedMime = $_FILES['audio']['type'] ?? '';
$uploadedExt = pathinfo($_FILES['audio']['name'], PATHINFO_EXTENSION);

$realMime = '';
if (function_exists('finfo_open')) {
    $finfo = finfo_open(FILEINFO_MIME_TYPE);
    $realMime = finfo_file($finfo, $_FILES['audio']['tmp_name']);
}

$mimeOk = in_array($uploadedMime, $allowedMimeTypes)
    || in_array($realMime, $allowedMimeTypes)
    || (strpos($uploadedMime, 'audio/') === 0)
    || (strpos($realMime, 'audio/') === 0);
$extOk = in_array($uploadedExt, $allowedExtensions);

if (!$mimeOk && !$extOk) {
    sendResponse(false, [
        'error' => 'invalid_audio_format',
        'message' => 'seuls les fichiers audios sont acceptés (WAV, MP3, M4A, AAC, OGG, FLAC, etc.)',
        'detected_mime' => $realMime ?: $uploadedMime,
        'detected_extension' => $uploadedExt
    ], 400);
}

if ($duration < MIN_RECORDING_DURATION) {
    sendResponse(false, [
        'error' => 'recording_too_short',
        'message' => "L'enregistrement est trop court (" . round($duration) . "s). Minimum requis : " . MIN_RECORDING_DURATION . "s.",
        'min_duration' => MIN_RECORDING_DURATION,
        'provided_duration' => $duration
    ], 400);
}
$filename = generateAudioFilename($userHashId, $theme, $exIndex, $uploadedExt);
$localTempFile = LOCAL_TEMP_PATH . $filename;
if (!move_uploaded_file($_FILES['audio']['tmp_name'], $localTempFile)) {
    sendResponse(false, ['error' => 'failed_to_save_temp_file'], 500);
}

$uploadResults = uploadToAllClouds($localTempFile, $filename, $theme);

$anySuccess = $uploadResults['primary']['success'] || $uploadResults['backup']['success'];

if (!$anySuccess) {
    sendResponse(false, [
        'error' => 'cloud_upload_failed',
        'details' => $uploadResults,
        'local_backup' => $filename
    ], 500);
}

try {
    $saved = saveRecordingMetadata($userHashId, $theme, $filename, $duration, $uploadResults);
    if (defined('DELETE_LOCAL_AFTER_UPLOAD') && DELETE_LOCAL_AFTER_UPLOAD && $anySuccess) {
        @unlink($localTempFile);
    }

    if ($saved) {
        sendResponse(true, [
            'message' => 'recording_uploaded',
            'filename' => $filename,
            'theme' => $theme,
            'duration' => $duration,
            'storage' => [
                'primary' => $uploadResults['primary']['success'],
                'backup' => $uploadResults['backup']['success']
            ]
        ]);
    } else {
        sendResponse(false, ['error' => 'database_save_failed'], 500);
    }

} catch (Exception $e) {
    error_log("Global Upload Exception: " . $e->getMessage());
    sendResponse(false, ['error' => 'server_exception', 'message' => $e->getMessage()], 500);
}
