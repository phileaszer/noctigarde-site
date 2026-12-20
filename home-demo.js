(() => {
  const demo = document.querySelector('#demo');
  const content = demo.querySelector('[data-demo-content]');
  const profile = document.querySelector('[data-demo-profile]');
  let choices = {};
  let view = 'overview';

  function render() {
    const en = document.documentElement.lang === 'en';
    const text = (fr, english) => en ? english : fr;
    const profiles = {
      community: [text('Communauté', 'Community'), text('Équipe du soir', 'Evening team'), text('Réunion du vendredi', 'Friday meeting'), text('Modération', 'Moderation'), ['service','tickets','planning']],
      business: [text('Entreprise', 'Business'), text('Équipe de vente', 'Sales team'), text('Inventaire', 'Inventory'), text('Responsable de magasin', 'Store manager'), ['service','pay','hiring']],
      police: ['Police', text('Patrouille de nuit', 'Night patrol'), text('Briefing de patrouille', 'Patrol briefing'), text('Agent de police', 'Police officer'), ['service','planning','tickets']],
      ems: ['EMS', text('Équipe de garde', 'On-call team'), text('Formation aux secours', 'First aid training'), text('Secouriste', 'First responder'), ['service','hiring','planning']],
      association: [text('Association', 'Association'), text('Bénévoles', 'Volunteers'), text('Collecte de dons', 'Fundraiser'), text('Bénévole', 'Volunteer'), ['planning','hiring','tickets']]
    };
    if (profile.lang !== document.documentElement.lang || !profile.length) {
      const previous = profile.value;
      profile.lang = document.documentElement.lang;
      profile.setAttribute('aria-label', text('Type de serveur', 'Server type'));
      profile.replaceChildren(...Object.entries(profiles).map(([id, [name]]) => new Option(name, id)));
      profile.value = previous || 'community';
    }
    const [name, team, meeting, job, overview] = profiles[profile.value];
    const items = {
      service: ['Service', text('En service', 'On duty'), choices.service ? 4 : 3,
        team, choices.service ? text('Terminer mon service', 'End my shift') : text('Prendre mon service', 'Start my shift')],
      tickets: ['Tickets', text('Tickets ouverts', 'Open tickets'), choices.tickets ? 1 : 2,
        text('Demande d’aide #24', 'Help request #24'), choices.tickets ? text('Rouvrir le ticket', 'Reopen ticket') : text('Fermer le ticket', 'Close ticket')],
      planning: [text('Planning', 'Schedule'), text('Présents', 'Attending'), choices.planning ? 9 : 8,
        meeting, choices.planning ? text('Retirer ma présence', 'Withdraw attendance') : text('Je participe', 'Attend')],
      hiring: [text('Recrutements', 'Recruitment'), text('Entretiens prévus', 'Interviews scheduled'), choices.hiring ? 3 : 2,
        job, choices.hiring ? text('Annuler l’entretien', 'Cancel interview') : text('Planifier un entretien', 'Schedule interview')],
      pay: [text('Salaires', 'Salaries'), text('Reste à verser', 'Outstanding'), choices.pay ? '0 $' : '240 $',
        text('12 h à 20 $/h', '12 h at $20/h'), choices.pay ? text('Annuler le versement', 'Undo payment') : text('Marquer comme versé', 'Mark as paid')],
      moderation: [text('Modération', 'Moderation'), text('Messages signalés', 'Flagged messages'), choices.moderation ? 0 : 1,
        text('Invitation externe', 'External invite'), choices.moderation ? text('Rouvrir le signalement', 'Reopen report') : text('Classer le signalement', 'Resolve report')]
    };
    const selected = items[view];
    for (const button of demo.querySelectorAll('[data-demo-view]')) {
      button.setAttribute('aria-pressed', String(button.dataset.demoView === view));
    }
    const rows = selected ? [selected] : overview.map(key => items[key]);
    content.innerHTML = `
      <header><div><small>${text('Serveur fictif', 'Sample server')}</small>
      <strong>${selected ? selected[0] : name + ' Noctigarde'}</strong></div></header>
      <div class="product-mini-activity">${rows.map(([name, label, count, detail]) =>
        `<div><span class="activity-avatar">${name[0]}</span><p><strong>${label}</strong><small>${detail}</small></p><em>${count}</em></div>`).join('')}</div>
      ${selected ? `<button class="button button-small" type="button" data-demo-toggle>${selected[4]}</button>` : ''}`;
  }
  profile.onchange = () => { view = 'overview'; choices = {}; render(); };
  demo.addEventListener('click', event => {
    const next = event.target.closest('[data-demo-view]')?.dataset.demoView;
    if (next) view = next;
    else if (event.target.closest('[data-demo-toggle]')) choices[view] = !choices[view];
    else return;
    render();
    if (!next) content.querySelector('[data-demo-toggle]').focus({ preventScroll: true });
  });
  window.addEventListener('sentinel:site-language-change', render);
  render();

  const stats = document.querySelector('[data-public-totals]');
  const local = ['127.0.0.1', 'localhost', 'dashboard.noctigarde.fr'].includes(location.hostname);
  fetch((local ? '' : 'https://dashboard.noctigarde.fr') + '/api/status', { credentials: 'omit' })
    .then(response => response.ok ? response.json() : null)
    .then(payload => {
      const status = payload?.status;
      if (!status?.botOnline || !status.activity) return;
      const values = { guildCount: status.guildCount, ...status.activity };
      for (const field of stats.querySelectorAll('[data-total]')) {
        const value = values[field.dataset.total];
        if (!Number.isSafeInteger(value) || value < 0) return;
        field.textContent = value.toLocaleString(document.documentElement.lang);
      }
      stats.hidden = false;
    }).catch(() => {});
})();
