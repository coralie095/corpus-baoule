<?php
/*=========================================================================================
PROJET : PLATEFORME CORPUS BAOULÉ
FICHIER : report-audio.php

DESCRIPTION : 
 * point d'entrée API pour le signalement de contenus audio
 * permet aux utilisateurs de signaler une consigne ou un enregistrement

ARCHITECTURE TECHNIQUE :
 * fonctionne pour les utilisateurs connectés (via token) et les visiteurs anonymes 
 * enregistre la source de l'audio et l'écran sur lequel l'utilisateur se trouvait pour faciliter la modération technique
 * alimente la table audio_reports pour un suivi par l'administrateur

DATE : 20/02/2026
========================================================================================= */

header('Content-Type: application/json');
header('Access-Control-Allow-Origin: *');
header('Access-Control-Allow-Methods: POST, OPTIONS');
header('Access-Control-Allow-Headers: Content-Type, Authorization');

if ($_SERVER['REQUEST_METHOD'] === 'OPTIONS') {
    http_response_code(200);
    exit;
}

if (!file_exists(__DIR__ . '/../config/database.php')) {
    http_response_code(500);
    echo json_encode([
        'success' => false, 
        'status' => 'error', 
        'message' => 'Fichier de configuration database.php manquant. Veuillez dupliquer database.php.example.'
    ]);
    exit;
}

require_once __DIR__ . '/../config/database.php';

$input = json_decode(file_get_contents('php://input'), true);

$sessionToken = $input['session_token'] ?? null;
$audioSource = $input['audio_source'] ?? 'inconnu'; //nom du fichier audio écouté
$screen = $input['screen'] ?? 'inconnu';            // ID de l'écran

$userHashId = null;
if ($sessionToken) {
    try {
        $pdo = getDatabaseConnection();
        $stmt = $pdo->prepare("SELECT user_hash_id FROM session_tokens WHERE token = ? AND expires_at > NOW()");
        $stmt->execute([$sessionToken]);
        $userHashId = $stmt->fetchColumn();
    } catch (Exception $e) {
    }
}

try {
    $pdo = getDatabaseConnection();
    $stmt = $pdo->prepare("
        INSERT INTO audio_reports (user_hash_id, audio_source, screen_context, created_at)
        VALUES (?, ?, ?, NOW())
    ");
    $stmt->execute([$userHashId, $audioSource, $screen]);

    echo json_encode(['success' => true]);
} catch (Exception $e) {
    echo json_encode(['success' => false, 'error' => $e->getMessage()]);
}
?>