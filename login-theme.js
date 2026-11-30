try {
  document.documentElement.dataset.theme = localStorage.getItem('sentinel-site-theme') === 'western' ? 'western' : 'sentinel';
  const url = new URL(location.href);
  const preference = localStorage.getItem('sentinel-site-language');
  if (!url.searchParams.has('lang') && ['fr', 'en'].includes(preference) && preference !== document.documentElement.lang) {
    url.searchParams.set('lang', preference);
    location.replace(url.href);
  }
} catch {
  // The default theme also works without browser storage.
}
