export const REFRESH_MS = 30000;

// Runs `load` now, then again in the background every 30 seconds and whenever the user comes
// back to the page. Skips a turn while the page is hidden or the last load is still running.
// Returns a function that stops it.
export const keepFresh = (load) => {
  let busy = false;
  const run = async (background) => {
    if (busy) return;
    busy = true;
    try { await load({ background }); } finally { busy = false; }
  };
  const update = () => { if (!document.hidden) run(true); };

  run(false);
  const timer = setInterval(update, REFRESH_MS);
  window.addEventListener('focus', update);
  document.addEventListener('visibilitychange', update);
  return () => {
    clearInterval(timer);
    window.removeEventListener('focus', update);
    document.removeEventListener('visibilitychange', update);
  };
};
