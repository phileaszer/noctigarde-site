(() => {
  const STORAGE_KEY = 'sentinel-site-language';
  const textOriginals = new WeakMap();
  const titleOriginal = document.title;
  let isTranslating = false;

  const { en, placeholderEn } = window.NoctigardeI18nData || { en: {}, placeholderEn: {} };

  let normalizedTranslations = null;

  function normalizeTranslationKey(value) {
    return String(value ?? '')
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[’‘]/g, "'")
      .replace(/[“”]/g, '"')
      .replace(/…/g, '...')
      .replace(/[–—]/g, '-')
      .replace(/&#10;/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
  }

  function getNormalizedTranslation(value) {
    if (!normalizedTranslations) {
      normalizedTranslations = new Map();

      for (const [key, translated] of [...Object.entries(en), ...Object.entries(placeholderEn)]) {
        normalizedTranslations.set(normalizeTranslationKey(key), translated);
      }
    }

    return normalizedTranslations.get(normalizeTranslationKey(value));
  }

  function currentLanguage() {
    const saved = localStorage.getItem(STORAGE_KEY);
    if (saved === 'fr' || saved === 'en') return saved;
    return navigator.language?.toLowerCase().startsWith('en') ? 'en' : 'fr';
  }

  function translateValue(value, language) {
    if (language === 'fr') {
      const match = /^(\d+(?: \/ \d+)?) ((?:membre|information|question|ticket|session|période|idée|détection|agent|salaire|appareil|avertissement|dossier|créneau)(?:\(s\)|\(x\)))( archivée\(s\)| actif\(s\)| connecté\(s\)| en cours| aujourd’hui| prêt\(s\) à synchroniser dans une feuille unique\.| · (?:Ouvert|Fermé))?$/.exec(value);
      if (!match) return value;
      const plural = parseInt(match[1], 10) > 1;
      return value.replace(/\(([sx])\)/g, plural ? '$1' : '');
    }
    const exact = en[value] || placeholderEn[value];
    if (exact) return exact;
    const counted = /^(\d+) (.+)$/.exec(value);
    if (counted) {
      const plurals = {
        'membre(s)': ['member', 'members'],
        'agent(s)': ['agent', 'agents'],
        'salaire(s)': ['salary', 'salaries'],
        'créneau(x)': ['event', 'events'],
        'avertissement(s) actif(s)': ['active warning', 'active warnings'],
        'dossier(s) en cours': ['open ticket', 'open tickets'],
        'question(s)': ['question', 'questions'],
        'ticket(s)': ['ticket', 'tickets'],
        'session(s)': ['session', 'sessions'],
        'période(s) archivée(s)': ['archived period', 'archived periods'],
        'idée(s)': ['idea', 'ideas'],
        'détection(s) aujourd’hui': ['detection today', 'detections today']
      }[counted[2]];
      if (Array.isArray(plurals)) return `${counted[1]} ${plurals[counted[1] === '1' ? 0 : 1]}`;
      const suffix = en[counted[2]];
      if (typeof suffix === 'string') return `${counted[1]} ${suffix}`;
    }
    const normalized = getNormalizedTranslation(value);
    if (normalized) return normalized;
    const normalizedValue = normalizeTranslationKey(value);
    const embeds = /^Embeds actifs : (\d+\/\d+)\. Disponibles : (\d+)\. Modifications illimitées\.$/.exec(value);
    if (embeds) return `Active embeds: ${embeds[1]}. Remaining: ${embeds[2]}. Unlimited edits.`;
    const panels = /^Panneaux publiés : (\d+\/\d+)\. Disponibles : (\d+)\. Historique visible : (\d+) tickets\.$/.exec(value);
    if (panels) return `Published panels: ${panels[1]}. Remaining: ${panels[2]}. Visible history: ${panels[3]} tickets.`;
    const incident = /^Incident technique (INC-[A-Z0-9-]+) en cours d'analyse\.$/.exec(normalizedValue);
    if (incident) return `Technical incident ${incident[1]} is under investigation.`;
    const archiveCount = /^(\d+ \/ \d+) période\(s\) archivée\(s\)$/.exec(value);
    if (archiveCount) return archiveCount[1] + ' archived periods';
    const planningId = /^(Creneau|Candidature) #(\d+)$/.exec(normalizedValue);
    if (planningId) return `${planningId[1] === 'Creneau' ? 'Event' : 'Application'} #${planningId[2]}`;
    const answers = /^(\d+) (disponibles|incertains|indisponibles)$/.exec(normalizedValue);
    if (answers) return answers[1] + ' ' + ({ disponibles: 'available', incertains: 'maybe', indisponibles: 'unavailable' })[answers[2]];
    const campaign = /^(\d+) question\(s\) · (Ouvert|Ferme)$/.exec(normalizedValue);
    if (campaign) return `${campaign[1]} question${campaign[1] === '1' ? '' : 's'} · ${campaign[2] === 'Ouvert' ? 'Open' : 'Closed'}`;
    const devices = /^(\d+) appareil\(s\) connecte\(s\)$/.exec(normalizedValue);
    if (devices) return `${devices[1]} connected device${devices[1] === '1' ? '' : 's'}`;
    const shifts = /^(\d+) creneau\(x\) pret\(s\) a synchroniser dans une feuille unique\.$/.exec(normalizedValue);
    if (shifts) return `${shifts[1]} shift${shifts[1] === '1' ? '' : 's'} ready to sync to one spreadsheet.`;
    if (value.startsWith('Dernière utilisation : ')) return 'Last used: ' + translateValue(value.slice('Dernière utilisation : '.length), language);

    let match = /^Gratuit : (\d+)\/(\d+) embeds actifs utilises\. Restant : (\d+)\. Modifications illimitees\.$/.exec(normalizedValue);
    if (match) return `Free: ${match[1]}/${match[2]} active embeds used. Remaining: ${match[3]}. Unlimited edits.`;

    match = /^Commande copiee : (.+)$/.exec(normalizedValue);
    if (match) return `Command copied: ${match[1]}`;

    match = /^#(.+) - (.+)$/.exec(normalizedValue);
    if (match) return `#${match[1]} - ${match[2]}`;

    match = /^(\d+) entree\(s\) affichee\(s\)$/.exec(normalizedValue);
    if (match) return `${match[1]} displayed entr${match[1] === '1' ? 'y' : 'ies'}`;

    match = /^(\d+) creneau\(x\) a venir\. Choisis une feuille de calcul ou ton calendrier\.$/.exec(normalizedValue);
    if (match) return `${match[1]} upcoming shift${match[1] === '1' ? '' : 's'}. Choose a spreadsheet or your calendar.`;

    match = /^Actuel : (.+)\. Diffusion : (.+)\.$/.exec(normalizedValue);
    if (match) return `Current: ${translateValue(match[1], language)}. Delivery: ${translateValue(match[2], language)}.`;

    match = /^Actuel : (.+)$/.exec(normalizedValue);
    if (match) return `Current: ${translateValue(match[1], language)}`;

    match = /^Affichage limite aux (\d+) derniers (tickets|dossiers)(?: visibles)? (?:pour|sur) ce serveur\.$/.exec(normalizedValue);
    if (match) return `Display limited to the latest ${match[1]} ${match[2] === 'tickets' ? 'tickets' : 'disciplinary cases'} for this server.`;

    match = /^(\d+) copie\(s\)$/.exec(normalizedValue);
    if (match) return `${match[1]} cop${match[1] === '1' ? 'y' : 'ies'}`;

    match = /^(\d+) ligne\(s\)$/.exec(normalizedValue);
    if (match) return `${match[1]} line${match[1] === '1' ? '' : 's'}`;

    match = /^(\d+) lot\(s\) consultable\(s\)$/.exec(normalizedValue);
    if (match) return `${match[1]} available batch${match[1] === '1' ? '' : 'es'}`;

    match = /^(\d+) objet\(s\) · plafond (.+)$/.exec(normalizedValue);
    if (match) return `${match[1]} object${match[1] === '1' ? '' : 's'} · limit ${match[2]}`;

    match = /^(\d+) objet\(s\) · (.+)$/.exec(normalizedValue);
    if (match) return `${match[1]} object${match[1] === '1' ? '' : 's'} · ${match[2]}`;

    match = /^(\d+) ouvert\(s\)$/.exec(normalizedValue);
    if (match) return `${match[1]} open`;

    match = /^(\d+) quotidiennes · (\d+) hebdomadaires · (\d+) mensuelles$/.exec(normalizedValue);
    if (match) return `${match[1]} daily · ${match[2]} weekly · ${match[3]} monthly`;

    match = /^(\d+) serveur\(s\)$/.exec(normalizedValue);
    if (match) return `${match[1]} server${match[1] === '1' ? '' : 's'}`;

    match = /^(\d+) signalement\(s\) dans le registre recent\.$/.exec(normalizedValue);
    if (match) return `${match[1]} report${match[1] === '1' ? '' : 's'} in the recent register.`;

    match = /^(\d+)\/(\d+) mot\(s\) configures\.$/.exec(normalizedValue);
    if (match) return `${match[1]}/${match[2]} configured word${match[1] === '1' ? '' : 's'}.`;

    match = /^#(.+) · sanction #(.+) · membre (.+)$/.exec(normalizedValue);
    if (match) return `#${match[1]} · sanction #${match[2]} · member ${match[3]}`;

    match = /^Controle #(.+)$/.exec(normalizedValue);
    if (match) return `Check #${match[1]}`;

    match = /^(.+) · controle #(.+)$/.exec(normalizedValue);
    if (match) return `${translateValue(match[1], language)} · check #${match[2]}`;

    match = /^(.+) · simulation uniquement$/.exec(normalizedValue);
    if (match) return `${match[1]} · simulation only`;

    match = /^(.+) au (.+)e avertissement$/.exec(normalizedValue);
    if (match) return `${translateValue(match[1], language)} at warning ${match[2]}`;

    match = /^(.+) message\(s\) · (.+) retire\(s\)$/.exec(normalizedValue);
    if (match) return `${match[1]} message(s) · ${match[2]} removed`;

    match = /^(.+) messages, (.+) pieces jointes et (.+) contenus integres\.$/.exec(normalizedValue);
    if (match) return `${match[1]} messages, ${match[2]} attachments, and ${match[3]} embeds.`;

    match = /^Archive #(.+) · (.+) · (.+)$/.exec(normalizedValue);
    if (match) return `Archive no. ${match[1]} · ${match[2]} · ${translateValue(match[3], language)}`;

    match = /^Dernier controle : (.+)$/.exec(normalizedValue);
    if (match) return `Latest check: ${match[1]}`;

    match = /^Prochain envoi : (.+)$/.exec(normalizedValue);
    if (match) return `Next delivery: ${match[1]}`;

    match = /^(.+) entree\(s\) · (.+)$/.exec(normalizedValue);
    if (match) return `${match[1]} entries · ${match[2]}`;

    match = /^(.+) · demande par (.+) · (.+)$/.exec(normalizedValue);
    if (match) return `${match[1]} · requested by ${match[2]} · ${match[3]}`;

    match = /^(.+) · (.+) occurrence\(s\) · (.+)$/.exec(normalizedValue);
    if (match) return `${match[1]} · ${match[2]} occurrence${match[2] === '1' ? '' : 's'} · ${match[3]}`;

    match = /^Une validation reste valable cinq minutes dans cette session\. Codes de secours restants : (.+)\.$/.exec(normalizedValue);
    if (match) return `A verification remains valid for five minutes in this session. Recovery codes remaining: ${match[1]}.`;

    match = /^(.+) information\(s\)$/.exec(normalizedValue);
    if (match) return `${match[1]} item${match[1] === '1' ? '' : 's'}`;

    match = /^(Avertissement ajoute|Timeout applique|Timeout retire|Membre expulse|Ban temporaire programme|Utilisateur banni|Utilisateur debanni)\. Cas #(\d+)\.(.*)$/.exec(normalizedValue);
    if (match) {
      const action = {
        'Avertissement ajoute': 'Warning issued', 'Timeout applique': 'Timeout applied',
        'Timeout retire': 'Timeout removed', 'Membre expulse': 'Member kicked',
        'Ban temporaire programme': 'Temporary ban scheduled', 'Utilisateur banni': 'User banned',
        'Utilisateur debanni': 'User unbanned'
      }[match[1]];
      const details = match[3].replace('Sanction automatique appliquee : ', 'Automatic action applied: ')
        .replace('La sanction automatique a echoue et a ete journalisee.', 'The automatic action failed and was logged.');
      return action + '. Case #' + match[2] + '.' + details;
    }
    match = /^Place mon rôle au-dessus de “(.+)”, puis réessaie\.$/.exec(value);
    if (match) return 'Move my role above “' + match[1] + '”, then try again.';
    match = /^Ajoute la permission “(.+)” au rôle Noctigarde \((.+)\), puis réessaie\.$/.exec(value);
    if (match) return 'Give the Noctigarde role (' + match[2] + ') the “' + translateValue(match[1], language) + '” permission and try again.';

    match = /^Cas #(.+)$/.exec(normalizedValue);
    if (match) return `Case #${match[1]}`;

    match = /^Ticket #(.+) · (.+)$/.exec(normalizedValue);
    if (match) return `Ticket no. ${match[1]} · ${translateValue(match[2], language)}`;

    match = /^Creee par (.+) · un autre responsable doit la valider$/.exec(normalizedValue);
    if (match) return `Created by ${match[1]} · another manager must approve it`;

    match = /^Nouveau salon : #(.+) · ID (.+)$/.exec(normalizedValue);
    if (match) return `New channel: #${match[1]} · ID ${match[2]}`;

    match = /^Retirer le role (.+) de la categorie (.+)$/.exec(normalizedValue);
    if (match) return `Remove role ${match[1]} from category ${match[2]}`;

    match = /^Seuil (.+) :$/.exec(normalizedValue);
    if (match) return `Threshold ${match[1]}:`;

    match = /^Validee par (.+) le (.+)$/.exec(normalizedValue);
    if (match) return `Approved by ${match[1]} on ${match[2]}`;

    match = /^(\d+)\/(\d+) etapes pretes$/.exec(normalizedValue);
    if (match) return `${match[1]}/${match[2]} steps ready`;

    match = /^(\d+)\/5 a finaliser$/.exec(normalizedValue);
    if (match) return `${match[1]}/5 to finish`;

    match = /^Derniere lecture : (.+)$/.exec(normalizedValue);
    if (match) return `Last checked: ${match[1]}`;

    match = /^Action Noctigarde depuis bouton Discord\.$/.exec(normalizedValue);
    if (match) return 'Noctigarde action from a Discord button.';

    match = /^Action Noctigarde depuis commande Discord\.$/.exec(normalizedValue);
    if (match) return 'Noctigarde action from a Discord command.';

    match = /^Action Noctigarde depuis une commande texte Discord\.$/.exec(normalizedValue);
    if (match) return 'Noctigarde action from a Discord text command.';

    match = /^Embed Noctigarde envoye dans #(.+)\. ID : (.+)\. Quota Premium : acces illimite aux embeds\.$/.exec(normalizedValue);
    if (match) return `Noctigarde embed sent in #${match[1]}. ID: ${match[2]}. Unlimited embed access.`;

    match = /^Paie RP archivee pour (.+)\.$/.exec(normalizedValue);
    if (match) return `Salary register archived for ${match[1]}.`;

    match = /^Embed Noctigarde (.+) supprime\.$/.exec(normalizedValue);
    if (match) return `Noctigarde embed ${match[1]} deleted.`;

    match = /^Embed Noctigarde (.+) modifie\.$/.exec(normalizedValue);
    if (match) return `Noctigarde embed ${match[1]} edited.`;

    match = /^Profil serveur mis a jour : (.+)\.$/.exec(normalizedValue);
    if (match) return `Server profile updated: ${match[1]}.`;

    match = /^Panneau de service publie dans #(.+)\.$/.exec(normalizedValue);
    if (match) return `Duty desk published in #${match[1]}.`;

    match = /^Salon statut Noctigarde configure : #(.+)\.$/.exec(normalizedValue);
    if (match) return `Noctigarde status channel configured: #${match[1]}.`;

    match = /^Les nouveautes officielles Noctigarde pourront etre envoyees dans le salon statut\.$/.exec(normalizedValue);
    if (match) return 'Official Noctigarde updates can be sent to the status channel.';

    match = /^Paie RP mise a jour : (.+)\.$/.exec(normalizedValue);
    if (match) return `Salary settings updated: ${match[1]}.`;

    match = /^Bureau d'accueil Noctigarde publie dans #(.+)\.$/.exec(normalizedValue);
    if (match) return `Noctigarde welcome desk published in #${match[1]}.`;

    match = /^❌ Couleur invalide\. Utilise (.+)$/.exec(normalizedValue);
    if (match) return `❌ Invalid color. Use ${match[1]}`;

    return value;
  }

  function preserveWhitespace(original, translated) {
    const leading = original.match(/^\s*/)?.[0] || '';
    const trailing = original.match(/\s*$/)?.[0] || '';
    return `${leading}${translated}${trailing}`;
  }

  function shouldSkip(node) {
    const element = node.nodeType === Node.TEXT_NODE ? node.parentElement : node;
    if (!element) return true;
    return Boolean(element.closest('script, style, .language-switch, [data-i18n-ignore]'));
  }

  function translateText(node, language) {
    if (!node.nodeValue.trim() || shouldSkip(node)) return;
    if (!textOriginals.has(node)) textOriginals.set(node, node.nodeValue);
    const original = textOriginals.get(node);
    const next = preserveWhitespace(original, translateValue(original.trim(), language));
    if (node.nodeValue !== next) node.nodeValue = next;
  }

  function translateTextNodes(language, root = document.body) {
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    let node = walker.nextNode();

    while (node) {
      translateText(node, language);
      node = walker.nextNode();
    }
  }

  function translateAttributes(language, root = document) {
    const attrs = ['placeholder', 'aria-label', 'alt', 'title', 'content', 'data-tooltip', 'label'];
    const selector = '[placeholder], [aria-label], [alt], [title], meta[content], [data-tooltip], optgroup[label]';
    const translate = element => {
      if (shouldSkip(element)) return;
      attrs.forEach((attr) => {
        if (!element.hasAttribute(attr)) return;
        const key = `i18nOriginal${attr.replace(/-([a-z])/g, (_, letter) => letter.toUpperCase())}`;

        if (!element.dataset[key]) {
          element.dataset[key] = element.getAttribute(attr) || '';
        }

        const original = element.dataset[key];
        const next = language === 'fr' ? original : translateValue(original, language);
        if (element.getAttribute(attr) !== next) element.setAttribute(attr, next);
      });
    };
    if (root.matches?.(selector)) translate(root);
    root.querySelectorAll(selector).forEach(translate);
  }

  function renderLanguageSwitch(language) {
    let switcher = document.querySelector('.language-switch');
    const host = document.querySelector('.header-actions, .not-found, .public-planning-header, .diagnostic-public-shell');

    if (!host) return;

    if (!switcher) {
      switcher = document.createElement('div');
      switcher.className = 'language-switch';
      switcher.innerHTML = `
        <button type="button" data-lang-choice="fr">FR</button>
        <button type="button" data-lang-choice="en">EN</button>
      `;
      host.prepend(switcher);
      switcher.addEventListener('click', (event) => {
        const button = event.target.closest('[data-lang-choice]');
        if (!button) return;
        setLanguage(button.dataset.langChoice);
      });
    }

    switcher.setAttribute('aria-label', language === 'en' ? 'Language' : 'Langue');
    switcher.querySelectorAll('[data-lang-choice]').forEach((button) => {
      button.classList.toggle('is-active', button.dataset.langChoice === language);
      button.setAttribute('aria-pressed', String(button.dataset.langChoice === language));
    });
  }

  function applyLanguage(language) {
    if (isTranslating) return;
    isTranslating = true;

    document.documentElement.lang = language;
    document.title = language === 'fr' ? titleOriginal : translateValue(titleOriginal, language);
    renderLanguageSwitch(language);
    translateAttributes(language);
    translateTextNodes(language);

    isTranslating = false;
  }

  function setLanguage(language) {
    localStorage.setItem(STORAGE_KEY, language);
    applyLanguage(language);
    window.dispatchEvent(new CustomEvent('sentinel:site-language-change', {
      detail: { language }
    }));
  }

  const pending = new Set();
  function scheduleTranslation(records) {
    const scheduled = pending.size > 0;
    for (const record of records) {
      if (!record.addedNodes.length || shouldSkip(record.target)) continue;
      for (const node of record.addedNodes) {
        if (node.nodeType === Node.ELEMENT_NODE || node.nodeType === Node.TEXT_NODE) pending.add(node);
      }
    }
    if (scheduled || !pending.size) return;
    requestAnimationFrame(() => {
      const language = currentLanguage();
      const batch = new Set(pending);
      pending.clear();
      for (const node of batch) {
        if (!node.isConnected) continue;
        let parent = node.parentElement;
        while (parent && !batch.has(parent)) parent = parent.parentElement;
        if (parent) continue;
        if (node.nodeType === Node.TEXT_NODE) translateText(node, language);
        else if (!shouldSkip(node)) {
          translateAttributes(language, node);
          translateTextNodes(language, node);
        }
      }
    });
  }

  // Dynamic widgets own their labels and user-entered content. Only keep live bindings.
  const localized = new WeakMap();
  window.NoctigardeI18n = {
    bind(element, render) {
      element.dataset.localized = '';
      localized.set(element, render);
      render();
    },
    apply: () => applyLanguage(currentLanguage()),
    setLanguage,
    error(message) {
      const messages = {
        'Failed to fetch': ['Connexion interrompue. Vérifie ta connexion et réessaie.', 'Connection interrupted. Check your connection and try again.'],
        'Internal server error.': ['Noctigarde a rencontré un problème. Réessaie dans un instant.', 'Something went wrong. Try again in a moment.'],
        'Missing Permissions': ['Vérifie les permissions de Noctigarde dans ce salon.', 'Check Noctigarde’s permissions in this channel.'],
        'Missing Access': ['Noctigarde n’a plus accès à cette ressource. Vérifie ses accès.', 'Noctigarde cannot access this resource. Check its permissions.'],
        'Unknown interaction': ['Cette action a expiré. Relance-la sur Discord.', 'This action expired. Try again on Discord.'],
        'Unknown Message': ['Ce message Discord a déjà été supprimé ou déplacé.', 'This Discord message was already removed or moved.'],
        'Unknown Role': ['Ce rôle n’existe plus. Choisis un autre rôle.', 'This role no longer exists. Choose another role.'],
        'Unknown Member': ['Ce membre ne fait plus partie du serveur.', 'This member is no longer on the server.'],
        'Login required.': ['Connecte-toi avec Discord pour continuer.', 'Sign in with Discord to continue.'],
        'Invalid security token.': ['Actualise la page puis reconnecte-toi si nécessaire.', 'Refresh the page and sign in again if needed.']
      };
      const pair = /^(?:Erreur|Error|HTTP) 50[0234]$/.test(message)
        ? ['Service momentanément indisponible. Réessaie dans un instant.', 'Service temporarily unavailable. Try again in a moment.']
        : messages[message];
      return Array.isArray(pair) ? pair[currentLanguage() === 'en' ? 1 : 0] : null;
    },
    translate: (value) => translateValue(value, currentLanguage())
  };

  applyLanguage(currentLanguage());

  window.addEventListener('sentinel:site-language-change', () => {
    document.querySelectorAll('[data-localized]').forEach(element => localized.get(element)?.());
  });

  const observer = new MutationObserver(scheduleTranslation);
  observer.observe(document.body, {
    childList: true,
    subtree: true
  });
})();
