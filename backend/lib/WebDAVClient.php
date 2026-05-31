<?php
/*=========================================================================================
PROJET : PLATEFORME CORPUS BAOULÉ
FICHIER : WebDAVClient.php

DESCRIPTION
* classe utilitaire qui gère la communication bas niveau avec les serveurs de stockage 
  compatibles WebDAV

ARCHITECTURE
* cette classe encapsule la complexité de l'extension curl de PHP
* utilise les méthodes standard WebDAV (PUT, MKCOL, PROPFIND)  qui diffèrent des requêtes web classiques (GET/POST)
* utilise des flux (streams via fopen) pour upload les fichiers audio sans saturer la RAM du serveur

DATE : 20/02/2026
========================================================================================= */

class WebDAVClient
{
    private $baseUrl;
    private $username;
    private $password;
    private $timeout;
    private $sslVerify;
    private $lastError;

    /** constructeur du client WebDAV
     * @param string $baseUrl   URL de base du serveur WebDAV
     * @param string $username  identifiant de connexion
     * @param string $password  mot de passe de connexion
     * @param bool   $verifySsl activer ou désactiver la vérification SSL (défaut: true)
     */
    public function __construct(string $baseUrl, string $username, string $password, bool $verifySsl = true)
    {
        $this->baseUrl = rtrim($baseUrl, '/');
        $this->username = $username;
        $this->password = $password;
        $this->timeout = defined('WEBDAV_TIMEOUT') ? WEBDAV_TIMEOUT : 120;
        $this->sslVerify = $verifySsl;
        $this->lastError = null;
    }

    /** upload un fichier local vers le serveur WebDAV
     * @param string $localPath  chemin du fichier sur le serveur local
     * @param string $remotePath chemin de destination sur le serveur WebDAV
     * @return bool              True en cas de succès, false sinon
     */
    public function uploadFile(string $localPath, string $remotePath): bool
    {
        if (!file_exists($localPath)) {
            $this->lastError = "fichier local introuvable : $localPath";
            return false;
        }

        $url = $this->baseUrl . '/' . ltrim($remotePath, '/');
        $fileSize = filesize($localPath);

        $fileHandle = fopen($localPath, 'r');

        if (!$fileHandle) {
            $this->lastError = "impossible d'ouvrir le fichier local : $localPath";
            return false;
        }

        $ch = curl_init();

        curl_setopt_array($ch, [
            CURLOPT_URL => $url,
            CURLOPT_PUT => true,
            CURLOPT_USERPWD => $this->username . ':' . $this->password,
            CURLOPT_INFILE => $fileHandle,
            CURLOPT_INFILESIZE => $fileSize,
            CURLOPT_RETURNTRANSFER => true,
            CURLOPT_TIMEOUT => $this->timeout,
            CURLOPT_SSL_VERIFYPEER => $this->sslVerify,
            CURLOPT_SSL_VERIFYHOST => $this->sslVerify ? 2 : 0,
            CURLOPT_HTTPHEADER => [
                'Content-Type: audio/wav',
                'Expect: '
            ]
        ]);

        $response = curl_exec($ch);
        $httpCode = curl_getinfo($ch, CURLINFO_HTTP_CODE);
        $error = curl_error($ch);

        fclose($fileHandle);

        if ($error) {
            $this->lastError = "erreur réseau cURL : $error";
            return false;
        }

        if ($httpCode === 201 || $httpCode === 204 || $httpCode === 200) {
            return true;
        }

        $this->lastError = "erreur HTTP $httpCode : échec de l'envoi vers $url";
        return false;
    }

    /** crée un répertoire sur le serveur distant (via la méthode MKCOL)
     * @param string $path chemin du répertoire à créer
     * @return bool        True en cas de succès (ou s'il existe déjà), false sinon
     */
    public function createDirectory(string $path): bool
    {
        $url = $this->baseUrl . '/' . ltrim($path, '/');
        $ch = curl_init();
        curl_setopt_array($ch, [
            CURLOPT_URL => $url,
            CURLOPT_CUSTOMREQUEST => 'MKCOL',
            CURLOPT_USERPWD => $this->username . ':' . $this->password,
            CURLOPT_RETURNTRANSFER => true,
            CURLOPT_TIMEOUT => 30,
            CURLOPT_SSL_VERIFYPEER => $this->sslVerify,
            CURLOPT_SSL_VERIFYHOST => $this->sslVerify ? 2 : 0,
        ]);
        curl_exec($ch);
        $httpCode = curl_getinfo($ch, CURLINFO_HTTP_CODE);
        $error = curl_error($ch);
        if ($error) {
            $this->lastError = "cURL error: $error";
            return false;
        }
        if ($httpCode === 201 || $httpCode === 405 || $httpCode === 200) {
            return true;
        }
        $this->lastError = "HTTP $httpCode: Failed to create directory $path";
        return false;
    }

    /** supprime un fichier ou un répertoire sur le serveur distant
     * @param string $path chemin de la ressource à supprimer
     * @return bool        True en cas de succès, false sinon
     */
    public function deleteFile(string $path): bool
    {
        $url = $this->baseUrl . '/' . ltrim($path, '/');
        $ch = curl_init();

        curl_setopt_array($ch, [
            CURLOPT_URL => $url,
            CURLOPT_CUSTOMREQUEST => 'DELETE',
            CURLOPT_USERPWD => $this->username . ':' . $this->password,
            CURLOPT_RETURNTRANSFER => true,
            CURLOPT_TIMEOUT => 30,
            CURLOPT_SSL_VERIFYPEER => $this->sslVerify,
            CURLOPT_SSL_VERIFYHOST => $this->sslVerify ? 2 : 0,
        ]);

        curl_exec($ch);
        $httpCode = curl_getinfo($ch, CURLINFO_HTTP_CODE);

        return ($httpCode === 204 || $httpCode === 200 || $httpCode === 404);
    }

    /** teste la connectivité et l'authentification avec le serveur WebDAV
     * @return bool True si la connexion est établie, false sinon
    */
    public function testConnection(): bool
    {
        $ch = curl_init();
        curl_setopt_array($ch, [
            CURLOPT_URL => $this->baseUrl,
            CURLOPT_CUSTOMREQUEST => 'PROPFIND',
            CURLOPT_USERPWD => $this->username . ':' . $this->password,
            CURLOPT_RETURNTRANSFER => true,
            CURLOPT_TIMEOUT => 15,
            CURLOPT_SSL_VERIFYPEER => $this->sslVerify,
            CURLOPT_SSL_VERIFYHOST => $this->sslVerify ? 2 : 0,
            CURLOPT_HTTPHEADER => ['Depth: 0']
        ]);
        curl_exec($ch);
        $httpCode = curl_getinfo($ch, CURLINFO_HTTP_CODE);
        $error = curl_error($ch);
        if ($error) {
            $this->lastError = "échec du test de connexion: $error";
            return false;
        }
        if ($httpCode === 207 || $httpCode === 200 || $httpCode === 401) {
            if ($httpCode === 401) {
                $this->lastError = "échec d'authentification : identifiants incorrects";
                return false;
            }
            return true;
        }

        $this->lastError = "le test de connexion a renvoyé le code HTTP $httpCode";
        return false;
    }
    /** vérifie si une ressource (fichier ou dossier) existe sur le serveur distant
     * @param string $path chemin de la ressource à vérifier
     * @return bool        True si la ressource existe, false sinon
     */
    public function exists(string $path): bool
    {
        $url = $this->baseUrl . '/' . ltrim($path, '/');
        $ch = curl_init();
        curl_setopt_array($ch, [
            CURLOPT_URL => $url,
            CURLOPT_CUSTOMREQUEST => 'PROPFIND',
            CURLOPT_USERPWD => $this->username . ':' . $this->password,
            CURLOPT_RETURNTRANSFER => true,
            CURLOPT_TIMEOUT => 30,
            CURLOPT_SSL_VERIFYPEER => $this->sslVerify,
            CURLOPT_SSL_VERIFYHOST => $this->sslVerify ? 2 : 0,
            CURLOPT_HTTPHEADER => ['Depth: 0']
        ]);
        curl_exec($ch);
        $httpCode = curl_getinfo($ch, CURLINFO_HTTP_CODE);

        return ($httpCode === 207 || $httpCode === 200);
    }

    /** récupère le dernier message d'erreur enregistré par le client
     * @return string|null message d'erreur, ou null s'il n'y en a pas
     */
    public function getLastError(): ?string
    {
        return $this->lastError;
    }
}