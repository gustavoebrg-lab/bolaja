try {
  var p = JSON.parse(localStorage.getItem('bolaja:prefs') || '{}'), d = document.documentElement;
  var dark = p.theme === 'escuro' || ((!p.theme || p.theme === 'auto') && matchMedia('(prefers-color-scheme: dark)').matches);
  d.dataset.theme = dark ? 'dark' : 'light';
  if (p.text) d.dataset.text = p.text;
  if (p.contrast) d.dataset.contrast = 'alto';
  if (p.motion) d.dataset.motion = 'reduzir';
} catch (e) { /* usa o padrão */ }
