/*=========================================================================================
PROJET : PLATEFORME CORPUS BAOULÉ
FICHIER : auth-manager.js
 
DESCRIPTION :
 * gestionnaire d'authentification centralisé
 * agit comme une interface entre l'interface utilisateur et les API REST du backend PHP
 
RESPONSABILITES :
   1. gérer le cycle de vie de la session : connexion, inscription et déconnexion
   2. stocker et récupérer token dans le localStorage
   3. gérer le flux de récupération de compte = pattern oublié
 
ARCHITECTURE :
 * singleton pattern via window.AuthManager
 * utilise fetch pour les requêtes asynchrones vers le dossier /backend/api/

DATE : 20/02/2026
========================================================================================= */


class AuthManager {
    /** initialise le gestionnaire d'authentification.
     * @param {string} apiBaseUrl URL de base pour les appels API (défaut: 'backend/api')
    */
    constructor(apiBaseUrl = 'backend/api') {
        this.apiBaseUrl = apiBaseUrl;

        this.sessionToken = localStorage.getItem('auth_token');
        this.userId = localStorage.getItem('user_id');
    }

    /** inscription d'un nouvel utilisateur : on envoie toutes les données 
    *  de profil et de sécurité au serveur
    * @param {string} phone        = numéro de téléphone complet (+22507...)
    * @param {string} pattern      = séquence du pattern lock ("0,1,2,5")
    * @param {number} totemId      = ID de l'image totem choisie (1-9)
    * @param {Object} metadata     = Métadonnées {age, zone, csp}
     @returns {Promise<Object>}   = réponse du serveur : succès + token ou erreur
     */
    async register(phone, pattern, totemId, metadata = {}) {
        try {
            const response = await fetch(`${this.apiBaseUrl}/register.php`, {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json'
                },
                body: JSON.stringify({
                    phone: phone,
                    pattern: pattern,
                    totem: totemId,
                    age: metadata.age || 'adulte',
                    zone: metadata.zone || 'ci',
                    csp: metadata.csp || 'bureau'
                })
            });

            const data = await response.json();
            if (data.success || data.status === 'success' || data.status === 'exists') {
                if (data.token) {
                    this.sessionToken = data.token;
                    this.userId = data.user_id;
                    localStorage.setItem('auth_token', data.token);
                    localStorage.setItem('user_id', data.user_id);
                }
                return { success: true, ...data };
            }

            return { success: false, ...data };

        } catch (error) {
            console.error('Erreur critique inscription:', error);
            return {
                success: false,
                status: 'error',
                message: 'Erreur réseau - mode hors ligne'
            };
        }
    }

    /** connexion d'un utilisateur existant : on vérifie le téléphone + le schéma
    * @param {string} phone        = numéro de téléphone
    * @param {string} pattern      = schéma saisi
    * @returns {Promise<Object>}   = succès ou échec
    */
    async login(phone, pattern) {
        try {
            const response = await fetch(`${this.apiBaseUrl}/login.php`, {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json'
                },
                body: JSON.stringify({
                    phone: phone,
                    pattern: pattern
                })
            });

            const data = await response.json();

            if (data.success || data.status === 'success') {
                this.sessionToken = data.token;
                this.userId = data.user_id;
                localStorage.setItem('auth_token', data.token);
                localStorage.setItem('user_id', data.user_id);
                return { success: true, ...data };
            }

            return { success: false, ...data };

        } catch (error) {
            console.error('Login error:', error);
            return {
                success: false,
                status: 'error',
                message: 'Erreur réseau'
            };
        }
    }

    /** ETAPE 1 récupération : vérifie l'existence du numéro de téléphone
     * appelée quand l'utilisateur clique sur "schéma oublié".
     * @param {string} phone      numéro de téléphone saisi par l'utilisateur
     * @returns {Promise<Object>} état du compte (verrouillé, existant, introuvable)
     */
    async verifyPhoneForRecovery(phone) {
        try {
            const response = await fetch(`${this.apiBaseUrl}/recover.php`, {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json'
                },
                body: JSON.stringify({
                    action: 'verify_phone',
                    phone: phone
                })
            });

            return await response.json();

        } catch (error) {
            console.error('Phone verification error:', error);
            return { success: false, status: 'error', message: 'Erreur réseau' };
        }
    }


    /** ETAPE 2 récupération : vérifie l'image totem
     * En cas de succès, le serveur renvoie un `recovery_token` temporaire
     * @param {string} phone      numéro de téléphone de l'utilisateur
     * @param {number} totemId    ID de l'image totem sélectionnée
     * @returns {Promise<Object>} réponse serveur contenant le token de récupération (recovery_token)
     */
    async verifyTotem(phone, totemId) {
        try {
            const response = await fetch(`${this.apiBaseUrl}/recover.php`, {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json'
                },
                body: JSON.stringify({
                    action: 'verify_totem',
                    phone: phone,
                    secret_image_id: totemId
                })
            });

            return await response.json();

        } catch (error) {
            console.error('Totem verification error:', error);
            return { success: false, status: 'error', message: 'Erreur réseau' };
        }
    }

    /** ETAPE 3 récupération : réinitialise le schéma d'authentification
     * nécessite le `recovery_token` de l'étape 2 pour prouver l'identité
     * @param {string} phone         numéro de téléphone de l'utilisateur
     * @param {string|Array} newPattern nouveau schéma d'authentification
     * @param {string} recoveryToken  token de récupération obtenu à l'étape 2
     * @returns {Promise<Object>}    réponse serveur confirmant le succès et un nouveau token de session
     */
    async resetPattern(phone, newPattern, recoveryToken) {
        try {
            const response = await fetch(`${this.apiBaseUrl}/recover.php`, {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json'
                },
                body: JSON.stringify({
                    action: 'reset_pattern',
                    phone: phone,
                    new_pattern: newPattern,
                    recovery_token: recoveryToken
                })
            });
            const data = await response.json();
            if (data.success) {
                this.sessionToken = data.token;
                this.userId = data.user_id;
                localStorage.setItem('auth_token', data.token);
                localStorage.setItem('user_id', data.user_id);
            }
            return data;
        } catch (error) {
            console.error('Pattern reset error:', error);
            return { success: false, status: 'error', message: 'Erreur réseau' };
        }
    }
    /** déconnecte l'utilisateur en nettoyant la session et le localStorage
     * @returns {void}
     */
    logout() {
        this.sessionToken = null;
        this.userId = null;
        localStorage.removeItem('auth_token');
        localStorage.removeItem('user_id');
    }

    /** vérifie si l'utilisateur est actuellement connecté (présence d'un token)
     * @returns {boolean} True si connecté, false sinon
     */
    isAuthenticated() {
        return !!this.sessionToken;
    }

    /** récupère le token de session actuel
     * @returns {string|null} token d'authentification, ou null si non connecté
     */
    getToken() {
        return this.sessionToken;
    }

    /** récupère l'identifiant (hash) de l'utilisateur connecté.
     * @returns {string|null} ID haché de l'utilisateur, ou null si non connecté
     */
    getUserId() {
        return this.userId;
    }
}
window.AuthManager = AuthManager;
