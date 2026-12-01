import { useEffect, useState } from 'react';
import type { ApifyUsage } from '@sponcer/contracts';
import { formatDate } from '../../../lib/labels';
import { apifyUsage } from '../api/admin';

const usd = (n: number) => `US$ ${n.toFixed(2)}`;

export default function AdminApifyUsage() {
  const [data, setData] = useState<ApifyUsage | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    apifyUsage()
      .then(setData)
      .catch(() => setFailed(true));
  }, []);

  return (
    <section className="card stack" aria-labelledby="apify-title">
      <h2 id="apify-title">Consumo de Apify</h2>
      {failed && <p className="muted">Consumo no disponible.</p>}
      {!failed && !data && <p className="muted">Consultando…</p>}
      {data && (
        <dl className="pcard-metrics">
          <div>
            <dt>Ingestas del mes:</dt>
            <dd>{data.ingestionsThisMonth}</dd>
          </div>
          <div>
            <dt>Crédito usado:</dt>
            <dd>
              {data.usageUsd === null
                ? 'no disponible'
                : `${usd(data.usageUsd)}${data.limitUsd === null ? '' : ` de ${usd(data.limitUsd)}`}`}
            </dd>
          </div>
          <div>
            <dt>Consultado:</dt>
            <dd>{formatDate(data.checkedAt)}</dd>
          </div>
        </dl>
      )}
    </section>
  );
}
