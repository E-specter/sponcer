import { useEffect, useId, useRef, useState } from 'react';
import { Alert } from '../../../components/ui/Alert';
import { messageOf } from '../../../components/ui/errors';
import { setMediaKitVisibility } from '../api/panel';

interface Props {
  profileId: string;
  handle: string;
  initial: boolean;
}

/** Interruptor "Publicar mi media kit" con enlace copiable y vista previa. */
export default function MediaKitShare({ profileId, handle, initial }: Props) {
  const [isPublic, setPublic] = useState(initial);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState<string | null>(null);
  const [url, setUrl] = useState(`/mediakit/${handle}`);
  const input = useRef<HTMLInputElement>(null);
  const id = useId();

  // El origen solo existe en el navegador: se completa tras hidratar.
  useEffect(() => {
    setUrl(`${location.origin}/mediakit/${handle}`);
  }, [handle]);

  async function toggle(next: boolean) {
    setBusy(true);
    try {
      const saved = await setMediaKitVisibility(profileId, next);
      setPublic(saved.public);
      setError(null);
    } catch (e) {
      setError(messageOf(e));
    } finally {
      setBusy(false);
    }
  }

  async function copy() {
    try {
      await navigator.clipboard.writeText(url);
      setCopied('Enlace copiado.');
    } catch {
      // Sin permiso de portapapeles: se deja el enlace seleccionado para Ctrl+C.
      input.current?.focus();
      input.current?.select();
      setCopied('Enlace seleccionado: presiona Ctrl+C para copiarlo.');
    }
  }

  return (
    <div className="stack">
      <label className="picker-row" htmlFor={`${id}-sw`}>
        <input
          id={`${id}-sw`}
          type="checkbox"
          role="switch"
          checked={isPublic}
          disabled={busy}
          onChange={(e) => toggle(e.target.checked)}
        />
        <span>
          <strong>Publicar mi media kit</strong>
          <span className="small muted">
            {' '}
            Página pública con tu foto, nichos, métricas de Instagram y tarifas; sin correo ni
            documentos. Puedes ocultarla cuando quieras.
          </span>
        </span>
      </label>
      <div aria-live="polite">{error && <Alert kind="error">{error}</Alert>}</div>
      {isPublic ? (
        <>
          <div className="kit-share">
            <label className="sr-only" htmlFor={`${id}-url`}>
              Enlace de tu media kit
            </label>
            <input
              id={`${id}-url`}
              ref={input}
              readOnly
              value={url}
              onFocus={(e) => e.target.select()}
            />
            <button type="button" className="btn" onClick={copy}>
              Copiar enlace
            </button>
            <a
              className="btn btn-secondary"
              href={`/mediakit/${handle}`}
              target="_blank"
              rel="noopener"
            >
              Vista previa
              <span className="sr-only"> (se abre en otra pestaña)</span>
            </a>
          </div>
          <p className="small muted" aria-live="polite">
            {copied}
          </p>
        </>
      ) : (
        <p className="small muted">Está oculta: nadie con el enlace puede verla.</p>
      )}
    </div>
  );
}
