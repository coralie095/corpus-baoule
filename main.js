/*=========================================================================================
PROJET : PLATEFORME CORPUS BAOULÉ
FICHIER : main.js 
 
DESCRIPTION :
 * fichier principal de l'application
 * interface pilotée par la voix et l'image
 
ARCHITECTURE : 
 * vanilla JS sans framework
 * fonction auto-exécutante pour éviter la pollution globale
 * Single Page Application
STRUCTURE :
 * 1. utilitaires configuration
 * 2. gestion de l'état
 * 3. navigation : routage spa
 * 4. logique spécifique : auth, formulaires
 * 5. listeners globaux
 * 6. flux principal
 * 7. initialisation
 
DATE : 20/02/2026
========================================================================================= */
(() => {
  /* =================================
     1. utilitaires et configuration
  ==================================== */
  /** raccourci pour récupérer un élément du DOM par son ID
   * @param {string} id identifiant de l'élément HTML
   * @returns {HTMLElement|null} élément DOM correspondant ou null
   */
  const $ = (id) => document.getElementById(id);
  const KEY_CONSENT = "rgpdAccepted";
  const KEY_REFUSED = "rgpdRefused";
  const KEY_READY = "userReady";
  const KEY_PROFILE = "profil";
  const KEY_THEME = "selectedTheme";
  const KEY_EX = "selectedExercise";
  const KEY_DONE = "doneCount";
  const KEY_PATTERN = "userPatternTemp";
  const KEY_TOTEM = "selectedTotem";
  const KEY_AUTH_MODE = "authMode";
  const KEY_RECOVERY_TOKEN = "recoveryToken";
  const MAX_LOGIN_ATTEMPTS = 3;
  let loginAttempts = 0;
  const LOCKED_SCREENS = new Set(["accueil", "consentement", "authentification", "login-phone", "profil", "totem", "recovery-totem", "recovery-pattern"]);
  const ONBOARDING_SCREENS = new Set(["accueil", "consentement", "authentification", "login-phone", "profil", "totem", "recovery-totem", "recovery-pattern"]);
  const APP_SCREENS = new Set([
    "themes", "exercices", "micro", "dashboard",
    "profil-stats", "trophees", "donnees", "signalement", "menu"
  ]);
  const THEMES_DATA = {
    "cuisine": {
      title: "fa-utensils",
      steps: ["fa-spoon", "fa-basket-shopping", "fa-mortar-pestle", "fa-trophy", "fa-drum"],
      audioPrefix: "cuisine-question-"
    },
    "histoire": {
      title: "fa-landmark",
      steps: ["fa-gem", "fa-road", "fa-child", "fa-hand-holding-heart", "fa-users"],
      audioPrefix: "histoire-question-"
    },
    "arts": {
      title: "fa-music",
      steps: ["fa-shoe-prints", "fa-guitar", "fa-shirt", "fa-bullhorn", "fa-microphone-lines"],
      audioPrefix: "art-question-"
    },
    "espaces": {
      title: "fa-house",
      steps: ["fa-handshake", "fa-paw", "fa-bell", "fa-chair", "fa-cloud-sun-rain"],
      audioPrefix: "vie-question-"
    },
    "contes": {
      title: "fa-book-open",
      steps: ["fa-quote-left", "fa-magnifying-glass", "fa-feather", "fa-ban", "fa-medal"],
      audioPrefix: "conte-question-"
    }
  };
  let patternLock = null;
  let authManager = null;
  
    /** arrête tous les éléments audio et vidéo en cours de lecture sur la page
     * @returns {void}
     */
  function stopAllMedia() {
    document.querySelectorAll("audio, video").forEach((m) => {
      try {
        m.pause();
        m.currentTime = 0;
      } catch { }
    });
  }

  /** * lecteur audio avec gestion de concurrence : garantit qu'un seul son joue à la fois
     * gère les blocages d'autoplay des navigateurs mobiles
     * @param {HTMLAudioElement} mediaEl élément audio DOM à lire
     * @returns {void}
     */
  function safePlay(mediaEl) {
    if (!mediaEl) return;
    document.querySelectorAll("audio").forEach((a) => {
      if (a !== mediaEl) {
        try {
          a.pause();
          a.currentTime = 0;
        } catch (e) { }
      }
    });
    try {
      mediaEl.currentTime = 0;
      const p = mediaEl.play();
      if (p && typeof p.catch === "function") {
        p.catch(e => console.log("audio play error (non critique):", e));
      }
    } catch (e) {
      console.log("erreur lors de la lecture audio:", e);
    }
  }

  /** ouvre une modale spécifique en retirant la classe 'cache'
     * @param {string} id -ID HTML de la modale à afficher
     * @returns {void}
     */
  function ouvrirModale(id) {
    const m = $(id);
    if (m) m.classList.remove('cache');
  }
  
  /** ferme une modale et coupe son son si elle en contient un
     * @param {string} id ID HTML de la modale à cacher
     * @returns {void}
     */
  function fermerModale(id) {
    const m = $(id);
    if (m) {
      m.classList.add('cache');
      const audio = m.querySelector('audio');
      if (audio) {
        audio.pause();
        audio.currentTime = 0;
      }
    }
  }
  /** affiche un retour uniquement visuel
  * @param {'succes'|'erreur'|'info'} type type de feedback à afficher
     * @param {Function|null} [callback=null] fonction optionnelle à exécuter après la fermeture
     * @returns {void}
  */
  window.afficherFeedback = function (type, callback = null) {
    const modale = document.getElementById('modale-feedback');
    const iconeContainer = document.getElementById('feedback-icone');
    const icone = iconeContainer.querySelector('i');
    const btnOk = document.getElementById('btn-feedback-ok');
    if (!modale || !iconeContainer) return;
    iconeContainer.className = 'grosse-icone';
    icone.className = 'fa-solid';
    if (type === 'succes') {
      iconeContainer.classList.add('succes');
      icone.classList.add('fa-check');
    } else if (type === 'erreur') {
      iconeContainer.classList.add('erreur');
      icone.classList.add('fa-xmark');
    } else {
      iconeContainer.classList.add('info');
      icone.classList.add('fa-info');
    }
    ouvrirModale('modale-feedback');
    const newBtn = btnOk.cloneNode(true);
    btnOk.parentNode.replaceChild(newBtn, btnOk);
    newBtn.onclick = function () {
      fermerModale('modale-feedback');
      if (callback) callback();
    };
  };
  function afficherErreurUpload() {
    const modale = document.getElementById('modale-erreur-upload');
    const audio = document.getElementById('audio-erreur-fichier');
    const btnEcoute = document.getElementById('btn-ecoute-erreur-upload');
    const btnFermer = document.getElementById('fermer-erreur-upload');
    if (modale) modale.classList.remove('cache');
    if (audio) safePlay(audio);
    if (btnEcoute && audio) {
      const newBtn = btnEcoute.cloneNode(true);
      btnEcoute.parentNode.replaceChild(newBtn, btnEcoute);
      newBtn.addEventListener('click', () => safePlay(audio));
    }
    if (btnFermer) {
      const newBtnFermer = btnFermer.cloneNode(true);
      btnFermer.parentNode.replaceChild(newBtnFermer, btnFermer);
      newBtnFermer.addEventListener('click', () => {
        if (modale) modale.classList.add('cache');
        if (audio) { audio.pause(); audio.currentTime = 0; }
      });
    }
  }
  function afficherAlerteTropCourt() {
    const modale = document.getElementById('modale-trop-court');
    const audio = document.getElementById('audio-trop-court');
    if (modale) modale.classList.remove('cache');
    if (audio) safePlay(audio);
  }
  /* =====================
     2. gestion de l'état
  ======================== */
  /**@returns {boolean} True si l'utilisateur a accepté le RGPD */
  function isConsented() {
    return localStorage.getItem(KEY_CONSENT) === "1";
  }
  
  function setConsented() {
    localStorage.setItem(KEY_CONSENT, "1");
    localStorage.removeItem(KEY_REFUSED);
  }
  
  /**@returns {boolean} True si l'utilisateur a refusé le RGPD */
  function hasRefused() {
    return localStorage.getItem(KEY_REFUSED) === "1";
  }

  function setRefused() {
    localStorage.setItem(KEY_REFUSED, "1");
  }

  /** * @returns {boolean} True si le profil utilisateur est complet et prêt */
  function isUserReady() {
    return localStorage.getItem(KEY_READY) === "1";
  }

  function setUserReady() {
    localStorage.setItem(KEY_READY, "1");
  }

  /** @returns {number} nombre total d'exercices réalisés par l'utilisateur */
  function getDoneCount() {
    return parseInt(localStorage.getItem(KEY_DONE) || '0', 10);
  }

  /** @param {number|string} n nouveau nombre d'exercices réalisés
    * @returns {void}
    */
  function setDoneCount(n) {
    localStorage.setItem(KEY_DONE, String(n));
  }
  /* ===================
       3. navigation 
  =================== */
  const navStack = [];
  /**
  * identifie l'écran actuellement affiché à l'utilisateur
  * @returns {string}    = id de l'écran actif
  */
  function currentScreenId() {
    return document.querySelector("section.ecran.actif")?.id ?? "consentement";
  }
  /** contrôleur d'accès
  * @param {string} screenId  = écran demandé
  * @returns {string}         = écran final autorisé
  */
  function resolveDestination(screenId) {
    if (!isConsented() && hasRefused()) return "consentement";
    if ((screenId !== "consentement" && screenId !== "accueil") && !isConsented()) return "consentement";
    if (isUserReady() && ONBOARDING_SCREENS.has(screenId)) return "themes";
    if (!isUserReady() && APP_SCREENS.has(screenId)) {
      return isConsented() ? "accueil" : "consentement";
    }
    return screenId;
  }
  /** on exécute des scripts spécifiques au moment où un écran devient visible
  * @param {string} screenId    = id de l'écran qui vient de s'afficher
  */
  function onEnterScreen(screenId) {
    const skipAudio = sessionStorage.getItem("skipScreenAudio") === "true";
    if (skipAudio) {
      sessionStorage.removeItem("skipScreenAudio");
    }
    if (!skipAudio) {
      if (screenId === "profil") {
        const a = $("profil-audio");
        if (a) {
          a.src = "assets/audios/profil-intro.wav";
          safePlay(a);
        }
      }
      else if (screenId === "exercices") {
        const theme = localStorage.getItem(KEY_THEME) || "cuisine";
        const audio = document.querySelector("#exercices audio.screen-audio");
        if (audio) {
          audio.src = `assets/audios/theme-${theme}.wav`;
          safePlay(audio);
        }
      }
      else if (screenId !== 'micro') {
        const audio = document.querySelector(`#${screenId} audio.screen-audio`);
        if (audio) safePlay(audio);
      }
    }
    if (screenId === "accueil") {
      const v = document.querySelector("#accueil video");
      if (v) {
        v.currentTime = 0;
        v.muted = false;
        const p = v.play();
        if (p !== undefined) {
          p.catch(() => {
            v.muted = true;
            v.play();
          });
        }
      }
    }
    if (screenId === "authentification") {
      initPatternLockIfNeeded();
      if (patternLock) patternLock.clearPattern();
      document.querySelectorAll('#authentification .point').forEach(p => p.classList.remove('selectionne'));
      resetPatternSteps();
      const mode = getAuthMode();
      const btnForgot = $("btn-forgot-pattern");
      if (mode === 'login') {
        loginAttempts = 0;
        if (btnForgot) btnForgot.classList.remove('cache');
      } else {
        if (btnForgot) btnForgot.classList.add('cache');
      }
    }
    if (screenId === "login-phone") {
      const display = document.getElementById("affichage-tel");
      if (display) display.textContent = '';
      phoneCurrentNumber = '';
      localStorage.removeItem("userPhoneTemp");
      const btnRegister = document.getElementById('btnModeInscription');
      const btnLogin = document.getElementById('btnModeConnexion');
      const mode = getAuthMode();
      if (btnRegister) btnRegister.classList.toggle('actif', mode === 'register');
      if (btnLogin) btnLogin.classList.toggle('actif', mode === 'login');
    }
    if (screenId === "exercices") {
      loadVisualTheme();
      updatePathStatus();
    }
    if (screenId === "themes") {
      updateThemeProgressBars();
    }
    if (screenId === "micro") {
      const themeKey = localStorage.getItem(KEY_THEME) || "cuisine";
      const exIndex = localStorage.getItem(KEY_EX) || "1";
      if (THEMES_DATA[themeKey]) {
        const themeData = THEMES_DATA[themeKey];
        const audioName = `${themeData.audioPrefix}${exIndex}.wav`;
        const audioPath = `assets/audios/${audioName}`;
        const audioEl = document.getElementById("audio-consigne-micro");
        if (audioEl) {
          audioEl.src = audioPath;
          audioEl.load();
          setTimeout(() => safePlay(audioEl), 400);
        }
      }
      const imgContainer = document.getElementById("illustration-consigne");
      const imgTag = document.getElementById("img-exercice-visuel");
      if (imgContainer) imgContainer.classList.add("cache");
      if (themeKey === "cuisine" && exIndex === "2") {
        if (imgContainer && imgTag) {
          imgTag.src = "assets/images/pillon.png";
          imgContainer.classList.remove("cache");
        }
      }
    }
    if (screenId === "recovery-pattern") {
      resetRecoveryPatternSteps();
      setTimeout(() => {
        initRecoveryPatternLock();
        if (recoveryPatternLock) recoveryPatternLock.clearPattern();
      }, 50);
    }
    if (screenId === 'dashboard') updateDashboardStats();
  }
  /** moteur de transition visuelle entre les écrans pour masquer l'ancien écran et afficher le nouveau
  * @param {string} screenId  = id de l'écran à afficher
  */
  function showScreen(screenId) {
    stopAllMedia();
    const hideNavIds = ["authentification", "login-phone", "profil", "totem", "accueil", "consentement", "recovery-totem", "recovery-pattern"];
    const isHidden = hideNavIds.includes(screenId);
    document.querySelectorAll(".nav-btn[data-action='back'], .nav-btn[data-action='menu']").forEach(btn => {
      if (isHidden) {
        btn.classList.add('cache');
        btn.classList.remove('force-flex');
      } else {
        btn.classList.remove('cache');
        btn.classList.add('force-flex');
      }
    });
    document.querySelectorAll("section.ecran").forEach((s) => s.classList.remove("actif"));
    const target = $((screenId || "").trim());
    if (!target) return;
    target.classList.add("actif");
    onEnterScreen(screenId);
    localStorage.setItem('lastScreen', screenId);
  }
  function navigateBack() {
    if (navStack.length > 0) {
      const prev = navStack.pop();
      showScreen(prev);
    } else {
      const dest = isUserReady() ? "themes" : "accueil";
      if (currentScreenId() !== dest) showScreen(dest);
    }
  }
  /** point d'entrée principal pour naviguer dans l'application
  * @param {string} screenId      = écran cible
  * @param {boolean} pushHistory  = mémoriser dans l'historique retour ?
  */
  function navigateTo(screenId, pushHistory = true) {
    const dest = resolveDestination(screenId);
    const cur = currentScreenId();
    if (cur === "menu") {
      pushHistory = false;
    }
    if (navStack.length > 0 && navStack[navStack.length - 1] === dest) {
      navStack.pop();
      pushHistory = false;
    }
    if (pushHistory && cur && cur !== dest) navStack.push(cur);
    showScreen(dest);
  }
  /* =======================
     4. logique spécifique
  ========================== */
  /** récupère le mode d'authentification actuel
  * @returns {string}   = register ou login
  */
  function getAuthMode() {
    return localStorage.getItem(KEY_AUTH_MODE) || 'register';
  }
  function setAuthMode(mode) {
    localStorage.setItem(KEY_AUTH_MODE, mode);
  }
  
  function initModeSwitchLogic() {
    const btnRegister = document.getElementById('btnModeInscription');
    const btnLogin = document.getElementById('btnModeConnexion');
    if (!btnRegister || !btnLogin) return;
    function updateModeUI(mode) {
      btnRegister.classList.toggle('actif', mode === 'register');
      btnLogin.classList.toggle('actif', mode === 'login');
      setAuthMode(mode);
    }
    btnRegister.addEventListener('click', () => updateModeUI('register'));
    btnLogin.addEventListener('click', () => updateModeUI('login'));
    updateModeUI(getAuthMode());
  }
  let selectedCountryCode = '+225';
  
  function initPaysSelection() {
    const selector = document.getElementById('pays-selection');
    const dropdown = document.getElementById('pays-dropdown');
    if (!selector || !dropdown) return;
    selector.addEventListener('click', (e) => {
      e.stopPropagation();
      selector.classList.toggle('open');
      dropdown.classList.toggle('open');
    });
    dropdown.addEventListener('click', (e) => {
      const option = e.target.closest('.pays-option');
      if (!option) return;
      selectedCountryCode = option.dataset.code;
      const flag = option.dataset.flag;
      selector.querySelector('.pays-drapeau').textContent = flag;
      selector.querySelector('.pays-code').textContent = selectedCountryCode;
      selector.classList.remove('open');
      dropdown.classList.remove('open');
    });
    document.addEventListener('click', () => {
      selector.classList.remove('open');
      dropdown.classList.remove('open');
    });
  }
  let phoneCurrentNumber = "";
  
  function initPhoneLogic() {
    const display = document.getElementById("affichage-tel");
    phoneCurrentNumber = "";
    document.querySelectorAll(".touche-num").forEach(btn => {
      btn.addEventListener("click", () => {
        const digit = btn.dataset.chiffre;
        if (phoneCurrentNumber.length < 10) {
          phoneCurrentNumber += digit;
          if (display) display.textContent = phoneCurrentNumber;
        }
      });
    });
    document.getElementById("btn-effacer-tel")?.addEventListener("click", () => {
      phoneCurrentNumber = phoneCurrentNumber.slice(0, -1);
      if (display) display.textContent = phoneCurrentNumber;
    });
    document.getElementById("valider-tel")?.addEventListener("click", async () => {
      if (phoneCurrentNumber.length < 8) {
        if (display) {
          display.classList.add('erreur');
          setTimeout(() => display.classList.remove('erreur'), 500);
        }
        return;
      }
      const fullPhone = selectedCountryCode + phoneCurrentNumber;
      localStorage.setItem("userPhoneTemp", fullPhone);
      localStorage.setItem("userCountryCode", selectedCountryCode);
      const btnValider = document.getElementById("valider-tel");
      const iconOriginal = btnValider.innerHTML;
      btnValider.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i>';
      btnValider.disabled = true;
      try {
        const response = await fetch('backend/api/check-phone.php', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ phone: fullPhone })
        });
        const data = await response.json();
        if (data.exists) {
          const checkLock = await fetch('backend/api/recover.php', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ action: 'verify_phone', phone: fullPhone })
          });
          const lockData = await checkLock.json();
          if (lockData.status === 'locked') {
            console.warn("le compte est bloqué :", lockData.message);
            if (display) {
              display.classList.add('erreur');
              display.animate([
                { transform: 'translateX(0)' },
                { transform: 'translateX(-5px)' },
                { transform: 'translateX(5px)' },
                { transform: 'translateX(0)' }
              ], { duration: 300 });
            }
            afficherFeedback('erreur')
            return;
          }
          console.log("compte trouvé -> mode login");
          setAuthMode('login');
          if (typeof afficherFeedback === 'function') {
          }
        } else {
          console.log("c'est un nouveau numéro = mode register");
          setAuthMode('register');
        }
        navigateTo("authentification");
      } catch (error) {
        console.error('erreur vérification téléphone:', error);
        afficherFeedback('erreur');
      } finally {
        btnValider.innerHTML = iconOriginal;
        btnValider.disabled = false;
      }
    });
  }
  
  let patternStep = 1;
  let firstPattern = null;
  
  function resetPatternSteps() {
    patternStep = 1;
    firstPattern = null;
    updatePatternStepUI();
  }
  
  function updatePatternStepUI() {
    const indicator = document.getElementById('pattern-indication');
    const dot1 = document.getElementById('step-dot1');
    const dot2 = document.getElementById('step-dot2');
    const mode = getAuthMode();
    if (!indicator || !dot1 || !dot2) return;
    if (mode === 'register') {
      indicator.classList.add('visible');
      dot1.classList.toggle('actif', patternStep === 1);
      dot1.classList.toggle('done', patternStep === 2);
      dot2.classList.toggle('actif', patternStep === 2);
    } else {
      indicator.classList.remove('visible');
    }
  }
  
  function initPatternLockIfNeeded() {
    const container = document.querySelector('#authentification .boite-schema');
    if (!container || patternLock) return;
    if (typeof PatternLock === 'undefined') return;
    if (!container.id) container.id = 'pattern-lock-container';
    resetPatternSteps();
    updatePatternStepUI();
    patternLock = new PatternLock(container.id, { gridSize: 3, minPoints: 5 });
    patternLock.setOnComplete((patternData) => {
      const mode = getAuthMode();
      let patternSequence = "";
      if (patternData.sequence) patternSequence = patternData.sequence;
      else if (Array.isArray(patternData)) patternSequence = patternData.map(p => p.index).join(',');
      else patternSequence = String(patternData);
      if (mode === 'register') {
        if (patternStep === 1) {
          firstPattern = patternSequence;
          patternLock.showSuccess();
          patternStep = 2;
          updatePatternStepUI();
          setTimeout(() => patternLock.clearPattern(), 600);
        } else if (patternStep === 2) {
          if (patternSequence === firstPattern) {
            localStorage.setItem(KEY_PATTERN, patternSequence);
            patternLock.showSuccess();
            const dot2 = document.getElementById('step-dot2');
            if (dot2) {
              dot2.classList.remove('actif');
              dot2.classList.add('done');
            }
            afficherFeedback('succes');
            resetPatternSteps();
            setTimeout(() => {
              fermerModale('modale-feedback');
              resetPatternSteps();
              navigateTo("totem");
            }, 1000);
          } else {
            patternLock.showError();
            afficherFeedback('erreur');
            patternStep = 1;
            firstPattern = null;
            updatePatternStepUI();
            setTimeout(() => patternLock.clearPattern(), 800);
          }
        }
      }
      else {
        const phone = localStorage.getItem("userPhoneTemp");
        if (typeof authManager !== 'undefined' && authManager) {
          authManager.login(phone, patternSequence)
            .then(data => {
              if (data.success) {
                patternLock.showSuccess();
                afficherFeedback('succes');
                if (data.restored_progress) {
                  console.log("on restaure la progression :", data.restored_progress);
                  localStorage.setItem('themeProgress', JSON.stringify(data.restored_progress));
                }
                if (data.restored_trophies) {
                  console.log("on restaure les trophées :", data.restored_trophies);
                  localStorage.setItem('myTrophies', JSON.stringify(data.restored_trophies));
                }
                if (data.restored_stats) {
                  localStorage.setItem('totalRecordingTime', data.restored_stats.time);
                  localStorage.setItem(KEY_DONE, data.restored_stats.count);
                }
                if (data.user_id) localStorage.setItem("user_id", data.user_id);
                setUserReady();
                setTimeout(() => {
                  fermerModale('modale-feedback');
                  navigateTo("themes");
                }, 1000);
              } else {
                gererErreurConnexion();
              }
            })
            .catch(err => {
              console.error("erreur de réseau:", err);
              gererErreurConnexion();
            });
        }
      }
    });
  }
  
  function gererErreurConnexion() {
    loginAttempts++;
    patternLock.showError();
    afficherFeedback('erreur');
    if (loginAttempts >= MAX_LOGIN_ATTEMPTS) {
      setTimeout(() => {
        fermerModale('modale-feedback');
        ouvrirModale("modale-oubli-schema");
        const audioOubli = document.getElementById('audio-oubli-schema');
        if (audioOubli) safePlay(audioOubli);
      }, 1000);
    }
    setTimeout(() => patternLock.clearPattern(), 800);
  }
  
  function initTotemLogic() {
    const totemContainer = document.querySelector('#totem .grille-totem');
    if (!totemContainer) return;
    totemContainer.addEventListener('click', (e) => {
      const totemItem = e.target.closest('.case-totem');
      if (!totemItem) return;
      totemContainer.querySelectorAll('.case-totem').forEach(t => {
        t.classList.remove('actif', 'selected');
      });
      totemItem.classList.add('actif', 'selected');
      const totemId = totemItem.dataset.totem;
      if (totemId) {
        localStorage.setItem(KEY_TOTEM, totemId);
        setTimeout(() => {
          navigateTo("profil");
        }, 500);
      }
    });
  }
  
  function initProfilAudioByIcon() {
    $("profil-intro")?.addEventListener("click", () => {
      const a = $("profil-audio");
      if (a) {
        a.src = "assets/audios/profil-intro.wav";
        safePlay(a);
      }
    });
    ["profil-age", "profil-zone", "profil-csp"].forEach((groupId) => {
      const group = $(groupId);
      if (!group) return;
      group.addEventListener("click", (e) => {
        const card = e.target.closest(".carte-choix");
        if (!card) return;
        group.querySelectorAll(".carte-choix").forEach((c) => c.classList.remove("actif"));
        card.classList.add("actif");
        const src = card.dataset.playAudio;
        const a = $("profil-audio");
        if (a && src) {
          a.src = src;
          safePlay(a);
        }
      });
    });
  }
  
  function updateDashboardStats() {
    const totalUploads = getDoneCount();
    const progress = JSON.parse(localStorage.getItem('themeProgress') || '{}');
    let uniqueExercisesCount = 0;
    Object.values(progress).forEach(listeExos => {
      if (Array.isArray(listeExos)) {
        uniqueExercisesCount += listeExos.length;
      }
    });
    const level = uniqueExercisesCount;
    const totalSeconds = parseFloat(localStorage.getItem('totalRecordingTime') || '0');
    const totalMinutes = Math.floor(totalSeconds / 60);
    const elMic = document.getElementById('stat-total-mic');
    const elOk = document.getElementById('stat-total-ok');
    const elTime = document.getElementById('stat-time');
    const elLvl = document.getElementById('stat-level');
    if (elMic) elMic.textContent = totalUploads;
    if (elOk) elOk.textContent = uniqueExercisesCount;
    if (elTime) elTime.textContent = totalMinutes + "m";
    if (elLvl) elLvl.textContent = level;
    if (isUserReady()) unlockTrophy('bienvenue');
    if (typeof refreshTrophiesGrid === 'function') refreshTrophiesGrid();
  }
  
  function loadVisualTheme() {
    const themeKey = localStorage.getItem(KEY_THEME) || "cuisine";
    const data = THEMES_DATA[themeKey] || THEMES_DATA["cuisine"];
    const screen = document.getElementById("exercices");
    if (screen) {
      screen.classList.remove("t-cuisine", "t-histoire", "t-arts", "t-espaces", "t-contes");
      screen.classList.add(`t-${themeKey}`);
    }
    const titleIcon = document.querySelector("#exercices .titre-theme-visuel i");
    if (titleIcon) titleIcon.className = `fa-solid ${data.title}`;
    const stepIcons = document.querySelectorAll("#exercices .etape-icone i");
    stepIcons.forEach((icon, index) => {
      if (data.steps[index]) icon.className = `fa-solid ${data.steps[index]}`;
    });
  }
  
  function updateThemeProgressBars() {
    const progress = JSON.parse(localStorage.getItem('themeProgress') || '{}');
    const TOTAL_EXOS = 5;
    document.querySelectorAll('.case-theme').forEach(card => {
      const themeId = card.dataset.theme;
      const exosFaits = progress[themeId] ? progress[themeId].length : 0;
      const pourcentage = Math.min((exosFaits / TOTAL_EXOS) * 100, 100);
      let barre = card.querySelector('.barre-progression-theme');
      if (!barre) {
        barre = document.createElement('div');
        barre.className = 'barre-progression-theme';
        barre.innerHTML = '<div class="progression-remplissage"></div>';
        card.appendChild(barre);
      }
      const remplissage = barre.querySelector('.progression-remplissage');
      if (remplissage) {
        setTimeout(() => {
          remplissage.style.width = `${pourcentage}%`;
        }, 100);
      }
    });
  }
  
  function updatePathStatus() {
    const currentTheme = localStorage.getItem(KEY_THEME) || "cuisine";
    const allProgress = JSON.parse(localStorage.getItem('themeProgress') || '{}');
    const themeExercises = allProgress[currentTheme] || [];
    let maxLevelLocal = 0;
    if (themeExercises.length > 0) {
      maxLevelLocal = Math.max(...themeExercises);
    }
    const steps = document.querySelectorAll('.bouton-etape');
    steps.forEach((step) => {
      const level = parseInt(step.dataset.ex);
      step.classList.remove('verrouille', 'actif', 'fait');
      if (level <= maxLevelLocal) {
        step.classList.add('fait');
        step.disabled = false;
        const iconStatut = step.querySelector('.etape-statut i');
        if (iconStatut) iconStatut.className = "fa-solid fa-check";
      } else if (level === maxLevelLocal + 1) {
        step.classList.add('actif');
        step.disabled = false;
        const iconStatut = step.querySelector('.etape-statut i');
        if (iconStatut) iconStatut.className = "fa-solid fa-play";
      } else {
        step.classList.add('verrouille');
        step.disabled = true;
        const iconStatut = step.querySelector('.etape-statut i');
        if (iconStatut) iconStatut.className = "fa-solid fa-lock";
      }
    });
  }
  window.startExercise = function (numeroExo) {
    localStorage.setItem(KEY_EX, numeroExo);
    navigateTo("micro");
  };
  
  function initPathInteractions() {
    const container = document.querySelector(".parcours-container");
    if (!container) return;
    container.addEventListener("click", (e) => {
      const btn = e.target.closest(".bouton-etape");
      if (!btn) return;
      if (btn.hasAttribute('disabled') || btn.classList.contains('verrouille')) {
        return;
      }
      const id = btn.dataset.ex;
      if (id) window.startExercise(id);
    });
  }
  /* ====================
     5. listeners globaux
  ======================= */
  
  function initNavigationActions() {
    document.addEventListener("click", (e) => {
      const btn = e.target.closest("[data-action],[data-go]");
      if (!btn) return;
      const action = btn.dataset.action;
      const dest = btn.dataset.go;
      const cur = currentScreenId();
      if (LOCKED_SCREENS.has(cur)) return;
      if (action === "back") return navigateBack();
      if (action === "menu") return navigateTo("menu");
      if (action === "menuClose") return navigateBack();
      if (action === "replayTuto") {
        navStack.length = 0;
        showScreen("accueil");
        return;
      }
      if (dest) return navigateTo(dest);
    });
  }
  
  function initScreenAudioButtons() {
    document.addEventListener("click", (e) => {
      const btn = e.target.closest("[data-play-audio]");
      if (!btn) return;
      const screen = btn.closest("section.ecran");
      const audio = screen?.querySelector("audio.screen-audio");
      if (audio) safePlay(audio);
    });
  }
  
  /** on affiche le pop-up d'un trophée
   * @param {string} type   = id du trophée
   */
  window.afficherTrophee = function (type) {
    const audioReward = document.getElementById('lecteur-audio-recompense');
    const iconeCible = document.getElementById('icone-trophee-dynamique');
    unlockTrophy(type);
    refreshTrophiesGrid();
    const badgeSource = document.querySelector(`.badge[data-id="${type}"]`);
    let audioSrc = null;
    let iconClass = 'fa-solid fa-trophy';
    if (badgeSource) {
      if (badgeSource.dataset.audio) {
        audioSrc = badgeSource.dataset.audio;
      }
      const iconElement = badgeSource.querySelector('i');
      if (iconElement) {
        iconClass = iconElement.className;
      }
    }
    if (iconeCible) {
      iconeCible.className = `${iconClass} icone-modale or`;
    }
    if (audioReward && audioSrc) {
      audioReward.src = audioSrc;
      setTimeout(() => safePlay(audioReward), 300);
    }
    ouvrirModale('modale-trophee');
  };
  
  document.getElementById('fermer-trophee')?.addEventListener('click', () => {
    fermerModale('modale-trophee');
    const currentScreen = document.querySelector("section.ecran.actif");
    if (currentScreen) {
      const screenAudio = currentScreen.querySelector("audio.screen-audio");
      if (screenAudio && screenAudio.paused) {
        setTimeout(() => safePlay(screenAudio), 300);
      }
    }
  });
  
  function initOptionalScreens() {
    const btnLogout = document.getElementById("bouton-deconnexion");
    if (btnLogout) {
      btnLogout.addEventListener("click", () => {
        const audio = document.getElementById('audio-conf-deconnexion');
        if (audio) safePlay(audio);
        ouvrirModale('modale-deconnexion');
      });
    }
    $("annuler-deconnexion")?.addEventListener("click", () => fermerModale("modale-deconnexion"));
    $("confirmer-deconnexion")?.addEventListener("click", () => {
      fermerModale("modale-deconnexion");
      performLogout();
    });
    const btnDelData = document.getElementById("bouton-demander-suppr-donnees");
    if (btnDelData) {
      btnDelData.addEventListener("click", () => {
        const audio = document.getElementById('audio-conf-suppr-enr');
        if (audio) safePlay(audio);
        ouvrirModale('modale-suppression-enregistrements');
      });
    }
    $("annuler-suppr-enr")?.addEventListener("click", () => fermerModale("modale-suppression-enregistrements"));
    $("confirmer-suppr-enr")?.addEventListener("click", () => {
      fermerModale("modale-suppression-enregistrements");
      executeDelete('delete_recordings');
    });
    const btnDelAcc = document.getElementById("bouton-demander-suppr-compte");
    if (btnDelAcc) {
      btnDelAcc.addEventListener("click", () => {
        const audio = document.getElementById('audio-conf-suppr-cpt');
        if (audio) safePlay(audio);
        ouvrirModale('modale-suppression-compte');
      });
    }
    $("annuler-suppr-cpt")?.addEventListener("click", () => fermerModale("modale-suppression-compte"));
    $("confirmer-suppr-cpt")?.addEventListener("click", () => {
      fermerModale("modale-suppression-compte");
      executeDelete('delete_all');
    });
    const btnEcouteDeco = document.getElementById("btn-ecoute-deconnexion");
    if (btnEcouteDeco) {
      btnEcouteDeco.addEventListener("click", () => {
        const audio = document.getElementById("audio-conf-deconnexion");
        if (audio) safePlay(audio);
      });
    }
    const btnEcouteSupprEnr = document.getElementById("btn-ecoute-suppr-enr");
    if (btnEcouteSupprEnr) {
      btnEcouteSupprEnr.addEventListener("click", () => {
        const audio = document.getElementById("audio-conf-suppr-enr");
        if (audio) safePlay(audio);
      });
    }
    const btnEcouteSupprCpt = document.getElementById("btn-ecoute-suppr-cpt");
    if (btnEcouteSupprCpt) {
      btnEcouteSupprCpt.addEventListener("click", () => {
        const audio = document.getElementById("audio-conf-suppr-cpt");
        if (audio) safePlay(audio);
      });
    }
    const btnEcouteTropCourt = document.getElementById("btn-ecoute-trop-court");
    if (btnEcouteTropCourt) {
      btnEcouteTropCourt.addEventListener("click", () => {
        const audio = document.getElementById("audio-trop-court");
        if (audio) safePlay(audio);
      });
    }
    document.getElementById("fermer-trop-court")?.addEventListener("click", () => {
      fermerModale("modale-trop-court");
    });
    const btnEcouteOubli = document.getElementById("btn-ecoute-oubli");
    if (btnEcouteOubli) {
      btnEcouteOubli.addEventListener("click", () => {
        const audio = document.getElementById("audio-oubli-schema");
        if (audio) safePlay(audio);
      });
    }
    document.getElementById("annuler-oubli")?.addEventListener("click", () => {
      fermerModale("modale-oubli-schema");
    });
    document.getElementById("confirmer-oubli")?.addEventListener("click", () => {
      fermerModale("modale-oubli-schema");
      navigateTo("recovery-totem");
    });
    const trophyGrid = document.querySelector('.trophees-grid');
    if (trophyGrid) {
      trophyGrid.addEventListener('click', (e) => {
        const badge = e.target.closest('.badge');
        if (badge && badge.classList.contains('unlocked')) {
          const type = badge.dataset.id;
          afficherTrophee(type);
        }
      });
    }
    document.getElementById("btn-ouvrir-legales")?.addEventListener("click", () => {
      ouvrirModale("modale-legales");
    });
    document.getElementById("fermer-legales")?.addEventListener("click", () => {
      fermerModale("modale-legales");
    });
  }
  
  /** on envoie une requête au serveur pour supprimer les enregistrements ou le compte et les enregistrements
  * de l'utilisateur puis on nettoie l'interface
  * @param {string} action  = delete_all ou delete_recordings
  */
  async function executeDelete(action) {
    const sessionToken = localStorage.getItem("auth_token") || localStorage.getItem("sessionToken");
    if (!sessionToken) {
      console.error("il n'y a pas de token : impossible de supprimer.");
      return;
    }
    try {
      const response = await fetch('backend/api/profil-action.php', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ session_token: sessionToken, action: action })
      });
      if (!response.ok) throw new Error("serveur injoignable ou fichier PHP manquant");
      const data = await response.json();
      if (data.success) {
        if (action === 'delete_all') {
          performLogout();
        }
        else {
          localStorage.setItem(KEY_DONE, '0');
          localStorage.setItem('totalRecordingTime', '0');
          localStorage.setItem(KEY_EX, '1');
          localStorage.removeItem('themeProgress');
          localStorage.removeItem('myTrophies');
          updateDashboardStats();
          refreshTrophiesGrid();
          updatePathStatus();
          const steps = document.querySelectorAll('.bouton-etape');
          steps.forEach(step => {
            step.classList.remove('fait', 'actif', 'unlocked');
            step.classList.add('verrouille');
            step.disabled = true;
            const icon = step.querySelector('.etape-statut i');
            if (icon) icon.className = "fa-solid fa-lock";
            if (step.dataset.ex === "1") {
              step.classList.remove('verrouille');
              step.classList.add('actif');
              step.disabled = false;
              if (icon) icon.className = "fa-solid fa-play";
            }
          });
        }
      } else {
        console.error("erreur lors de la suppression serveur:", data);
        if (typeof afficherFeedback === 'function') afficherFeedback('erreur');
      }
    } catch (err) {
      console.error("erreur critique de suppression:", err);
    }
  }
  
  function performLogout() {
    localStorage.removeItem("sessionToken");
    localStorage.removeItem("auth_token");
    localStorage.removeItem("user_id");
    localStorage.removeItem(KEY_READY);
    localStorage.removeItem(KEY_AUTH_MODE);
    localStorage.removeItem(KEY_RECOVERY_TOKEN);
    localStorage.removeItem("userPhoneTemp");
    localStorage.removeItem(KEY_PATTERN);
    localStorage.removeItem(KEY_TOTEM);
    localStorage.removeItem(KEY_DONE);
    localStorage.removeItem(KEY_THEME);
    localStorage.removeItem(KEY_EX);
    localStorage.removeItem("selectedTheme");
    localStorage.removeItem('totalRecordingTime');
    localStorage.removeItem('themeProgress');
    localStorage.removeItem('myTrophies');
    localStorage.removeItem(KEY_CONSENT);
    localStorage.removeItem(KEY_REFUSED);
    localStorage.removeItem('lastScreen');
    resetPatternSteps();
    navStack.length = 0;
    setTimeout(() => {
      showScreen("accueil");
    }, 300);
  }
  
  function initSignalementLogic() {
    document.addEventListener("click", (e) => {
      const btn = e.target.closest("[data-action='signaler']");
      if (!btn) return;
      stopAllMedia();
      const currentScreen = currentScreenId();
      const screenEl = document.getElementById(currentScreen);
      const audioEl = screenEl ? screenEl.querySelector('audio') : null;
      let audioSrc = "inconnu";
      if (audioEl && audioEl.src) {
        audioSrc = audioEl.src.split('/').pop();
      }
      localStorage.setItem("tempReportData", JSON.stringify({
        screen: currentScreen,
        audio: audioSrc
      }));
      localStorage.setItem("returnScreenAfterReport", currentScreen);
      showScreen("signalement");
    });
    $("signal-oui")?.addEventListener("click", () => {
      console.log("Envoi du signalement au serveur...");
      const reportData = JSON.parse(localStorage.getItem("tempReportData") || "{}");
      const sessionToken = localStorage.getItem("auth_token") || localStorage.getItem("sessionToken");
      fetch('backend/api/report-audio.php', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          session_token: sessionToken,
          audio_source: reportData.audio,
          screen: reportData.screen
        })
      }).then(() => console.log("le signalement a été enregistré en bdd"))
        .catch(err => console.error("Erreur signalement", err));
      localStorage.setItem("lastReport", JSON.stringify({ date: Date.now() }));
      const returnTo = localStorage.getItem("returnScreenAfterReport") || "themes";
      showScreen(returnTo);
      if (typeof afficherFeedback === 'function') afficherFeedback('succes');
    });
    $("signal-non")?.addEventListener("click", () => {
      const returnTo = localStorage.getItem("returnScreenAfterReport") || "themes";
      showScreen(returnTo);
    });
  }
  /* ===================
     6. FLUX PRINCIPAL
  ====================== */
  
  function initMainFlowButtons() {
    $("vers-consentement")?.addEventListener("click", () => {
      if (isUserReady()) navigateTo("themes");
      else showScreen("consentement");
    });
    $("btn-consentement-oui")?.addEventListener("click", () => {
      setConsented();
      showScreen("login-phone");
    });
    $("btn-consentement-non")?.addEventListener("click", () => {
      stopAllMedia();
      const audio = document.getElementById("audio-consentement");
      const icone = document.querySelector("#consentement .icone-consentement i");
      if (icone) {
        icone.className = "fa-solid fa-triangle-exclamation consentement-refus-icone";
      }
      if (audio) {
        audio.src = "assets/audios/consentement-refus.wav";
        safePlay(audio);
      }
      setRefused();
    });
   
    $("vers-totem")?.addEventListener("click", () => navigateTo("totem"));
    $("totem-vers-profil")?.addEventListener("click", () => navigateTo("profil"));
    
    $("vers-themes")?.addEventListener("click", () => {
      
      const phoneTemp = localStorage.getItem("userPhoneTemp");
      const patternTemp = localStorage.getItem(KEY_PATTERN);
      const totemId = localStorage.getItem(KEY_TOTEM);
      
      const profilAge = document.querySelector('#profil-age .carte-choix.actif')?.dataset.profil;
      const profilZone = document.querySelector('#profil-zone .carte-choix.actif')?.dataset.zone;
      const profilCsp = document.querySelector('#profil-csp .carte-choix.actif')?.dataset.csp;
      
      if (!phoneTemp || !patternTemp || !totemId || !profilAge || !profilZone || !profilCsp) {
        if (typeof afficherFeedback === 'function') afficherFeedback('erreur');
        return;
      }
      
      const payload = {
        phone: phoneTemp,
        pattern: patternTemp,
        age: profilAge,
        zone: profilZone,
        csp: profilCsp,
        totem: parseInt(totemId)
      };
      console.log('envoi inscription...', payload);
      
      fetch('backend/api/register.php', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      })
        .then(response => response.json())
        .then(data => {
          console.log('Réponse serveur:', data);
          if (data.success || data.status === "registered" || data.status === "exists") {
            
            if (data.token) {
              localStorage.setItem('auth_token', data.token);
              localStorage.setItem('user_id', data.user_id);
            }
            setUserReady();
            unlockTrophy('bienvenue');
            
            localStorage.removeItem(KEY_PATTERN);
            localStorage.removeItem(KEY_TOTEM);
            
            if (typeof afficherFeedback === 'function') {
              afficherFeedback('succes', () => {
                
                sessionStorage.setItem("skipScreenAudio", "true");
                navigateTo("themes");
              });
              
              setTimeout(() => {
                if (currentScreenId() !== 'themes') {
                  fermerModale('modale-feedback');
                  sessionStorage.setItem("skipScreenAudio", "true");
                  navigateTo("themes");
                  
                  setTimeout(() => {
                    if (typeof afficherTrophee === 'function') afficherTrophee('bienvenue');
                  }, 800);
                }
              }, 1500);
            } else {
              navigateTo("themes");
            }
          } else {
            
            console.error("Erreur serveur :", data);
            if (typeof afficherFeedback === 'function') afficherFeedback('erreur');
          }
        })
        .catch(error => {
          console.error('Erreur Réseau:', error);
          if (typeof afficherFeedback === 'function') afficherFeedback('erreur');
        });
    });
    
    $("themes")?.addEventListener("click", (e) => {
      const themeEl = e.target.closest(".case-theme");
      if (!themeEl) return;
      const theme = themeEl.dataset.theme || "cuisine";
      localStorage.setItem(KEY_THEME, theme);
      navigateTo("exercices");
    });
    
    $("replay-tuto-video")?.addEventListener("click", () => {
      const v = document.querySelector("#accueil video");
      if (v) {
        v.currentTime = 0;
        v.muted = false;
        v.play();
      }
    });
    
    $("btn-forgot-pattern")?.addEventListener("click", () => {
      navigateTo("recovery-totem");
    });
    
    initRecoveryTotemLogic();
  }
  
  
  let selectedRecoveryTotem = null;
  
  function initRecoveryTotemLogic() {
    const totemContainer = document.querySelector('#recovery-totem .grille-totem');
    const verifyBtn = document.getElementById("recovery-verify-totem");
    if (!totemContainer) return;
    totemContainer.addEventListener('click', (e) => {
      const totemItem = e.target.closest('.case-totem');
      if (!totemItem) return;
      
      totemContainer.querySelectorAll('.case-totem').forEach(t => {
        t.classList.remove('actif', 'selected', 'selected-recovery');
      });
      totemItem.classList.add('actif', 'selected', 'selected-recovery');
      
      selectedRecoveryTotem = parseInt(totemItem.dataset.totem);
      console.log("Totem récup choisi :", selectedRecoveryTotem);
    });
    
    if (verifyBtn) {
      
      const newBtn = verifyBtn.cloneNode(true);
      verifyBtn.parentNode.replaceChild(newBtn, verifyBtn);
      newBtn.addEventListener("click", async () => {
        console.log("Clic Vérifier Totem...");
        
        if (!selectedRecoveryTotem) {
          totemContainer.animate([
            { transform: 'translateX(0)' },
            { transform: 'translateX(-10px)' },
            { transform: 'translateX(10px)' },
            { transform: 'translateX(0)' }
          ], { duration: 300 });
          return;
        }
        
        const phone = localStorage.getItem("userPhoneTemp");
        if (!phone) {
          navigateTo("login-phone");
          return;
        }
        
        const iconOriginal = newBtn.innerHTML;
        newBtn.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i>';
        try {
          
          const response = await fetch('backend/api/recover.php', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              action: 'verify_totem',
              phone: phone,
              totem: selectedRecoveryTotem
            })
          });
          const data = await response.json();
          console.log("Réponse serveur Totem:", data);
          if (data.success && data.recovery_token) {
            
            
            localStorage.setItem(KEY_RECOVERY_TOKEN, data.recovery_token);
            afficherFeedback('succes');
            setTimeout(() => {
              fermerModale('modale-feedback');
              navigateTo("recovery-pattern");
            }, 1000);
          } else {
            
            
            
            if (data.status === 'locked') {
              console.warn("le compte est bloqué pendant 30min");
              afficherFeedback('erreur');
              
              newBtn.disabled = true;
              newBtn.classList.add('btn-locked');
              newBtn.innerHTML = '<i class="fa-solid fa-lock"></i>';
              
              const selected = totemContainer.querySelector('.case-totem.selected');
              if (selected) {
                selected.classList.add('error-recovery');
                selected.classList.remove('selected', 'actif', 'selected-recovery');
              }
              return;
            }
            
            afficherFeedback('erreur');
            const selected = totemContainer.querySelector('.case-totem.selected');
            if (selected) {
              selected.classList.add('error-recovery');
              setTimeout(() => {
                selected.classList.remove('error-recovery');
                selected.classList.add('selected-recovery');
              }, 800);
            }
            selectedRecoveryTotem = null;
          }
        } catch (error) {
          console.error('Erreur réseau Totem:', error);
        } finally {
          if (!newBtn.disabled) {
            newBtn.innerHTML = iconOriginal;
          }
        }
      });
    }
  }
  
  let recoveryPatternLock = null;
  let recoveryPatternStep = 1;
  let recoveryFirstPattern = null;
  
  function initRecoveryPatternLock() {
    const container = document.querySelector('#recovery-pattern .boite-schema');
    if (!container) return;
    if (!container.id) container.id = 'recovery-pattern-container';
    if (recoveryPatternLock) {
      const canvas = container.querySelector('canvas');
      if (canvas && canvas.width > 0) {
        recoveryPatternLock.clearPattern();
        return;
      }
      recoveryPatternLock = null;
      if (canvas) canvas.remove();
    }
    
    recoveryPatternLock = new PatternLock(container.id, { gridSize: 3, minPoints: 5 });
    recoveryPatternLock.setOnComplete(async (patternData) => {
      
      let patternSequence = patternData.sequence || patternData.pattern;
      if (Array.isArray(patternSequence)) {
        patternSequence = patternSequence.map(p => (p.index !== undefined ? p.index : p)).join(',');
      } else if (typeof patternSequence === 'object') {
        patternSequence = JSON.stringify(patternSequence);
      } else {
        patternSequence = String(patternSequence);
      }
      console.log('Recovery step:', recoveryPatternStep, 'sequence:', patternSequence);
      
      if (recoveryPatternStep === 1) {
        recoveryFirstPattern = patternSequence;
        recoveryPatternLock.showSuccess();
        
        recoveryPatternStep = 2;
        updateRecoveryPatternStepUI();
        setTimeout(() => recoveryPatternLock.clearPattern(), 600);
      } else if (recoveryPatternStep === 2) {
        
        if (patternSequence === recoveryFirstPattern) {
          
          const phone = localStorage.getItem("userPhoneTemp");
          const recoveryToken = localStorage.getItem(KEY_RECOVERY_TOKEN);
          if (!phone || !recoveryToken) {
            navigateTo("login-phone");
            return;
          }
          try {
            console.log("Envoi du nouveau mot de passe...");
            
            const response = await fetch('backend/api/recover.php', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                action: 'reset_pattern',
                phone: phone,
                pattern: patternSequence,
                recovery_token: recoveryToken
              })
            });
            const text = await response.text();
            let data;
            try { data = JSON.parse(text); } catch (e) { console.error("Erreur JSON:", text); throw e; }
            if (data.success) {
              
              recoveryPatternLock.showSuccess();
              if (typeof afficherFeedback === 'function') afficherFeedback('succes');
              
              authManager.login(phone, patternSequence)
                .then(loginData => {
                  if (loginData.success) {
                    
                    if (loginData.restored_progress) localStorage.setItem('themeProgress', JSON.stringify(loginData.restored_progress));
                    if (loginData.restored_trophies) localStorage.setItem('myTrophies', JSON.stringify(loginData.restored_trophies));
                    if (loginData.restored_stats) {
                      localStorage.setItem('totalRecordingTime', loginData.restored_stats.time);
                      localStorage.setItem(KEY_DONE, loginData.restored_stats.count);
                    }
                    if (loginData.token) localStorage.setItem("auth_token", loginData.token);
                    if (loginData.user_id) localStorage.setItem("user_id", loginData.user_id);
                    setUserReady();
                    
                    localStorage.removeItem(KEY_RECOVERY_TOKEN);
                    resetRecoveryPatternSteps();
                    selectedRecoveryTotem = null;
                    setTimeout(() => {
                      fermerModale('modale-feedback');
                      navigateTo("themes");
                      if (typeof updateDashboardStats === 'function') updateDashboardStats();
                    }, 1000);
                  }
                })
                .catch(() => navigateTo("themes"));
            } else {
              
              console.error("Erreur Serveur:", data.message);
              recoveryPatternLock.showError();
              if (typeof afficherFeedback === 'function') afficherFeedback('erreur');
              resetRecoveryPatternSteps();
              setTimeout(() => recoveryPatternLock.clearPattern(), 800);
            }
          } catch (error) {
            
            console.error('Erreur Réseau:', error);
            recoveryPatternLock.showError();
            if (typeof afficherFeedback === 'function') afficherFeedback('erreur');
            resetRecoveryPatternSteps();
          }
        } else {
          
          recoveryPatternLock.showError();
          if (typeof afficherFeedback === 'function') afficherFeedback('erreur');
          resetRecoveryPatternSteps();
          setTimeout(() => recoveryPatternLock.clearPattern(), 800);
        }
      }
    });
  }
  
  
  function resetRecoveryPatternSteps() {
    recoveryPatternStep = 1;
    recoveryFirstPattern = null;
    updateRecoveryPatternStepUI();
  }
  
  function updateRecoveryPatternStepUI() {
    const dot1 = document.getElementById('recovery-step-dot1');
    const dot2 = document.getElementById('recovery-step-dot2');
    if (!dot1 || !dot2) return;
    dot1.classList.toggle('actif', recoveryPatternStep === 1);
    dot1.classList.toggle('done', recoveryPatternStep === 2);
    dot2.classList.toggle('actif', recoveryPatternStep === 2);
  }
  
  
  let mediaRecorder = null;
  let audioChunks = [];
  let audioBlob = null;
  let audioStream = null;
  let recordingStartTime = null;
  let recordingTimer = null;
  let recordingDuration = 0;
  const MIN_REC_DURATION = 60;
  const MAX_REC_DURATION = 240;
  function initRecordingLogic() {
    const btnMicro = $("bouton-micro");
    const btnTrash = document.querySelector("#micro .bouton-poubelle");
    const btnSend = document.querySelector("#micro .bouton-envoyer");
    if (!btnMicro) return;
    if (btnTrash) btnTrash.classList.add('cache');
    if (btnSend) btnSend.classList.add('cache');
    
    const isSecure = window.isSecureContext;
    const hasGetUserMedia = !!(navigator.mediaDevices && navigator.mediaDevices.getUserMedia);
    
    if (!isSecure || !hasGetUserMedia) {
      console.log("le mode fichier est activé : HTTP ou pas de micro");
      
      const fileInput = document.createElement("input");
      fileInput.type = "file";
      
      fileInput.accept = "audio/*,video/mp4,video/x-m4v,video/*";
      fileInput.capture = "microphone";
      fileInput.className = "input-file-hidden";
      document.body.appendChild(fileInput);
      btnMicro.addEventListener("click", () => {
        fileInput.click();
      });
      
      fileInput.addEventListener("change", (e) => {
        const file = e.target.files[0];
        if (!file) return;
        console.log("Fichier reçu :", file.type, file.name);
        
        const isAudio = file.type.startsWith('audio/') || file.type.startsWith('video/');
        const allowedExtensions = /\.(wav|mp3|m4a|aac|ogg|webm|flac|amr|3gp|mp4)$/i;
        if (!isAudio && !allowedExtensions.test(file.name)) {
          afficherErreurUpload();
          fileInput.value = "";
          return;
        }
        audioBlob = file;
        recordingDuration = 0;
        
        const zonePreview = document.getElementById("zone-preview");
        const lecteur = document.getElementById("lecteur-preview");
        const objectUrl = URL.createObjectURL(file);
        if (lecteur) {
          
          lecteur.onloadedmetadata = function () {
            if (lecteur.duration && lecteur.duration !== Infinity) {
              recordingDuration = lecteur.duration;
              
              let timerEl = document.querySelector("#micro .recording-timer");
              if (!timerEl) {
                timerEl = document.createElement("div");
                timerEl.className = "recording-timer";
                document.querySelector("#micro .zone-centrale-micro").appendChild(timerEl);
              }
              timerEl.textContent = file.name + " (" + Math.round(recordingDuration) + "s)";
            }
          };
          lecteur.src = objectUrl;
        }
        if (zonePreview) {
          zonePreview.classList.remove('cache');
          zonePreview.classList.add('force-flex');
        }
        if (btnTrash) btnTrash.classList.remove('cache');
        if (btnSend) {
          btnSend.classList.remove('cache');
          btnSend.disabled = false;
        }
      });
    } else {
      
      btnMicro.addEventListener("click", toggleRecording);
    }
    if (btnTrash) btnTrash.addEventListener("click", discardRecording);
    if (btnSend) btnSend.addEventListener("click", sendRecording);
  }
  
  async function toggleRecording() {
    const btnMicro = $("bouton-micro");
    if (!btnMicro) return;
    if (mediaRecorder && mediaRecorder.state === "recording") {
      
      stopRecording();
    } else {
      
      await startRecording();
    }
  }
  
  async function startRecording() {
    const btnMicro = $("bouton-micro");
    const btnTrash = document.querySelector("#micro .bouton-poubelle");
    const btnSend = document.querySelector("#micro .bouton-envoyer");
    
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      console.error("getUserMedia non disponible vérifiez le protocole https");
      let timerEl = document.querySelector("#micro .recording-timer");
      if (!timerEl) {
        timerEl = document.createElement("div");
        timerEl.className = "recording-timer";
        timerEl.classList.add('erreur');
        const zone = document.querySelector("#micro .zone-centrale-micro");
        if (zone) zone.appendChild(timerEl);
      }
      timerEl.textContent = "micro non disponible HTTPS requis";
      return;
    }
    try {
      
      audioStream = await navigator.mediaDevices.getUserMedia({
        audio: {
          sampleRate: 16000,
          channelCount: 1,
          echoCancellation: true,
          noiseSuppression: true
        }
      });
      audioChunks = [];
      audioBlob = null;
      recordingDuration = 0;
      const mimeType = MediaRecorder.isTypeSupported('audio/webm;codecs=opus')
        ? 'audio/webm;codecs=opus'
        : MediaRecorder.isTypeSupported('audio/webm')
          ? 'audio/webm'
          : '';
      const options = mimeType ? { mimeType } : {};
      mediaRecorder = new MediaRecorder(audioStream, options);
      mediaRecorder.ondataavailable = (e) => {
        if (e.data.size > 0) audioChunks.push(e.data);
      };
      mediaRecorder.onstop = () => {
        audioBlob = new Blob(audioChunks, { type: mediaRecorder.mimeType || 'audio/webm' });
        console.log('Recording complete:', Math.round(recordingDuration) + 's,', (audioBlob.size / 1024).toFixed(1) + 'KB');
      };
      mediaRecorder.start(1000);
      recordingStartTime = Date.now();
      btnMicro.classList.add("recording");
      btnMicro.querySelector("i").className = "fa-solid fa-stop";
      if (btnTrash) btnTrash.classList.remove('cache');
      if (btnSend) btnSend.classList.remove('cache');
      updateRecordingTimer();
      recordingTimer = setInterval(updateRecordingTimer, 1000);
      setTimeout(() => {
        if (mediaRecorder && mediaRecorder.state === "recording") {
          stopRecording();
        }
      }, MAX_REC_DURATION * 1000);
    } catch (err) {
      console.error("accès microphone refusé :", err);
      let timerEl = document.querySelector("#micro .recording-timer");
      if (!timerEl) {
        timerEl = document.createElement("div");
        timerEl.className = "recording-timer";
        const zone = document.querySelector("#micro .zone-centrale-micro");
        if (zone) zone.appendChild(timerEl);
      }
      timerEl.textContent = err.name === "NotAllowedError" ? "acces micro refuse" : "erreur micro: " + err.message;
      timerEl.classList.add('erreur');
    }
  }
  
  function stopRecording() {
    const btnMicro = $("bouton-micro");
    const btnTrash = document.querySelector("#micro .bouton-poubelle");
    const btnSend = document.querySelector("#micro .bouton-envoyer");
    
    if (mediaRecorder && mediaRecorder.state === "recording") {
      mediaRecorder.stop();
    }
    if (audioStream) {
      audioStream.getTracks().forEach(t => t.stop());
      audioStream = null;
    }
    
    if (recordingTimer) {
      clearInterval(recordingTimer);
      recordingTimer = null;
    }
    recordingDuration = (Date.now() - recordingStartTime) / 1000;
    
    if (btnMicro) {
      btnMicro.classList.remove("recording");
      btnMicro.querySelector("i").className = "fa-solid fa-microphone";
    }
    if (btnSend) {
      btnSend.classList.remove('cache');
      
      if (recordingDuration < MIN_REC_DURATION) {
        btnSend.disabled = true;
        btnSend.title = "enregistrement trop court (minimum " + MIN_REC_DURATION + "s)";
      } else {
        btnSend.disabled = false;
        btnSend.title = "";
      }
    }
    const timerEl = document.querySelector("#micro .recording-timer");
    if (timerEl && recordingDuration < MIN_REC_DURATION) {
      timerEl.textContent = formatTime(Math.round(recordingDuration)) + " / min " + formatTime(MIN_REC_DURATION);
      timerEl.classList.add('erreur');
    }
  }
  
  function discardRecording() {
    const btnTrash = document.querySelector("#micro .bouton-poubelle");
    const btnSend = document.querySelector("#micro .bouton-envoyer");
    const timerEl = document.querySelector("#micro .recording-timer");
    const btnMicro = document.getElementById("bouton-micro");
    audioChunks = [];
    audioBlob = null;
    recordingDuration = 0;
    const hiddenInput = document.querySelector(".input-file-hidden");
    if (hiddenInput) {
      hiddenInput.value = "";
    }
    if (btnTrash) btnTrash.classList.add('cache');
    if (btnSend) btnSend.classList.add('cache');
    if (timerEl) {
      timerEl.textContent = "00:00";
      timerEl.classList.remove('erreur');
    }
    const zonePreview = document.getElementById("zone-preview");
    const lecteur = document.getElementById("lecteur-preview");
    if (zonePreview) zonePreview.classList.add('cache');
    if (lecteur) {
      lecteur.pause();
      lecteur.src = "";
      lecteur.removeAttribute("src");
    }
    
    if (btnMicro) {
      btnMicro.classList.remove('cache');
      btnMicro.disabled = false;
    }
  }
  
  
  function getUnlockedTrophies() {
    return JSON.parse(localStorage.getItem('myTrophies') || '[]');
  }
  /** on enregistre un nouveau trophée en local
  * @param {string} id  = ID unique du trophée
  */
  function unlockTrophy(id) {
    const list = getUnlockedTrophies();
    if (!list.includes(id)) {
      list.push(id);
      localStorage.setItem('myTrophies', JSON.stringify(list));
      console.log("trophée débloqué :", id);
    }
  }
  
  function refreshTrophiesGrid() {
    const list = getUnlockedTrophies();
    document.querySelectorAll('.badge').forEach(el => {
      const id = el.dataset.id;
      const icon = el.querySelector('i');
      if (list.includes(id)) {
        el.classList.remove('locked');
        el.classList.add('unlocked');
      } else {
        el.classList.remove('unlocked');
        el.classList.add('locked');
      }
    });
  }
  /** on vérifie les conditions de victoire
  * @param {string} theme             - thème actuel
  * @param {number} durationSeconds   - durée de l'enregistrement ajouté
  */
  function checkAndUnlockTrophies(theme, durationSeconds) {
    
    let progress = JSON.parse(localStorage.getItem('themeProgress') || '{}');
    if (!progress[theme]) progress[theme] = [];
    const currentEx = parseInt(localStorage.getItem(KEY_EX) || "1");
    
    if (!progress[theme].includes(currentEx)) {
      progress[theme].push(currentEx);
      localStorage.setItem('themeProgress', JSON.stringify(progress));
    }
    
    if (progress[theme].length >= 5) {
      const trophyId = theme;
      const myTrophies = JSON.parse(localStorage.getItem('myTrophies') || '[]');
      if (!myTrophies.includes(trophyId)) {
        unlockTrophy(trophyId);
        setTimeout(() => {
          afficherTrophee(trophyId);
        }, 1500);
      }
    }
    
    let totalTime = parseFloat(localStorage.getItem('totalRecordingTime') || '0');
    totalTime += durationSeconds;
    localStorage.setItem('totalRecordingTime', totalTime.toString());
    if (totalTime >= 600) {
      const myTrophies = JSON.parse(localStorage.getItem('myTrophies') || '[]');
      if (!myTrophies.includes('duree')) {
        unlockTrophy('duree');
        setTimeout(() => {
          afficherTrophee('duree');
        }, 2000);
      }
    }
    
    checkGrandChampion();
  }
  
  function checkGrandChampion() {
    const requiredThemes = ['cuisine', 'histoire', 'arts', 'espaces', 'contes'];
    const myTrophies = JSON.parse(localStorage.getItem('myTrophies') || '[]');
    
    const allThemesDone = requiredThemes.every(t => myTrophies.includes(t));
    if (allThemesDone && !myTrophies.includes('champion')) {
      unlockTrophy('champion');
      setTimeout(() => {
        afficherTrophee('champion');
      }, 4000);
    }
  }
  
  async function sendRecording() {
    if (!audioBlob) {
      afficherErreurUpload();
      return;
    }
    if (recordingDuration < 60) {
      afficherAlerteTropCourt();
      return;
    }
    const sessionToken = localStorage.getItem("sessionToken") || localStorage.getItem("auth_token");
    const theme = localStorage.getItem(KEY_THEME) || "cuisine";
    if (!sessionToken) {
      console.error("No session token found");
      afficherErreurUpload();
      return;
    }
    
    const btnSend = document.querySelector("#micro .bouton-envoyer");
    if (btnSend) {
      btnSend.disabled = true;
      btnSend.querySelector("i").className = "fa-solid fa-spinner fa-spin";
    }
    const formData = new FormData();
    formData.append("session_token", sessionToken);
    formData.append("theme", theme);
    const currentEx = localStorage.getItem(KEY_EX) || "1";
    formData.append("exercise", currentEx);
    formData.append("duration", Math.round(recordingDuration));
    formData.append("audio", audioBlob, "recording.wav");
    try {
      
      const response = await fetch("backend/api/upload-audio.php", {
        method: "POST",
        body: formData
      });
      
      if (response.status === 413) throw new Error("le fichier est trop lourd");
      if (response.status === 401) { performLogout(); return; }
      const text = await response.text();
      let data;
      try { data = JSON.parse(text); }
      catch (e) { throw new Error("Erreur format réponse"); }
      if (data.success) {
        
        const doneCount = parseInt(localStorage.getItem(KEY_DONE) || "0") + 1;
        localStorage.setItem(KEY_DONE, doneCount);
        checkAndUnlockTrophies(theme, recordingDuration);
        
        discardRecording();
        if (typeof afficherFeedback === 'function') afficherFeedback('succes');
        setTimeout(() => {
          fermerModale('modale-feedback');
          navigateTo("exercices");
        }, 1500);
      } else {
        console.error("Upload error:", data);
        afficherErreurUpload();
        const timerEl = document.querySelector("#micro .recording-timer");
        if (timerEl) timerEl.classList.add('erreur');
      }
    } catch (err) {
      console.error("l'upload a échoué:", err);
      afficherErreurUpload();
      const timerEl = document.querySelector("#micro .recording-timer");
      if (timerEl) timerEl.classList.add('erreur');
    } finally {
      if (btnSend) {
        btnSend.disabled = false;
        const icon = btnSend.querySelector("i");
        if (icon) icon.className = "fa-solid fa-paper-plane";
      }
    }
  }
  function updateRecordingTimer() {
    const elapsed = Math.round((Date.now() - recordingStartTime) / 1000);
    let timerEl = document.querySelector("#micro .recording-timer");
    
    if (!timerEl) {
      timerEl = document.createElement("div");
      timerEl.className = "recording-timer";
      const zone = document.querySelector("#micro .zone-centrale-micro");
      if (zone) zone.appendChild(timerEl);
    }
    timerEl.textContent = formatTime(elapsed) + " / " + formatTime(MAX_REC_DURATION);
    if (elapsed < MIN_REC_DURATION) {
      timerEl.classList.add('erreur');
    } else {
      timerEl.classList.remove('erreur');
    }
  }
  
  function formatTime(seconds) {
    const m = Math.floor(seconds / 60);
    const s = seconds % 60;
    return m + ":" + (s < 10 ? "0" : "") + s;
  }
  /* ===================
       7. INITIALISATION
    ====================== */
  function bootInitialScreen() {
    
    localStorage.removeItem('lastScreen');
    
    if (isUserReady()) {
      unlockTrophy('bienvenue');
      
      return navigateTo("themes", false);
    }
    
    
    return navigateTo("accueil", false);
  }
  
  document.addEventListener("DOMContentLoaded", () => {
    
    if (typeof AuthManager !== 'undefined') {
      authManager = new AuthManager('backend/api');
    }
    
    initNavigationActions();
    initScreenAudioButtons();
    initSignalementLogic();
    initProfilAudioByIcon();
    initMainFlowButtons();
    initOptionalScreens();
    initPhoneLogic();
    initPaysSelection();
    initModeSwitchLogic();
    initTotemLogic();
    initPathInteractions();
    initRecordingLogic();
    
    bootInitialScreen();
  });
  
  window.appReset = function () {
    localStorage.clear();
    navStack.length = 0;
    resetPatternSteps();
    bootInitialScreen();
  };
})();