try {
  const choice = localStorage.getItem('color-scheme');
  document.documentElement.style.colorScheme = choice === 'system' ? 'light dark' : choice === 'dark' ? 'dark' : 'light';
} catch { /* Use the default light scheme when browser storage is unavailable. */ }
