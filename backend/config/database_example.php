<?php
// MODÈLE DE CONFIGURATION : à renommer en database.php et à compléter localement
define('DB_HOST', 'localhost');
define('DB_NAME', 'votre_nom_bdd');
define('DB_USER', 'votre_utilisateur');
define('DB_PASS', 'votre_mot_de_passe');
define('DB_CHARSET', 'utf8mb4');

// CHANGEZ ABSOLUMENT CETTE VALEUR EN PRODUCTION
define('SECURITY_SALT', 'remplacez_ici');

define('SESSION_LIFETIME', 86400);
define('MAX_LOGIN_ATTEMPTS', 3);
define('LOGIN_LOCKOUT_DURATION', 1800);
define('MAX_RECOVERY_ATTEMPTS', 3);
define('RECOVERY_LOCKOUT_DURATION', 1800);


if (!function_exists('getDatabaseConnection')) {
    /** crée et retourne une instance PDO pour la connexion à la base de données
     * @return PDO instance de la connexion à la base de données
    */
    function getDatabaseConnection(): PDO
    {
        static $pdo = null;
        if ($pdo === null) {
            try {
                $dsn = "mysql:host=" . DB_HOST . ";dbname=" . DB_NAME . ";charset=" . DB_CHARSET;
                $options = [
                    PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION,        
                    PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC,   
                    PDO::ATTR_EMULATE_PREPARES => false,                
                ];
                $pdo = new PDO($dsn, DB_USER, DB_PASS, $options);
            } catch (PDOException $e) {
                error_log("Database connection failed: " . $e->getMessage());
                http_response_code(500);
                echo json_encode(['success' => false, 'status' => 'error', 'message' => 'erreur de connexion bdd']);
                exit;
            }
        }
        return $pdo;
    }
}
if (!function_exists('normalizePhone')) {
    /** normalise un numéro de téléphone en supprimant les caractères inutiles
     * @param string $phone numéro de téléphone brut
     * @return string numéro formaté contenant uniquement des chiffres (et potentiellement un +)
     */
    function normalizePhone(string $phone): string
    {
        $normalized = preg_replace('/[^0-9+]/', '', $phone);
        $hasPlus = (strpos($normalized, '+') === 0);
        $normalized = preg_replace('/\+/', '', $normalized);
        if ($hasPlus) {
            $normalized = '+' . $normalized;
        }
        return $normalized;
    }
}

/** pseudonymisation = hachage du téléphone : on protège l'identité du contributeur 
 * conformément au consentement RGPD */
if (!function_exists('hashPhone')) {
    /** pseudonymisation : hache le numéro de téléphone pour protéger l'identité
     * @param string $phone numéro de téléphone brut
     * @return string empreinte (hash) SHA-256 du numéro
     */
    function hashPhone(string $phone): string
    {
        $normalized = normalizePhone($phone);
        return hash('sha256', $normalized . SECURITY_SALT);
    }
}

if (!function_exists('hashPattern')) {
    /** hache le pattern de l'utilisateur
     * @param string $pattern représentation en chaîne de caractères du schéma
     * @return string empreinte (hash) SHA-256 du schéma
     */
    function hashPattern(string $pattern): string
    {
        return hash('sha256', $pattern . SECURITY_SALT);
    }
}

if (!function_exists('generateSessionToken')) {
    /** génère un token de session sécurisé
    * @return string token hexadécimal aléatoire
     */
    function generateSessionToken(): string
    {
        return bin2hex(random_bytes(32));
    }
}

if (!function_exists('generateRecoveryToken')) {
    /** génère un toke de récupération sécurisé
     * @return string token hexadécimal aléatoire
     */
    function generateRecoveryToken(): string
    {
        return bin2hex(random_bytes(16));
    }
}

if (!function_exists('isAccountLocked')) {
    /** vérifie si le compte est actuellement bloqué suite à trop d'erreurs
     * @param array  $user     tableau de données de l'utilisateur issu de la BDD
     * @param string $lockType type de verrouillage ('login' pour schéma ou 'recovery' pour totem)
     * @return bool            True si le compte est bloqué, False sinon
     */
    function isAccountLocked(array $user, string $lockType = 'login'): bool
    {
        $lockField = ($lockType === 'recovery') ? 'recovery_locked_until' : 'account_locked_until';
        if (empty($user[$lockField]))
            return false;
        
        return strtotime($user[$lockField]) > time();
    }
}

if (!function_exists('getRemainingLockoutTime')) {
    /** calcule le nombre de minutes restantes avant le déblocage du compte
     * @param array  $user     tableau de données de l'utilisateur issu de la BDD
     * @param string $lockType type de verrouillage ('login' ou 'recovery')
     * @return int             minutes restantes (arrondi à l'entier supérieur)
     */
    function getRemainingLockoutTime(array $user, string $lockType = 'login'): int
    {
        $lockField = ($lockType === 'recovery') ? 'recovery_locked_until' : 'account_locked_until';
        if (empty($user[$lockField]))
            return 0;
        $remaining = strtotime($user[$lockField]) - time();
        return max(0, ceil($remaining / 60));
    }
}
?>