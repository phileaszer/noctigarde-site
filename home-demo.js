(() => {
  const demo = document.querySelector('#demo');
  const content = demo.querySelector('[data-demo-content]');
  const choices = { service: false, tickets: false, planning: false };
  let view = 'overview';

  function render() {
    const en = document.documentElement.lang === 'en';
    const text = (fr, english) => en ? english : fr;
    const items = {
      service: ['Service', text('En service', 'On duty'), 3 + Number(choices.service),
        text('Équipe du soir', 'Evening team'), choices.service ? text('Terminer mon service', 'End my shift') : text('Prendre mon service', 'Start my shift')],
      tickets: ['Tickets', text('Tickets ouverts', 'Open tickets'), 2 - Number(choices.tickets),
        text('Demande d’aide #24', 'Help request #24'), choices.tickets ? text('Rouvrir le ticket', 'Reopen ticket') : text('Fermer le ticket', 'Close ticket')],
      planning: [text('Planning', 'Schedule'), text('Présents', 'Attending'), 8 + Number(choices.planning),
        text('Réunion du vendredi', 'Friday meeting'), choices.planning ? text('Retirer ma présence', 'Withdraw attendance') : text('Je participe', 'Attend')]
    };
    const selected = items[view];
    for (const button of demo.querySelectorAll('[data-demo-view]')) {
      button.setAttribute('aria-pressed', String(button.dataset.demoView === view));
    }
    const rows = selected ? [selected] : Object.values(items);
    content.innerHTML = `
      <header><div><small>${text('Serveur fictif', 'Sample server')}</small>
      <strong>${selected ? selected[0] : text('Communauté Noctigarde', 'Noctigarde community')}</strong></div></header>
      <div class="product-mini-activity">${rows.map(([name, label, count, detail]) =>
        `<div><span class="activity-avatar">${name[0]}</span><p><strong>${label}</strong><small>${detail}</small></p><em>${count}</em></div>`).join('')}</div>
      ${selected ? `<button class="button button-small" type="button" data-demo-toggle>${selected[4]}</button>` : ''}`;
  }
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
