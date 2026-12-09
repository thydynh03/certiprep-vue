try {
  const choice = localStorage.getItem('color-scheme');
  if (choice === 'light' || choice === 'dark') document.documentElement.style.colorScheme = choice;
} catch { /* Use the system scheme when browser storage is unavailable. */ }
