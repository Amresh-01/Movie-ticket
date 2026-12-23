// A stream carries invalidations only. Refresh through the normal authenticated API.
export function watchSeats(url: string, refresh: () => void, needsRetry = () => false) {
  let source: EventSource | undefined;
  let lastSignal = 0;
  let retryAt = 0;
  let startedAt = 0;

  function close() {
    source?.close();
    source = undefined;
    lastSignal = 0;
  }

  function connect() {
    if (!window.EventSource || document.hidden) return;
    startedAt = Date.now();
    retryAt = startedAt + 30000;
    try {
      const stream = new window.EventSource(url);
      source = stream;
      stream.onmessage = event => {
        if (source !== stream) return;
        lastSignal = Date.now();
        if (event.data === 'ready' || event.data === 'changed') refresh();
      };
      stream.onerror = () => {
        if (source !== stream) return;
        close();
        refresh();
      };
    } catch {
      close();
    }
  }

  function visibility() {
    close();
    if (!document.hidden) {
      refresh();
      connect();
    }
  }
  connect();
  const timer = window.setInterval(() => {
    if (document.hidden) return;
    const now = Date.now();
    if (source && now - (lastSignal || startedAt) > 20000) close();
    if (!lastSignal || needsRetry()) refresh();
    if (!source && now >= retryAt) connect();
  }, 3000);
  document.addEventListener('visibilitychange', visibility);
  return () => {
    window.clearInterval(timer);
    document.removeEventListener('visibilitychange', visibility);
    close();
  };
}
