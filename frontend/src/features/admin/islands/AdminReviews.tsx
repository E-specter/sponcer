import { useEffect, useState } from 'react';
import { ReviewStatus, type ProfileRole, type ReviewItem } from '@sponcer/contracts';
import { messageOf } from '../../../components/ui/errors';
import { Field } from '../../../components/ui/Field';
import { Notice } from '../../../components/ui/Notice';
import { EmptyState, ErrorState, Skeleton } from '../../../components/ui/States';
import { Tag, type TagTone } from '../../../components/ui/Tag';
import { formatCount, formatDate } from '../../../lib/labels';
import { decideReview, listReviews } from '../api/admin';

const STATUS_LABEL: Record<ReviewStatus, string> = {
  pending: 'Pendientes',
  approved: 'Aprobadas',
  rejected: 'Rechazadas',
};
const STATUS_TONE: Record<ReviewStatus, TagTone> = {
  pending: 'accion',
  approved: 'exito',
  rejected: 'neutral',
};
const ROLE_WORD: Record<ProfileRole, string> = { creator: 'influencer', brand: 'marca' };

type Choice =
  { id: string; decision: 'approve'; role: ProfileRole } | { id: string; decision: 'reject' };

export default function AdminReviews() {
  const [status, setStatus] = useState<ReviewStatus>('pending');
  const [items, setItems] = useState<ReviewItem[]>([]);
  const [cursor, setCursor] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [reloads, setReloads] = useState(0);
  const [choice, setChoice] = useState<Choice | null>(null);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState<{ text: string; href?: string } | null>(null);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    (async () => {
      try {
        const page = await listReviews(status);
        if (cancelled) return;
        setItems(page.items);
        setCursor(page.nextCursor);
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
  }, [status, reloads]);

  async function more() {
    if (!cursor) return;
    try {
      const page = await listReviews(status, cursor);
      setItems((prev) => [...prev, ...page.items]);
      setCursor(page.nextCursor);
    } catch (e) {
      setError(messageOf(e));
    }
  }

  async function confirm() {
    if (!choice) return;
    setBusy(true);
    try {
      const res = await decideReview(
        choice.id,
        choice.decision === 'approve'
          ? { decision: 'approve', role: choice.role }
          : { decision: 'reject' },
      );
      setItems((prev) => prev.filter((i) => i.id !== res.review.id));
      setDone(
        res.profile
          ? {
              text: `@${res.review.handle} aprobada como ${ROLE_WORD[res.profile.role]}.`,
              href: `/perfil/${res.profile.handle}`,
            }
          : { text: `@${res.review.handle} rechazada.` },
      );
      setChoice(null);
      setError(null);
    } catch (e) {
      setError(messageOf(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="stack" aria-label="Cuentas en revisión manual">
      <Field id="review-status" label="Estado">
        <select
          id="review-status"
          value={status}
          onChange={(e) => {
            setStatus(ReviewStatus.options.find((s) => s === e.target.value) ?? 'pending');
            setChoice(null);
            setDone(null);
          }}
        >
          {ReviewStatus.options.map((s) => (
            <option key={s} value={s}>
              {STATUS_LABEL[s]}
            </option>
          ))}
        </select>
      </Field>
      <div aria-live="polite">
        {done && (
          <Notice kind="success">
            {done.text} {done.href && <a href={done.href}>Ver la ficha</a>}
          </Notice>
        )}
      </div>
      {error && (
        <ErrorState
          message={error}
          onRetry={() => setReloads((n) => n + 1)}
          note="No se cambió nada."
        />
      )}
      {loading && <Skeleton />}
      {!loading && !error && items.length === 0 && (
        <EmptyState message="No hay cuentas con este estado." />
      )}
      {items.map((r) => {
        const s = r.snapshot;
        const asking = choice?.id === r.id ? choice : null;
        return (
          <article key={r.id} className="card stack" aria-labelledby={`rv-${r.id}`}>
            <h3 id={`rv-${r.id}`}>
              {s.fullName || `@${r.handle}`} <span className="muted">@{r.handle}</span>
            </h3>
            <p className="row">
              <Tag tone={STATUS_TONE[r.status]}>{STATUS_LABEL[r.status]}</Tag>
              {s.isVerified && <Tag tone="tinta">Verificada</Tag>}
              <Tag>Cuenta no profesional</Tag>
            </p>
            {s.biography && <p>{s.biography}</p>}
            <dl className="pcard-metrics">
              <div>
                <dt>Seguidores:</dt>
                <dd>{formatCount(s.followers)}</dd>
              </div>
              <div>
                <dt>Siguiendo:</dt>
                <dd>{formatCount(s.following)}</dd>
              </div>
              <div>
                <dt>Publicaciones:</dt>
                <dd>{formatCount(s.postsCount)}</dd>
              </div>
              <div>
                <dt>Categoría:</dt>
                <dd>{s.businessCategory ?? 'Sin categoría'}</dd>
              </div>
              <div>
                <dt>Cargada por:</dt>
                <dd>
                  {r.requestedBy} · {formatDate(r.createdAt)} · rol pedido: {ROLE_WORD[r.role]}
                </dd>
              </div>
            </dl>
            <div>
              <h4>Últimas publicaciones</h4>
              {s.posts.length === 0 ? (
                <p className="small muted">Sin publicaciones guardadas.</p>
              ) : (
                <ul role="list" className="stack">
                  {s.posts.map((p) => (
                    <li key={p.id}>
                      <span>{p.caption || 'Sin texto'}</span>{' '}
                      <span className="small muted">
                        {formatCount(p.likes)} me gusta · {formatCount(p.comments)} comentarios ·{' '}
                        {formatDate(p.postedAt)}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
            {r.decidedAt && (
              <p className="small muted">
                Decidida por {r.decidedBy} el {formatDate(r.decidedAt)}.
              </p>
            )}
            {r.status === 'pending' && !asking && (
              <div className="row">
                <button
                  type="button"
                  className="btn"
                  onClick={() => setChoice({ id: r.id, decision: 'approve', role: 'creator' })}
                >
                  Aprobar como influencer
                </button>
                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={() => setChoice({ id: r.id, decision: 'approve', role: 'brand' })}
                >
                  Aprobar como marca
                </button>
                <button
                  type="button"
                  className="btn btn-danger"
                  onClick={() => setChoice({ id: r.id, decision: 'reject' })}
                >
                  Rechazar
                </button>
              </div>
            )}
            {asking && (
              <div className="stack" role="group" aria-label="Confirmar decisión">
                <Notice kind={asking.decision === 'reject' ? 'error' : 'info'}>
                  {asking.decision === 'approve'
                    ? `Se creará la ficha previa de @${r.handle} como ${ROLE_WORD[asking.role]}, sin otra consulta a Instagram.`
                    : `@${r.handle} se descarta y no vuelve a la cola.`}
                </Notice>
                <div className="row">
                  <button
                    type="button"
                    className={asking.decision === 'reject' ? 'btn btn-danger' : 'btn'}
                    disabled={busy}
                    onClick={confirm}
                  >
                    {asking.decision === 'reject' ? 'Sí, rechazar' : 'Sí, aprobar'}
                  </button>
                  <button
                    type="button"
                    className="btn btn-text"
                    disabled={busy}
                    onClick={() => setChoice(null)}
                  >
                    Cancelar
                  </button>
                </div>
              </div>
            )}
          </article>
        );
      })}
      {cursor && (
        <button type="button" className="btn btn-secondary" onClick={more}>
          Cargar más
        </button>
      )}
    </section>
  );
}
