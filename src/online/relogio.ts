// Um relógio que não para quando a aba do host fica escondida: o navegador segura o setInterval da página em 1 vez por
// segundo (ou menos), mas não o de um Worker. Sem Worker, cai no setInterval comum.
export function relogioFirme(ms: number, fn: () => void): () => void {
  let w: Worker | null = null, url = '';
  let t: ReturnType<typeof setInterval> | null = null;
  const comum = () => { t ??= setInterval(fn, ms); };
  try {
    url = URL.createObjectURL(new Blob([`setInterval(()=>postMessage(0),${Math.round(ms)})`], { type: 'text/javascript' }));
    w = new Worker(url);
    w.onmessage = fn;
    w.onerror = () => { w?.terminate(); w = null; comum(); };
  } catch { comum(); }
  return () => { w?.terminate(); if (t) clearInterval(t); if (url) URL.revokeObjectURL(url); };
}
