/*=========================================================================================
PROJET : PLATEFORME CORPUS BAOULÉ
FICHIER : pattern-lock.js

DESCRIPTION :
 * Composant d'authentification par schéma (Pattern Lock) de style Android.
 * Adapté spécifiquement pour la charte graphique Baoulé (Or et Terre).

ARCHITECTURE TECHNIQUE : approche hybride
 1. COUCHE DOM (HTML) : les points sont des éléments <div> 
   = permet d'utiliser la CSS pour les animations et l'accessibilité
 2. COUCHE CANVAS (HTML5) : canvas transparent est superposé (z-index) pour dessiner les lignes de liaison de manière fluide (60fps)
 3. GESTION EVENEMENTS : unifie les événements souris (desktop) et touch (mobile) pour une compatibilité totale

DATE : 20/02/2026
========================================================================================= */

class PatternLock {
    /** constructeur du composant PatternLock
     * @param {string} containerId ID de la div conteneur
     * @param {Object} [options={}] configuration optionnelle du composant
     * @param {number} [options.gridSize=3] taille de la grille
     * @param {number} [options.minPoints=4] nombre minimum de points requis pour valider le schéma
     */
    constructor(containerId, options = {}) {
        this.container = document.getElementById(containerId);
        if (!this.container) {
            console.error(`PatternLock: Container #${containerId} not found`);
            return;
        }
        this.gridSize = options.gridSize || 3;
        this.minPoints = options.minPoints || 4;
        this.points = [];
        this.pattern = [];
        this.isDrawing = false;
        this.canvas = null;
        this.ctx = null;
        this.onPatternComplete = null;
        this.onError = null;
        this.colors = {
            line: 'rgba(212, 175, 55, 0.9)',
            lineActive: 'rgba(255, 255, 255, 0.8)',
            pointSelected: '#ffffff',
            pointDefault: 'rgba(255, 255, 255, 0.20)',
            error: '#d84b3d',
            success: '#20c16a'
        };
        this.init();
    }

    /** initialise le DOM (création de la grille), le canvas et les écouteurs d'événements
     * @returns {void}
     */
    init() {
        let grid = this.container.querySelector('.grille-points');
        if (!grid) {
            grid = document.createElement('div');
            grid.className = 'grille-points';
            this.container.appendChild(grid);
        }
        grid.innerHTML = '';
        this.canvas = document.createElement('canvas');
        this.canvas.className = 'pattern-canvas';
        this.canvas.style.cssText = `
            position: absolute;
            top: 0;
            left: 0;
            width: 100%;
            height: 100%;
            pointer-events: none;
            z-index: 1;
        `;
        this.ctx = this.canvas.getContext('2d');
        this.container.style.position = 'relative';
        this.container.insertBefore(this.canvas, grid);

        for (let i = 0; i < this.gridSize * this.gridSize; i++) {
            const point = document.createElement('div');
            point.className = 'point';
            point.dataset.index = i;
            point.dataset.row = Math.floor(i / this.gridSize);
            point.dataset.col = i % this.gridSize;
            grid.appendChild(point);
            this.points.push(point);
        }
        this.setupEventListeners();
        const observer = new ResizeObserver(() => {
            this.resizeCanvas();
        });
        observer.observe(this.container);
        window.addEventListener('resize', () => this.resizeCanvas());
    }
    
    /** redimensionne le canvas pour qu'il corresponde exactement à la taille actuelle de son conteneur
     * @returns {void}
     */
    resizeCanvas() {
        const rect = this.container.getBoundingClientRect();
        this.canvas.width = rect.width;
        this.canvas.height = rect.height;
    }

    /** configure les écouteurs d'événements pour la souris (desktop) et le tactile (mobile)
     * @returns {void}
     */
    setupEventListeners() {
        this.container.addEventListener('mousedown', (e) => this.startDrawing(e));
        this.container.addEventListener('mousemove', (e) => this.draw(e));
        this.container.addEventListener('mouseup', (e) => this.stopDrawing(e));
        this.container.addEventListener('mouseleave', (e) => this.stopDrawing(e));

        this.container.addEventListener('touchstart', (e) => this.startDrawing(e), { passive: false });
        this.container.addEventListener('touchmove', (e) => this.draw(e), { passive: false });
        this.container.addEventListener('touchend', (e) => this.stopDrawing(e));
        this.container.addEventListener('touchcancel', (e) => this.stopDrawing(e));
    }

    /** extrait les coordonnées X et Y relatives au conteneur à partir d'un événement
     * @param {MouseEvent|TouchEvent} e événement déclencheur
     * @returns {{x: number, y: number}} objet contenant les coordonnées X et Y
     */
    getEventCoordinates(e) {
        const rect = this.container.getBoundingClientRect();
        let x, y;

        if (e.type.startsWith('touch')) {
            const touch = e.touches[0] || e.changedTouches[0];
            x = touch.clientX - rect.left;
            y = touch.clientY - rect.top;
        } else {
            x = e.clientX - rect.left;
            y = e.clientY - rect.top;
        }

        return { x, y };
    }

    /** identifie si un point de la grille se trouve aux coordonnées spécifiées (avec une marge de tolérance)
     * @param {number} x position X calculée relative au conteneur
     * @param {number} y position Y calculée relative au conteneur
     * @returns {HTMLElement|null} élément HTML du point touché, ou null si aucun
     */
    getPointAtCoordinates(x, y) {
        const containerRect = this.container.getBoundingClientRect();

        for (let point of this.points) {
            const rect = point.getBoundingClientRect();
            const pointX = rect.left - containerRect.left + rect.width / 2;
            const pointY = rect.top - containerRect.top + rect.height / 2;
            const distance = Math.sqrt(Math.pow(x - pointX, 2) + Math.pow(y - pointY, 2));
            if (distance < 35) {
                return point;
            }
        }
        return null;
    }

    /** démarre l'action de dessin du schéma au clic ou au toucher
     * @param {MouseEvent|TouchEvent} e événement initial
     * @returns {void}
     */
    startDrawing(e) {
        e.preventDefault();         
        this.isDrawing = true;
        this.pattern = [];          
        this.clearVisuals();        
        const coords = this.getEventCoordinates(e);
        const point = this.getPointAtCoordinates(coords.x, coords.y);
        if (point) {
            this.addPointToPattern(point);
        }
    }

   /** gère le déplacement en cours de dessin
     * @param {MouseEvent|TouchEvent} e événement de déplacement
     * @returns {void}
     */
    draw(e) {
        if (!this.isDrawing) return;
        e.preventDefault();         
        const coords = this.getEventCoordinates(e);
        const point = this.getPointAtCoordinates(coords.x, coords.y);
        if (point && !this.pattern.includes(parseInt(point.dataset.index))) {
            this.addPointToPattern(point);
        }
        if (this.pattern.length > 0) {
            this.redrawPattern(coords);
        }
    }
    
    /** arrête le dessin du schéma quand l'utilisateur relâche le doigt/clic et valide le résultat
     * @param {MouseEvent|TouchEvent} e événement de fin (up, end, cancel, leave)
     * @returns {void}
     */
    stopDrawing(e) {
        if (!this.isDrawing) return;
        e.preventDefault();
        this.isDrawing = false;
        this.redrawPattern();       
        if (this.pattern.length >= this.minPoints) {
            if (this.onPatternComplete) {
                this.onPatternComplete(this.getPatternData());
            }
        } else if (this.pattern.length > 0) {
            this.showError(`un minimum ${this.minPoints} points requis`);
            setTimeout(() => this.clearPattern(), 800);
        }
    }

    /** ajoute un point validé au schéma en cours et déclenche les retours visuels/haptiques (vibration)
     * @param {HTMLElement} point élément HTML du point à ajouter.
     * @returns {void}
     */
    addPointToPattern(point) {
        const index = parseInt(point.dataset.index);
        if (!this.pattern.includes(index)) {
            this.pattern.push(index);
            point.classList.add('selectionne');     
            if (navigator.vibrate) {
                navigator.vibrate(15);              
            }
        }
    }

    /** redessine les lignes du schéma sur le canvas HTML
     * @param {{x: number, y: number}|null} [currentPos=null] position actuelle du curseur pour dessiner la ligne flottante
     * @returns {void}
     */
    redrawPattern(currentPos = null) {
        this.ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);
        if (this.pattern.length < 1) return;
        const containerRect = this.container.getBoundingClientRect();
        this.ctx.strokeStyle = this.colors.lineActive;
        this.ctx.lineWidth = 4;
        this.ctx.lineCap = 'round';
        this.ctx.lineJoin = 'round';
        this.ctx.shadowColor = this.colors.line;
        this.ctx.shadowBlur = 8
        this.ctx.beginPath();
        for (let i = 0; i < this.pattern.length; i++) {
            const point = this.points[this.pattern[i]];
            const rect = point.getBoundingClientRect();
            const x = rect.left - containerRect.left + rect.width / 2;
            const y = rect.top - containerRect.top + rect.height / 2;
            if (i === 0) {
                this.ctx.moveTo(x, y);
            } else {
                this.ctx.lineTo(x, y);
            }
        }
        if (currentPos && this.isDrawing) {
            this.ctx.lineTo(currentPos.x, currentPos.y);
        }
        this.ctx.stroke();
    }

    /** réinitialise l'aspect visuel des points HTML et efface le canvas
     * @returns {void}
     */
    clearVisuals() {
        this.points.forEach(point => {
            point.classList.remove('selectionne');
            point.style.background = '';
            point.style.boxShadow = '';
        });

        if (this.ctx) {
            this.ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);
        }
    }

    /** efface complètement le schéma actuel
     * @returns {void}
     */
    clearPattern() {
        this.pattern = [];
        this.clearVisuals();
        this.container.classList.remove('error', 'success');
    }

    /** formate et retourne les données du schéma tracé par l'utilisateur
     * @returns {Array<{index: number, row: number, col: number}> & {sequence: string}} tableau des points avec une propriété `sequence`
     */
    getPatternData() {
        const points = this.pattern.map(index => ({
            index: index,
            row: parseInt(this.points[index].dataset.row),
            col: parseInt(this.points[index].dataset.col)
        }));
        
        points.sequence = this.pattern.join(',');
        return points;
    }

    /** affiche un état d'erreur visuelle et appelle le callback d'erreur
     * @param {string} message message d'erreur à transmettre au callback
     * @returns {void}
     */
    showError(message) {
        this.container.classList.add('error');
        this.ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);
        this.ctx.strokeStyle = this.colors.error;
        this.ctx.shadowColor = this.colors.error;
        this.redrawPatternStatic();
        this.pattern.forEach(index => {
            this.points[index].style.background = this.colors.error;
        });
        setTimeout(() => {
            this.container.classList.remove('error');
        }, 300);
        if (this.onError) {
            this.onError(message);
        }
    }

    /** affiche un état de succès visuel
     * @returns {void}
     */
    showSuccess() {
        this.container.classList.add('success');
        this.ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);
        this.ctx.strokeStyle = this.colors.success;
        this.ctx.shadowColor = this.colors.success;
        this.redrawPatternStatic();
        this.pattern.forEach(index => {
            this.points[index].style.background = this.colors.success;
            this.points[index].style.boxShadow = `0 0 10px ${this.colors.success}`;
        });
        setTimeout(() => {
            this.container.classList.remove('success');
        }, 500);
    }

    /** dessine le schéma de manière statique sur le canvas, sans la ligne flottante suivant le curseur
     * utilisé pour figer le schéma lors des animations d'erreur ou de succès
     * @returns {void}
     */
    redrawPatternStatic() {
        if (this.pattern.length < 1) return;
        const containerRect = this.container.getBoundingClientRect();
        this.ctx.lineWidth = 4;
        this.ctx.lineCap = 'round';
        this.ctx.lineJoin = 'round';
        this.ctx.shadowBlur = 8;
        this.ctx.beginPath();
        for (let i = 0; i < this.pattern.length; i++) {
            const point = this.points[this.pattern[i]];
            const rect = point.getBoundingClientRect();
            const x = rect.left - containerRect.left + rect.width / 2;
            const y = rect.top - containerRect.top + rect.height / 2;
            if (i === 0) {
                this.ctx.moveTo(x, y);
            } else {
                this.ctx.lineTo(x, y);
            }
        }
        this.ctx.stroke();
    }

    /** définit la fonction de rappel appelée quand le schéma est terminé et valide.
     * @param {function(Array):void} callback fonction à exécuter avec les données du schéma en paramètre
     * @returns {void}
     */
    setOnComplete(callback) {
        this.onPatternComplete = callback;
    }

    /** définit la fonction de rappel appelée lorsque le schéma tracé est invalide
     * @param {function(string):void} callback fonction à exécuter avec le message d'erreur en paramètre
     * @returns {void}
     */
    setOnError(callback) {
        this.onError = callback;
    }

    /** raccourci pour récupérer les données formattées du schéma actuel
     * @returns {Array<{index: number, row: number, col: number}> & {sequence: string}} Les données du schéma.
     */
    getPattern() {
        return this.getPatternData();
    }

    /** vérifie si le schéma actuel respecte la contrainte de taille minimale définie
     * @returns {boolean} True si le schéma est suffisamment long, false sinon
     */
    isValidPattern() {
        return this.pattern.length >= this.minPoints;
    }
}
if (typeof module !== 'undefined' && module.exports) {
    module.exports = PatternLock;
}