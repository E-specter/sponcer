import { useEffect, useState } from 'react';
import { AdminRemoveProfileRequest, BRAND, type AdminProfileRow } from '@sponcer/contracts';
import { messageOf } from '../../../components/ui/errors';
import { Field } from '../../../components/ui/Field';
import { Notice } from '../../../components/ui/Notice';
import { EmptyState, ErrorState, Skeleton } from '../../../components/ui/States';
import { Tag } from '../../../components/ui/Tag';
import {
  NICHE_LABEL,
  ROLE_LABEL,
  SIMULATED_LABEL,
  formatCount,
  formatRelative,
} from '../../../lib/labels';
import {
  assignProfile,
  listProfiles,
  refreshProfile,
  removeFictitious,
  removeProfile,
} from '../api/admin';

const PAGE_SIZE = 20;
const COUNT_LIMIT = 50;
const DEMO_ACCOUNTS = [
  { email: `demo@${BRAND.demoDomain}`, kind: 'Empresa' },
  { email: `usuario2@${BRAND.demoDomain}`, kind: 'Empresa' },
  { email: `demo-influencer@${BRAND.demoDomain}`, kind: 'Influencer' },
  { email: `usuario1@${BRAND.demoDomain}`, kind: 'Influencer' },
] as const;

type Pending = { id: string; kind: 'assign' | 'remove' };

export default function AdminInventory() {
  const [q, setQ] = useState('');
  const [source, setSource] = useState('');
  const [role, setRole] = useState('');
  const [owned, setOwned] = useState('');
  // Pila de cursores: la posición 0 es la primera página.
  const [cursors, setCursors] = useState<(string | undefined)[]>([undefined]);
  const [rows, setRows] = useState<AdminProfileRow[]>([]);
  const [next, setNext] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [reloads, setReloads] = useState(0);
  const [pending, setPending] = useState<Pending | null>(null);
  const [email, setEmail] = useState('');
  const [reason, setReason] = useState('');
  const [busyId, setBusyId] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ kind: 'success' | 'error'; text: string } | null>(null);
  const [confirmAll, setConfirmAll] = useState(false);
  const [fictitious, setFictitious] = useState(0);

  const cursor = cursors[cursors.length - 1];
  const reset = () => {
    setCursors([undefined]);
    setPending(null);
  };

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    (async () => {
      try {
        const page = await listProfiles({
          q: q.trim() || undefined,
          source: source || undefined,
          role: role || undefined,
          owned: owned || undefined,
          cursor,
          limit: PAGE_SIZE,
        } as Parameters<typeof listProfiles>[0]);
        if (cancelled) return;
        setRows(page.items);
        setNext(page.nextCursor);
        setError(null);
      } catch (e) {
        if (!cancelled) setError(messageOf(e));
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [q, source, role, owned, cursor, reloads]);

  const reload = () => setReloads((n) => n + 1);

  async function act(id: string, run: () => Promise<string>) {
    setBusyId(id);
    setNotice(null);
    try {
      setNotice({ kind: 'success', text: await run() });
      setPending(null);
      setEmail('');
      setReason('');
      reload();
    } catch (e) {
      setNotice({ kind: 'error', text: messageOf(e) });
    } finally {
      setBusyId(null);
    }
  }

  async function askRemoveAll() {
    try {
      // Cuenta los ficticios vigentes para mostrar cuántos se retirarán.
      const page = await listProfiles({ source: 'ficticio', limit: COUNT_LIMIT });
      setFictitious(page.items.length + (page.nextCursor ? 1 : 0));
      setConfirmAll(true);
    } catch (e) {
      setNotice({ kind: 'error', text: messageOf(e) });
    }
  }

  async function removeAll() {
    await act('all', async () => {
      const { removed } = await removeFictitious();
      setConfirmAll(false);
      reset();
      return `Se retiraron ${removed} perfiles ficticios.`;
    });
  }

  const reasonCheck = AdminRemoveProfileRequest.safeParse({ reason });

  return (
    <section className="card stack" aria-labelledby="inv-title">
      <h2 id="inv-title">Inventario</h2>
      <div className="grid inv-filters">
        <Field id="inv-q" label="Buscar">
          <input
            id="inv-q"
            type="search"
            value={q}
            placeholder="@handle o nombre"
            onChange={(e) => {
              setQ(e.target.value);
              reset();
            }}
          />
        </Field>
        {(
          [
            [
              'inv-source',
              'Fuente',
              source,
              setSource,
              [
                ['real', 'Real'],
                ['ficticio', 'Ficticio'],
              ],
            ],
            [
              'inv-role',
              'Rol',
              role,
              setRole,
              [
                ['creator', 'Influencer'],
                ['brand', 'Marca'],
              ],
            ],
            [
              'inv-owned',
              'Dueño',
              owned,
              setOwned,
              [
                ['true', 'Con dueño'],
                ['false', 'Sin dueño'],
              ],
            ],
          ] as const
        ).map(([id, label, value, set, options]) => (
          <Field key={id} id={id} label={label}>
            <select
              id={id}
              value={value}
              onChange={(e) => {
                set(e.target.value);
                reset();
              }}
            >
              <option value="">Todos</option>
              {options.map(([v, text]) => (
                <option key={v} value={v}>
                  {text}
                </option>
              ))}
            </select>
          </Field>
        ))}
      </div>

      <div className="row">
        {!confirmAll && (
          <button
            type="button"
            className="btn btn-danger"
            disabled={busyId !== null}
            onClick={askRemoveAll}
          >
            Retirar todos los ficticios
          </button>
        )}
      </div>
      {confirmAll && (
        <div className="stack" role="group" aria-label="Confirmar retiro de ficticios">
          <Notice kind="error" title="Esto no se puede deshacer">
            {fictitious === 0
              ? 'No hay perfiles ficticios para retirar.'
              : `Se retirarán ${fictitious >= COUNT_LIMIT ? `más de ${COUNT_LIMIT - 1}` : fictitious} perfiles ficticios, con o sin dueño, y se borrarán sus datos.`}
          </Notice>
          <div className="row">
            <button
              type="button"
              className="btn btn-danger"
              disabled={busyId !== null || fictitious === 0}
              onClick={removeAll}
            >
              Sí, retirar todos
            </button>
            <button type="button" className="btn btn-text" onClick={() => setConfirmAll(false)}>
              Cancelar
            </button>
          </div>
        </div>
      )}

      <div aria-live="polite">{notice && <Notice kind={notice.kind}>{notice.text}</Notice>}</div>
      {error && <ErrorState message={error} onRetry={reload} note="No se cambió nada." />}
      {loading && <Skeleton />}
      {!loading && !error && rows.length === 0 && (
        <EmptyState message="No hay perfiles con estos filtros." />
      )}
      {!error && rows.length > 0 && (
        <div
          className="table-scroll"
          tabIndex={0}
          role="region"
          aria-label="Inventario de perfiles"
        >
          <table>
            <thead>
              <tr>
                <th scope="col">Perfil</th>
                <th scope="col">Rol</th>
                <th scope="col">Fuente</th>
                <th scope="col">Nichos</th>
                <th scope="col">Seguidores</th>
                <th scope="col">Posts</th>
                <th scope="col">Dueño</th>
                <th scope="col">Actualizado</th>
                <th scope="col">Acciones</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => {
                const p = r.profile;
                const busy = busyId === p.id;
                return (
                  <tr key={p.id}>
                    <th scope="row">
                      @{p.handle}
                      <span className="small muted block">{p.fullName}</span>
                    </th>
                    <td>{ROLE_LABEL[p.role]}</td>
                    <td>
                      <Tag tone={r.source === 'real' ? 'exito' : 'neutral'}>
                        {r.source === 'real' ? 'Real' : 'Ficticio'}
                      </Tag>
                    </td>
                    <td>{r.niches.map((n) => NICHE_LABEL[n]).join(', ') || '—'}</td>
                    <td>{formatCount(r.followers)}</td>
                    <td>{r.postsStored}</td>
                    <td>
                      {r.ownerEmail ?? <span className="muted">Sin dueño</span>}
                      {r.simulatedClaim && (
                        <span className="block">
                          <Tag tone="tinta">Simulación</Tag>
                        </span>
                      )}
                    </td>
                    <td>{r.fetchedAt ? formatRelative(r.fetchedAt) : '—'}</td>
                    <td>
                      <div className="row">
                        <a className="btn btn-text" href={`/perfil/${p.handle}`}>
                          Ver ficha
                        </a>
                        <button
                          type="button"
                          className="btn btn-text"
                          disabled={busy}
                          aria-label={`Actualizar @${p.handle}`}
                          onClick={() =>
                            act(p.id, async () => {
                              await refreshProfile(p.id);
                              return `@${p.handle} actualizado desde Instagram.`;
                            })
                          }
                        >
                          {busy && !pending ? 'Actualizando…' : 'Actualizar'}
                        </button>
                        <button
                          type="button"
                          className="btn btn-text"
                          aria-label={`Asignar @${p.handle} a una cuenta demo`}
                          onClick={() => setPending({ id: p.id, kind: 'assign' })}
                        >
                          Asignar
                        </button>
                        <button
                          type="button"
                          className="btn btn-text"
                          aria-label={`Retirar @${p.handle}`}
                          onClick={() => setPending({ id: p.id, kind: 'remove' })}
                        >
                          Retirar
                        </button>
                      </div>
                      {pending?.id === p.id && pending.kind === 'assign' && (
                        <div
                          className="stack inv-panel"
                          role="group"
                          aria-label="Asignar a cuenta demo"
                        >
                          <p className="small">{SIMULATED_LABEL}</p>
                          <Field id={`as-${p.id}`} label="Correo de la cuenta demo">
                            <input
                              id={`as-${p.id}`}
                              type="email"
                              list={`demo-${p.id}`}
                              value={email}
                              onChange={(e) => setEmail(e.target.value)}
                            />
                            <datalist id={`demo-${p.id}`}>
                              {DEMO_ACCOUNTS.filter(
                                (a) => a.kind === (p.role === 'brand' ? 'Empresa' : 'Influencer'),
                              ).map((a) => (
                                <option key={a.email} value={a.email} label={a.kind} />
                              ))}
                            </datalist>
                          </Field>
                          <div className="row">
                            <button
                              type="button"
                              className="btn"
                              disabled={busy || !email.includes('@')}
                              onClick={() =>
                                act(p.id, async () => {
                                  await assignProfile(p.id, email.trim());
                                  return `@${p.handle} asignado a ${email.trim()} (simulación).`;
                                })
                              }
                            >
                              Asignar
                            </button>
                            <button
                              type="button"
                              className="btn btn-text"
                              onClick={() => setPending(null)}
                            >
                              Cancelar
                            </button>
                          </div>
                        </div>
                      )}
                      {pending?.id === p.id && pending.kind === 'remove' && (
                        <div className="stack inv-panel" role="group" aria-label="Confirmar retiro">
                          <Notice kind="error" title="Esto no se puede deshacer">
                            Se borrarán los datos de @{p.handle} y se bloqueará el handle.
                          </Notice>
                          <Field
                            id={`rm-${p.id}`}
                            label="Motivo (obligatorio)"
                            error={
                              reason && !reasonCheck.success ? 'Escribe un motivo.' : undefined
                            }
                          >
                            <input
                              id={`rm-${p.id}`}
                              value={reason}
                              maxLength={500}
                              onChange={(e) => setReason(e.target.value)}
                            />
                          </Field>
                          <div className="row">
                            <button
                              type="button"
                              className="btn btn-danger"
                              disabled={busy || !reasonCheck.success}
                              onClick={() =>
                                act(p.id, async () => {
                                  await removeProfile(p.id, reason.trim());
                                  return `@${p.handle} retirado.`;
                                })
                              }
                            >
                              Sí, retirar
                            </button>
                            <button
                              type="button"
                              className="btn btn-text"
                              onClick={() => setPending(null)}
                            >
                              Cancelar
                            </button>
                          </div>
                        </div>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
      <div className="row">
        <button
          type="button"
          className="btn btn-secondary"
          disabled={cursors.length === 1}
          onClick={() => setCursors((c) => c.slice(0, -1))}
        >
          Anterior
        </button>
        <span className="small muted">Página {cursors.length}</span>
        <button
          type="button"
          className="btn btn-secondary"
          disabled={!next}
          onClick={() => next && setCursors((c) => [...c, next])}
        >
          Siguiente
        </button>
      </div>
    </section>
  );
}
