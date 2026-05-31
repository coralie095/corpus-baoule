<?php
/*=========================================================================================
PROJET : PLATEFORME CORPUS BAOULÉ
FICHIER : login.php

DESCRIPTION : 
 * point d'entrée API pour l'authentification des contributeurs
 * ce script vérifie l'identité de l'utilisateur et restaure son historique

ARCHITECTURE TECHNIQUE :
 1. sécurité : on utilise le hachage pour protéger le téléphone et le schéma
 2. système de verrouillage temporaire après 3 échecs
 3. on génère un token pour maintenir la connexion
 4. synchronisation : on calcul en temps réel la progression et des trophées basé sur les fichiers 
 audio présents sur le serveur

DATE : 20/02/2026
========================================================================================= */

header('Content-Type: application/json');
header('Access-Control-Allow-Origin: *');
header('Access-Control-Allow-Methods: POST, OPTIONS');
header('Access-Control-Allow-Headers: Content-Type');

if ($_SERVER['REQUEST_METHOD'] === 'OPTIONS') {
    http_response_code(200);
    exit;
}

if (!file_exists(__DIR__ . '/../config/database.php')) {
    http_response_code(500);
    echo json_encode([
        'success' => false, 
        'error' => 'config_missing',
        'message' => 'Fichiers de configuration manquants (database.php ou cloud.php). Veuillez dupliquer les fichiers .example et les compléter.'
    ]);
    exit;
}

require_once __DIR__ . '/../config/database.php';

if ($_SERVER['REQUEST_METHOD'] !== 'POST') {
    http_response_code(405);
    echo json_encode(['success' => false, 'status' => 'error', 'message' => 'méthode non autorisée']);
    exit;
}

$input = json_decode(file_get_contents('php://input'), true);
$phone = isset($input['phone']) ? trim($input['phone']) : '';
$pattern = isset($input['pattern']) ? $input['pattern'] : null;

if (empty($phone) || empty($pattern)) {
    http_response_code(400);
    echo json_encode(['success' => false, 'status' => 'error', 'message' => 'un numéro de téléphone et un schéma sont requis']);
    exit;
}

if (is_string($pattern)) {
    $pattern = explode(',', $pattern);
}
$pattern = array_values(array_map('intval', $pattern));


try {
    $pdo = getDatabaseConnection();
    $hashId = hashPhone($phone);
    $stmt = $pdo->prepare("
        SELECT hash_id, pattern_hash, failed_login_attempts, 
               last_failed_login, account_locked_until
        FROM users 
        WHERE hash_id = ?
    ");
    $stmt->execute([$hashId]);
    $user = $stmt->fetch();

    if (!$user) {
        http_response_code(401);
        echo json_encode(['success' => false, 'status' => 'error', 'message' => 'identifiants invalides']);
        exit;
    }

    if (isAccountLocked($user, 'login')) {
        $minutes = getRemainingLockoutTime($user, 'login');
        http_response_code(403);
        echo json_encode([
            'success' => false,
            'status' => 'locked',
            'message' => 'le compte a été verrouillé',
            'locked_minutes' => $minutes
        ]);
        exit;
    }

    $patternString = json_encode($pattern);
    $patternHash = hashPattern($patternString);

    if ($patternHash !== $user['pattern_hash']) {
        $failedAttempts = $user['failed_login_attempts'] + 1;
        $lockUntil = null;

        if ($failedAttempts >= MAX_LOGIN_ATTEMPTS) {
            $lockUntil = date('Y-m-d H:i:s', time() + LOGIN_LOCKOUT_DURATION);
        }

        $stmt = $pdo->prepare("
            UPDATE users 
            SET failed_login_attempts = ?,
                last_failed_login = NOW(),
                account_locked_until = ?
            WHERE hash_id = ?
        ");
        $stmt->execute([$failedAttempts, $lockUntil, $user['hash_id']]);

        $remainingAttempts = MAX_LOGIN_ATTEMPTS - $failedAttempts;

        http_response_code(401);
        echo json_encode([
            'success' => false,
            'status' => 'invalid',
            'message' => 'le schéma est invalide',
            'remaining_attempts' => max(0, $remainingAttempts),
            'locked' => $remainingAttempts <= 0
        ]);
        exit;
    }


    $stmt = $pdo->prepare("
        UPDATE users 
        SET failed_login_attempts = 0,
            last_failed_login = NULL,
            account_locked_until = NULL,
            last_login = NOW()
        WHERE hash_id = ?
    ");
    $stmt->execute([$user['hash_id']]);


    $token = generateSessionToken();
    $expiresAt = date('Y-m-d H:i:s', time() + SESSION_LIFETIME);

    $stmt = $pdo->prepare("INSERT INTO session_tokens (user_hash_id, token, expires_at) VALUES (?, ?, ?)");
    $stmt->execute([$user['hash_id'], $token, $expiresAt]);

    $stmt = $pdo->prepare("SELECT theme, audio_filename, duration_seconds FROM recordings WHERE user_hash_id = ?");
    $stmt->execute([$user['hash_id']]);
    $recordings = $stmt->fetchAll(PDO::FETCH_ASSOC);

    $progress = [];
    $totalTime = 0;
    $totalUploads = count($recordings);

    foreach ($recordings as $rec) {
        $theme = $rec['theme'];
        $filename = $rec['audio_filename'];
        $totalTime += intval($rec['duration_seconds']);

        if (!isset($progress[$theme])) {
            $progress[$theme] = [];
        }

        if (preg_match('/_ex(\d+)_/', $filename, $matches)) {
            $exNum = intval($matches[1]);
            if (!in_array($exNum, $progress[$theme])) {
                $progress[$theme][] = $exNum;
            }
        } else {
            
            if (!in_array(1, $progress[$theme]))
                $progress[$theme][] = 1;
        }
    }
    
    $trophies = ['bienvenue'];  

    
    foreach ($progress as $theme => $doneExs) {
        
        if (in_array(5, $doneExs)) {
            $trophies[] = $theme;
        }
    }

    
    echo json_encode([
        'success' => true,
        'status' => 'success',
        'message' => 'bienvenue',
        'token' => $token,
        'user_id' => $user['hash_id'],
        'restored_progress' => $progress,
        'restored_trophies' => $trophies,
        'restored_stats' => [
            'time' => $totalTime,
            'count' => $totalUploads
        ]
    ]);
    ;

} catch (PDOException $e) {
    
    error_log("erreur de login : " . $e->getMessage());
    http_response_code(500);
    echo json_encode(['success' => false, 'status' => 'error', 'message' => 'erreur de connexion']);
}
