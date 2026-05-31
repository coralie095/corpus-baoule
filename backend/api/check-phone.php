<?php
/*=========================================================================================
PROJET : PLATEFORME CORPUS BAOULÉ
FICHIER : check-phone.php

DESCRIPTION :
 * point d'entrée API pour la vérification d'existence
 * permet au frontend de savoir si un numéro de téléphone est déjà connu

 * logique smart login :
    * si le numéro existe       -> redirection vers l'écran de connexion (login)
    * si le numéro n'existe pas -> redirection vers l'écran d'inscription (register)

 * sécurité et protection des données (rgpd) :
    * le numéro de téléphone est haché via la fonction hashPhone() avant d'interroger la base
    * ça garantit qu'aucun administrateur ne peut lier un enregistrement à un numéro de téléphone réel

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
$phone = isset($input['phone']) ? trim($input['phone']) : '';

if (empty($phone)) {
    http_response_code(400);
    echo json_encode(['success' => false, 'status' => 'error', 'exists' => false, 'message' => 'un numéro de téléphone est requis']);
    exit;
}


try {
    $pdo = getDatabaseConnection();
    $hashId = hashPhone($phone);
    $stmt = $pdo->prepare("SELECT hash_id FROM users WHERE hash_id = ?");
    $stmt->execute([$hashId]);
    $user = $stmt->fetch();
    
    echo json_encode([
        'success' => true,
        'exists' => $user ? true : false
    ]);
    
} catch (PDOException $e) {
    error_log("vérifie le téléphone, erreur :" . $e->getMessage());
    http_response_code(500);
    echo json_encode(['success' => false, 'exists' => false, 'message' => 'erreur technique serveur']);
}
