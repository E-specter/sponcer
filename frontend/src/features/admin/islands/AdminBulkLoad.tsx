import { useRef, useState } from 'react';
import { AdminAddProfileRequest, type ErrorCode, type ProfileRole } from '@sponcer/contracts';
import { ApiError } from '../../../lib/api/bff';
import { Field } from '../../../components/ui/Field';
import { Tag } from '../../../components/ui/Tag';
import { addProfile } from '../api/admin';

interface Entry {
  raw: string;
  handle: string;
  role: ProfileRole;
}
type Outcome = { state: 'ok' } | { state: 'review' } | { state: 'rejected'; reason: string };

const ROLE_WORD: Record<string, ProfileRole> = {
  marca: 'brand',
  brand: 'brand',
  influencer: 'creator',
  creator: 'creator',
};

/** Una línea por cuenta: "@handle" o "@handle, marca|influencer". */
export function parseLines(text: string, fallback: ProfileRole): Entry[] {
  return text
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean)
    .map((raw) => {
      const [handle = '', word = ''] = raw.split(/[,;\s]+/);
      return { raw, handle, role: ROLE_WORD[word.toLowerCase()] ?? fallback };
    });
}

const REASON_BY_DETAIL: Record<string, string> = {
  private: 'Cuenta privada',
  not_professional: 'No es cuenta profesional',
  blocked: 'Excluida (pedido ARCO)',
  removed: 'Excluida (pedido ARCO)',
};
const REASON_BY_CODE: Partial<Record<ErrorCode, string>> = {
  CONFLICT: 'Ya existe',
  NOT_FOUND: 'No existe en Instagram',
  FORBIDDEN: 'Cuenta privada o excluida (pedido ARCO)',
  VALIDATION_ERROR: 'Handle no válido',
  RATE_LIMITED: 'Límite de ingestas alcanzado, reintenta luego',
};

/** Motivo legible a partir del código del error y su `details.reason`, nunca del texto del mensaje. */
export function reasonOf(e: unknown): string {
  if (!(e instanceof ApiError)) return 'Error inesperado de red';
  const detail = (e.details as { reason?: unknown } | null | undefined)?.reason;
  return (
    (typeof detail === 'string' ? REASON_BY_DETAIL[detail] : undefined) ??
    REASON_BY_CODE[e.code] ??
    e.message
  );
}

export default function AdminBulkLoad() {
  const [text, setText] = useState('');
  const [role, setRole] = useState<ProfileRole>('creator');
  const [results, setResults] = useState<{ entry: Entry; outcome: Outcome }[]>([]);
  const [total, setTotal] = useState(0);
  const [running, setRunning] = useState(false);
  const [stopped, setStopped] = useState(false);
  const stop = useRef(false);

  async function run() {
    const entries = parseLines(text, role);
    if (entries.length === 0) return;
    stop.current = false;
    setStopped(false);
    setResults([]);
    setTotal(entries.length);
    setRunning(true);
    // Secuencial a propósito: cada alta es una ingesta de Apify con costo y límite de ritmo.
    for (const entry of entries) {
      if (stop.current) break;
      const parsed = AdminAddProfileRequest.safeParse({ handle: entry.handle, role: entry.role });
      let outcome: Outcome;
      if (!parsed.success) outcome = { state: 'rejected', reason: 'Handle no válido' };
      else {
        try {
          const res = await addProfile(parsed.data);
          outcome = { state: res.status === 'created' ? 'ok' : 'review' };
        } catch (e) {
          outcome = { state: 'rejected', reason: reasonOf(e) };
        }
      }
      setResults((prev) => [...prev, { entry, outcome }]);
    }
    setStopped(stop.current);
    setRunning(false);
  }

  const done = results.length;
  const count = (state: Outcome['state']) =>
    results.filter((r) => r.outcome.state === state).length;

  return (
    <section className="card stack" aria-labelledby="bulk-title">
      <h2 id="bulk-title">Carga masiva</h2>
      <Field
        id="bulk-text"
        label="Lista de cuentas"
        hint='Una por línea: "@cuenta" o "@cuenta, marca" / "@cuenta, influencer".'
      >
        <textarea
          id="bulk-text"
          rows={6}
          value={text}
          disabled={running}
          placeholder={'@cuenta.uno\n@cuenta.dos, marca'}
          onChange={(e) => setText(e.target.value)}
        />
      </Field>
      <Field id="bulk-role" label="Rol por defecto">
        <select
          id="bulk-role"
          value={role}
          disabled={running}
          onChange={(e) => setRole(e.target.value === 'brand' ? 'brand' : 'creator')}
        >
          <option value="creator">Influencer</option>
          <option value="brand">Marca</option>
        </select>
      </Field>
      <div className="row">
        <button type="button" className="btn" disabled={running || !text.trim()} onClick={run}>
          {running ? 'Cargando…' : 'Cargar cuentas'}
        </button>
        {running && (
          <button
            type="button"
            className="btn btn-secondary"
            onClick={() => {
              stop.current = true;
            }}
          >
            Detener
          </button>
        )}
      </div>
      {total > 0 && (
        <div aria-live="polite" className="stack">
          <progress max={total} value={done} aria-label="Progreso de la carga" />
          <p className="small">
            {done} de {total} procesadas · {count('ok')} cargadas · {count('review')} en revisión ·{' '}
            {count('rejected')} rechazadas
            {stopped && ' · Detenido antes de terminar'}
          </p>
          <ul role="list" className="stack">
            {results.map(({ entry, outcome }) => (
              <li key={entry.raw} className="row">
                <span>@{entry.handle.replace(/^@/, '')}</span>
                {outcome.state === 'ok' ? (
                  <Tag tone="exito">Cargado</Tag>
                ) : outcome.state === 'review' ? (
                  <>
                    <Tag tone="accion">En revisión</Tag>
                    <span className="small muted">
                      En revisión manual: cuenta no profesional.{' '}
                      <a href="/admin/revision">Ver la cola</a>
                    </span>
                  </>
                ) : (
                  <>
                    <Tag tone="error">Rechazado</Tag>
                    <span className="small muted">{outcome.reason}</span>
                  </>
                )}
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}
