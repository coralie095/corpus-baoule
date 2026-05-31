<?php
/*=========================================================================================
PROJET : PLATEFORME CORPUS BAOULÉ
FICHIER : register.php
DESCRIPTION : 
 * point d'entrée API pour l'inscription des nouveaux contributeurs
 * gère la création du profil utilisateur anonymisé et l'ouverture de session
ARCHITECTURE TECHNIQUE :
 1. pseudonymysation : le numéro de téléphone est immédiatement transformé en hash SHA-256 
 2. le pattern est converti en json puis haché avec un sel via la fonction hashPattern()
 3. attribution d'un totem pour la récupération
 4. génération d'un token de session après inscription pour fluidifier l'expérience utilisateur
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
if ($_SERVER['REQUEST_METHOD'] !== 'POST') {
    http_response_code(405);
    echo json_encode(['success' => false, 'status' => 'error', 'message' => 'méthode non autorisée']);
    exit;
}

$input = json_decode(file_get_contents('php://input'), true);
if (!$input) {
    http_response_code(400);
    echo json_encode(['success' => false, 'status' => 'error', 'message' => 'pas de données']);
    exit;
}
$phone = isset($input['phone']) ? trim($input['phone']) : '';
$pattern = isset($input['pattern']) ? $input['pattern'] : null;
$secretImageId = isset($input['totem']) ? intval($input['totem']) : (isset($input['secret_image_id']) ? intval($input['secret_image_id']) : 0);
$location = isset($input['zone']) ? trim($input['zone']) : (isset($input['location']) ? trim($input['location']) : '');
$ageRange = isset($input['age']) ? trim($input['age']) : (isset($input['age_range']) ? trim($input['age_range']) : '');
$jobSituation = isset($input['csp']) ? trim($input['csp']) : (isset($input['job_situation']) ? trim($input['job_situation']) : '');

if (empty($phone)) {
    http_response_code(400);
    echo json_encode(['success' => false, 'status' => 'error', 'message' => 'un numéro de téléphone est requis']);
    exit;
}
if (empty($pattern)) {
    http_response_code(400);
    echo json_encode(['success' => false, 'status' => 'error', 'message' => 'un schéma est requis']);
    exit;
}
if (is_string($pattern)) {
    $pattern = explode(',', $pattern);
}
$pattern = array_values(array_map('intval', $pattern));

if (!is_array($pattern) || count($pattern) < 5) {
    http_response_code(400);
    echo json_encode(['success' => false, 'status' => 'error', 'message' => 'le schéma doit contenir au moins 4 points']);
    exit;
}

if ($secretImageId < 1 || $secretImageId > 9) {
    http_response_code(400);
    echo json_encode(['success' => false, 'status' => 'error', 'message' => 'l image totem est invalide']);
    exit;
}

if (strlen($location) > 100 || strlen($ageRange) > 50 || strlen($jobSituation) > 100) {
    http_response_code(400);
    echo json_encode(['success' => false, 'status' => 'error', 'message' => 'la valeur de champ trop longue']);
    exit;
}
try {
    $pdo = getDatabaseConnection();
    
    $hashId = hashPhone($phone);
    $stmt = $pdo->prepare("SELECT hash_id FROM users WHERE hash_id = ?");
    $stmt->execute([$hashId]);
    if ($stmt->fetch()) {
        http_response_code(200);
        echo json_encode([
            'success' => true,
            'status' => 'exists',
            'message' => 'utilisateur déjà inscrit'
        ]);
        exit;
    }
    
    $patternString = json_encode($pattern);
    $patternHash = hashPattern($patternString);
    
    $stmt = $pdo->prepare("
        INSERT INTO users (
            hash_id, secret_image_id, pattern_hash,
            location, age_range, job_situation, gamification_level
        ) VALUES (?, ?, ?, ?, ?, ?, 1)
    ");
    $stmt->execute([
        $hashId,
        $secretImageId,
        $patternHash,
        $location,
        $ageRange,
        $jobSituation
    ]);
    
    $token = generateSessionToken();
    $expiresAt = date('Y-m-d H:i:s', time() + SESSION_LIFETIME);
    $stmt = $pdo->prepare("
        INSERT INTO session_tokens (user_hash_id, token, expires_at)
        VALUES (?, ?, ?)
    ");
    $stmt->execute([$hashId, $token, $expiresAt]);
    
    echo json_encode([
        'success' => true,
        'status' => 'success',
        'message' => 'utilisateur inscrit !',
        'token' => $token,
        'user_id' => $hashId,
        'auto_login' => true
    ]);
} catch (PDOException $e) {
    error_log("Registration error: " . $e->getMessage());
    
    if ($e->getCode() == 23000) {
        http_response_code(200);
        echo json_encode([
            'success' => true,
            'status' => 'exists',
            'message' => 'utilisateur déjà inscrit'
        ]);
    } else {
        http_response_code(500);
        echo json_encode(['success' => false, 'status' => 'error', 'message' => 'erreur inscription']);
    }
}
?>