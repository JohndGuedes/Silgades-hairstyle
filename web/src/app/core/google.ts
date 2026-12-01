let scriptPromise: Promise<void> | null = null;

/** Carrega o Google Identity Services (uma vez só). */
export function loadGis(): Promise<void> {
  scriptPromise ??= new Promise((resolve, reject) => {
    const s = document.createElement('script');
    s.src = 'https://accounts.google.com/gsi/client';
    s.async = true;
    s.onload = () => resolve();
    s.onerror = () => {
      scriptPromise = null;
      reject(new Error('Falha ao carregar Google'));
    };
    document.head.appendChild(s);
  });
  return scriptPromise;
}
