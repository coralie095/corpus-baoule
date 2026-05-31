<?php
/*=========================================================================================
PROJET : PLATEFORME CORPUS BAOULÉ
FICHIER : recover.php
DESCRIPTION
 * point d'entrée api (endpoint) pour la récupération de compte
 * permet à un utilisateur qui a oublié son schéma de réinitialiser son accès
ARCHITECTURE DE SECURITE (en 3 étapes workflow)
 1. verify_phone : vérifie l'existence du compte et l'état de verrouillage
 2. verify_totem : vérifie l'image secrète. Si c'est ok, on génère un recovery token unique
 3. reset_pattern : utilise le token pour autoriser le changement de schéma
MESURES DE PROTECTION
 * limitation à 3 tentatives pour le totem
 * blocage de 30 minutes après échecs répétés
 * le token de récupération ne dure que 5 minutes
DATE : 20/02/2026
========================================================================================= */
ini_set('display_errors', 0);
header('Content-Type: application/json');
header('Access-Control-Allow-Origin: *');
header('Access-Control-Allow-Methods: POST, OPTIONS');
header('Access-Control-Allow-Headers: Content-Type');
if ($_SERVER['REQUEST_METHOD'] === 'OPTIONS') {
    http_response_code(200);
    exit;
}
const MAX_RECOVERY_ATTEMPTS = 3;
const RECOVERY_LOCKOUT_DURATION = 1800;
const SESSION_LIFETIME = 86400;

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
    echo json_encode(['success' => false, 'status' => 'error', 'message' => 'méthode non autorisée']);
    exit;
}

$input = json_decode(file_get_contents('php://input'), true);
if (!$input || !isset($input['action'])) {
    echo json_encode(['success' => false, 'status' => 'error', 'message' => 'une action est requise']);
    exit;
}
$action = $input['action'];
$phone = isset($input['phone']) ? trim($input['phone']) : '';
try {
    $pdo = getDatabaseConnection();

    switch ($action) {
        case 'verify_phone':
            handleVerifyPhone($pdo, $phone);
            break;
        case 'verify_totem':
            $secretImageId = isset($input['secret_image_id']) ? intval($input['secret_image_id']) :
                (isset($input['totem']) ? intval($input['totem']) : 0);
            handleVerifyTotem($pdo, $phone, $secretImageId);
            break;

        case 'reset_pattern':
            $newPattern = isset($input['new_pattern']) ? $input['new_pattern'] :
                (isset($input['pattern']) ? $input['pattern'] : null);
            $recoveryToken = isset($input['recovery_token']) ? $input['recovery_token'] : '';
            handleResetPattern($pdo, $phone, $newPattern, $recoveryToken);
            break;

        default:
            echo json_encode(['success' => false, 'status' => 'error', 'message' => 'action invalide']);
    }
} catch (PDOException $e) {
    error_log("Recovery error: " . $e->getMessage());
    echo json_encode(['success' => false, 'status' => 'error', 'message' => 'erreur technique']);
}

/**
 * vérifie l'existence d'un numéro de téléphone et son statut de verrouillage
 * @param PDO    $pdo   instance de connexion à la base de données
 * @param string $phone numéro de téléphone brut fourni par l'utilisateur
 * @return void
 */
function handleVerifyPhone(PDO $pdo, string $phone): void
{
    if (empty($phone)) {
        echo json_encode(['success' => false, 'status' => 'error', 'message' => 'un numéro de téléphone est requis']);
        return;
    }
    $hashId = hashPhone($phone);

    $stmt = $pdo->prepare("SELECT hash_id, failed_recovery_attempts, recovery_locked_until FROM users WHERE hash_id = ?");
    $stmt->execute([$hashId]);
    $user = $stmt->fetch(PDO::FETCH_ASSOC);
    if (!$user) {
        echo json_encode(['success' => false, 'status' => 'not_found', 'message' => 'le compte n a pas été trouvé']);
        return;
    }

    if (!empty($user['recovery_locked_until'])) {
        $unlockTime = new DateTime($user['recovery_locked_until']);
        $now = new DateTime();
        if ($now < $unlockTime) {
            //le compte est bloqué
            $diff = $unlockTime->diff($now);
            $minutes = $diff->i + 1;
            echo json_encode([
                'success' => false,
                'status' => 'locked',
                'message' => 'la récupération a été verrouillée',
                'locked_minutes' => $minutes
            ]);
            return;
        }
    }
    echo json_encode(['success' => true, 'status' => 'phone_verified', 'message' => 'le téléphone a été vérifié']);
}
/** valide l'image totem de l'utilisateur pour autoriser la récupération
 * gère le verrouillage temporaire en cas de tentatives infructueuses
 * @param PDO    $pdo           instance de connexion à la base de données
 * @param string $phone         numéro de téléphone brut
 * @param int    $secretImageId identifiant de l'image sélectionnée (1-9)
 * @return void
 */
function handleVerifyTotem(PDO $pdo, string $phone, int $secretImageId): void
{
    if (empty($phone)) {
        echo json_encode(['success' => false, 'status' => 'error', 'message' => 'un numéro de téléphone est requis']);
        return;
    }
    $hashId = hashPhone($phone);
    $stmt = $pdo->prepare("SELECT hash_id, secret_image_id, failed_recovery_attempts, recovery_locked_until FROM users WHERE hash_id = ?");
    $stmt->execute([$hashId]);
    $user = $stmt->fetch(PDO::FETCH_ASSOC);
    if (!$user) {
        echo json_encode(['success' => false, 'status' => 'invalid', 'message' => 'l image est incorrecte']);
        return;
    }

    if (!empty($user['recovery_locked_until'])) {
        $unlockTime = new DateTime($user['recovery_locked_until']);
        $now = new DateTime();
        if ($now < $unlockTime) {
            $diff = $unlockTime->diff($now);
            $minutes = $diff->i + 1;
            echo json_encode([
                'success' => false,
                'status' => 'locked',
                'message' => 'le compte a été',
                'locked_minutes' => $minutes
            ]);
            return;
        }
    }

    if (intval($user['secret_image_id']) !== intval($secretImageId)) {
        /* échec : on incrémente le compteur d'erreurs, si on atteint 3 erreurs, on verrouille le compte en bdd*/
        $failedAttempts = intval($user['failed_recovery_attempts'] ?? 0) + 1;
        $maxAttempts = 3;
        if ($failedAttempts >= $maxAttempts) {
            $lockDuration = 30 * 60;
            $lockUntil = date('Y-m-d H:i:s', time() + $lockDuration);
            $stmt = $pdo->prepare("UPDATE users SET failed_recovery_attempts = ?, last_failed_recovery = NOW(), recovery_locked_until = ? WHERE hash_id = ?");
            $stmt->execute([$failedAttempts, $lockUntil, $hashId]);

            echo json_encode([
                'success' => false,
                'status' => 'locked',
                'message' => 'le compte a été verrouillé pour 30 minutes',
                'locked_minutes' => 30
            ]);
        } else {
            $stmt = $pdo->prepare("UPDATE users SET failed_recovery_attempts = ?, last_failed_recovery = NOW() WHERE hash_id = ?");
            $stmt->execute([$failedAttempts, $hashId]);
            echo json_encode([
                'success' => false,
                'status' => 'invalid',
                'message' => 'l image est incorrecte',
                'remaining_attempts' => max(0, $maxAttempts - $failedAttempts)
            ]);
        }
        return;
    }
    $recoveryToken = bin2hex(random_bytes(32));
    $expiresAt = date('Y-m-d H:i:s', time() + 300);
    $stmt = $pdo->prepare("INSERT INTO session_tokens (user_hash_id, token, expires_at) VALUES (?, ?, ?)");
    $stmt->execute([$hashId, 'recovery_' . $recoveryToken, $expiresAt]);
    $stmt = $pdo->prepare("UPDATE users SET failed_recovery_attempts = 0, recovery_locked_until = NULL WHERE hash_id = ?");
    $stmt->execute([$hashId]);
    echo json_encode([
        'success' => true,
        'status' => 'totem_verified',
        'message' => 'l image a été vérifiée',
        'recovery_token' => $recoveryToken
    ]);
}

/** réinitialise le pattern en utilisant un token de récupération valide
 * @param PDO          $pdo           instance de connexion à la base de données
 * @param string       $phone         numéro de téléphone brut
 * @param array|string $newPattern    nouveau schéma
 * @param string       $recoveryToken token temporaire généré lors de la vérification du totem
 * @return void
 */
function handleResetPattern(PDO $pdo, string $phone, $newPattern, string $recoveryToken): void
{
    if (empty($phone) || empty($recoveryToken)) {
        echo json_encode(['success' => false, 'status' => 'error', 'message' => 'des données sont manquantes']);
        return;
    }

    if (is_string($newPattern)) {
        $newPattern = explode(',', trim($newPattern));
    }

    if (!is_array($newPattern)) {
        echo json_encode(['success' => false, 'status' => 'error', 'message' => 'le format est invalide']);
        return;
    }

    $finalPatternArray = array_values(array_map('intval', $newPattern));

    if (count($finalPatternArray) < 5) {
        echo json_encode(['success' => false, 'status' => 'error', 'message' => 'le schéma est trop court']);
        return;
    }

    $patternJson = json_encode($finalPatternArray);
    $hashId = hashPhone($phone);

    $patternHash = hashPattern($patternJson);

    $stmt = $pdo->prepare("SELECT id FROM session_tokens WHERE user_hash_id = ? AND token = ? AND expires_at > NOW()");
    $stmt->execute([$hashId, 'recovery_' . $recoveryToken]);
    $tokenRecord = $stmt->fetch(PDO::FETCH_ASSOC);
    if (!$tokenRecord) {
        echo json_encode(['success' => false, 'status' => 'invalid_token', 'message' => 'la session a expiré']);
        return;
    }

    $stmt = $pdo->prepare("UPDATE users SET pattern_hash = ?, failed_login_attempts = 0, account_locked_until = NULL WHERE hash_id = ?");
    $stmt->execute([$patternHash, $hashId]);

    $pdo->prepare("DELETE FROM session_tokens WHERE id = ?")->execute([$tokenRecord['id']]);

    $token = generateSessionToken();
    $expiresAt = date('Y-m-d H:i:s', time() + SESSION_LIFETIME);
    $stmt = $pdo->prepare("INSERT INTO session_tokens (user_hash_id, token, expires_at) VALUES (?, ?, ?)");
    $stmt->execute([$hashId, $token, $expiresAt]);
    echo json_encode([
        'success' => true,
        'status' => 'success',
        'message' => 'le schéma a été réinitialisé',
        'token' => $token,
        'user_id' => $hashId
    ]);
}
?>