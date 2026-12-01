import { useEffect, useState } from 'react';
import type { CampaignMetrics as Metrics, CampaignMetricsSummary } from '@sponcer/contracts';
import { EmptyState, ErrorState, Skeleton } from '../../../components/ui/States';
import { Tag } from '../../../components/ui/Tag';
import { messageOf } from '../../../components/ui/errors';
import {
  CAMPAIGN_STATUS_LABEL,
  QUOTE_STATUS_LABEL,
  formatCompact,
  formatPen,
} from '../../../lib/labels';
import { loadCampaignMetrics } from '../api/campaigns';
import { STATUS_TONE } from './CampaignsPanel';

const PERCENT = 100;
const STATUS_ORDER = [
  'draft',
  'sent',
  'negotiating',
  'accepted',
  'completed',
  'rejected',
  'cancelled',
] as const;

const pct = (rate: number | null): string =>
  rate === null ? 'Sin decididas' : `${Math.round(rate * PERCENT)} %`;

/** Barra de progreso con texto equivalente: el relleno es decorativo, el dato va en palabras. */
function BudgetBar({ committed, budget }: { committed: number; budget: number | null }) {
  const text =
    budget === null
      ? `${formatPen(committed)} comprometidos (sin presupuesto definido)`
      : `${formatPen(committed)} comprometidos de ${formatPen(budget)} (${Math.round((committed / Math.max(budget, 1)) * PERCENT)} %)`;
  const share = budget ? Math.min(1, committed / budget) : 0;
  return (
    <div>
      <div className="mbar" role="img" aria-label={text}>
        <span className="mbar-fill" style={{ inlineSize: `${share * PERCENT}%` }} />
      </div>
      <p className="small muted">{text}</p>
    </div>
  );
}

function StatusBar({ byStatus, total }: { byStatus: Record<string, number>; total: number }) {
  const parts = STATUS_ORDER.filter((s) => byStatus[s]);
  if (total === 0) return <p className="small muted">Sin cotizaciones aún.</p>;
  const summary = parts
    .map((s) => `${byStatus[s]} ${QUOTE_STATUS_LABEL[s].toLowerCase()}`)
    .join(', ');
  return (
    <div>
      <div className="mbar mbar-stack" role="img" aria-label={`${total} cotizaciones: ${summary}`}>
        {parts.map((s) => (
          <span key={s} className={`mseg mseg-${s}`} style={{ flexGrow: byStatus[s] }} />
        ))}
      </div>
      <ul className="mlegend">
        {parts.map((s) => (
          <li key={s}>
            <span className={`mdot mseg-${s}`} aria-hidden="true" />
            {QUOTE_STATUS_LABEL[s]}: <strong>{byStatus[s]}</strong>
          </li>
        ))}
      </ul>
    </div>
  );
}

function Figure({ label, value, hint }: { label: string; value: string; hint?: string }) {
  return (
    <div>
      <dt className="small muted">{label}</dt>
      <dd className="mfig">{value}</dd>
      {hint && <dd className="small muted">{hint}</dd>}
    </div>
  );
}

function Row({ m }: { m: Metrics }) {
  return (
    <article className="card stack" aria-labelledby={`m-${m.campaign.id}`}>
      <div className="row">
        <h3 id={`m-${m.campaign.id}`}>
          <a href={`/campanas/${m.campaign.id}`}>{m.campaign.name}</a>
        </h3>
        <Tag tone={STATUS_TONE[m.campaign.status]}>{CAMPAIGN_STATUS_LABEL[m.campaign.status]}</Tag>
      </div>
      <div className="mgrid">
        <div>
          <h4 className="small muted">Presupuesto comprometido</h4>
          <BudgetBar committed={m.committedPen} budget={m.budgetPen} />
        </div>
        <div>
          <h4 className="small muted">Cotizaciones por estado</h4>
          <StatusBar byStatus={m.byStatus} total={m.quotes} />
        </div>
      </div>
      <dl className="mfigs">
        <Figure label="Tasa de aceptación" value={pct(m.acceptanceRate)} />
        <Figure label="Creadores cotizados" value={String(m.creatorsQuoted)} />
        <Figure
          label="Alcance estimado"
          value={formatCompact(m.estimatedReach)}
          hint="seguidores"
        />
      </dl>
    </article>
  );
}

/** Métricas de las campañas de la marca activa: totales y una fila por campaña. */
export default function CampaignMetrics({ brandId }: { brandId: string }) {
  const [data, setData] = useState<CampaignMetricsSummary | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [reloads, setReloads] = useState(0);

  useEffect(() => {
    let cancelled = false;
    setError(null);
    (async () => {
      try {
        const d = await loadCampaignMetrics(brandId);
        if (!cancelled) setData(d);
      } catch (e) {
        if (!cancelled) setError(messageOf(e));
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [brandId, reloads]);

  if (error) return <ErrorState message={error} onRetry={() => setReloads((n) => n + 1)} />;
  if (!data)
    return (
      <div aria-busy="true">
        <Skeleton />
      </div>
    );
  const { totals, campaigns } = data;
  if (campaigns.length === 0)
    return <EmptyState message="Aún no hay campañas para medir." note="Crea una y cotiza." />;
  return (
    <div className="stack">
      <section className="card stack" aria-labelledby="m-totales">
        <h2 id="m-totales">Totales de tus campañas</h2>
        <dl className="mfigs">
          <Figure label="Campañas" value={String(totals.campaigns)} />
          <Figure label="Cotizaciones" value={String(totals.quotes)} />
          <Figure
            label="Comprometido"
            value={formatPen(totals.committedPen)}
            hint={`de ${formatPen(totals.budgetPen)} de presupuesto`}
          />
          <Figure label="Tasa de aceptación" value={pct(totals.acceptanceRate)} />
          <Figure label="Creadores cotizados" value={String(totals.creatorsQuoted)} />
          <Figure
            label="Alcance estimado"
            value={formatCompact(totals.estimatedReach)}
            hint="seguidores"
          />
        </dl>
        <BudgetBar committed={totals.committedPen} budget={totals.budgetPen || null} />
        <StatusBar byStatus={totals.byStatus} total={totals.quotes} />
      </section>
      {campaigns.map((m) => (
        <Row key={m.campaign.id} m={m} />
      ))}
    </div>
  );
}
