try {
  document.documentElement.dataset.theme = localStorage.getItem('sentinel-site-theme') === 'western' ? 'western' : 'sentinel';
} catch {
  // The default theme also works without browser storage.
}
