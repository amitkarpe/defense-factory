// Goal D, SAMPLE interim (Issue #172): two sample accounts and one notice run over both. It reads only, and it
// proves nothing about live multi-account behaviour. A target that was not checked shows no count (not zero).
import { useEffect, useState } from 'react';
import type { TargetRun } from '../../../../contract/estate.ts';
import type { ViewKit } from '../../kernel/module.ts';
import { Badge, ErrorState, ItemList, Lead, Panel, Panels, Skeleton } from '../../kernel/ui/index.ts';

export function AccountsView({ kit }: { kit: ViewKit }) {
  const [run, setRun] = useState<TargetRun | null>(null),
    [error, setError] = useState('');
  const search = kit.query.toString();
  useEffect(() => {
    let current = true;
    kit.get<TargetRun>(`/v1/estate/targets${search ? `?${search}` : ''}`).then(
      (r) => {
        if (!current) return;
        setError('');
        setRun(r);
      },
      (e: Error) => current && setError(e.message),
    );
    return () => {
      current = false;
    };
  }, [kit, search]);
  if (error) return <ErrorState title="The accounts did not load" text={error} />;
  if (!run) return <Skeleton />;
  return (
    <>
      <Lead>
        <Badge tone={run.badge === 'LIVE' ? 'ok' : 'warn'}>{run.badge}</Badge>{' '}
        {run.badge === 'LIVE'
          ? 'Real accounts, read only: the servers and the log of each bridge. A bridge that does not answer is Not checked.'
          : `Invented accounts and one invented notice: ${run.notice}. Nothing here is a real account, and no AWS call is made.`}
      </Lead>
      <Panels>
        {run.targets.map((t) => (
          <Panel key={t.target} title={t.target} hint={t.region || 'no region'}>
            <p>
              <Badge tone={run.badge === 'LIVE' ? 'ok' : 'warn'}>{run.badge}</Badge>{' '}
              {t.state === 'checked' && t.counts ? (
                <span>
                  {t.counts.fail} fail · {t.counts.pass} pass
                </span>
              ) : (
                <Badge tone="danger">Not checked</Badge>
              )}
            </p>
            {t.state === 'not-checked' && <p>{t.reason}</p>}
            {t.state === 'checked' && (
              <ItemList
                empty="No finding to show for this target."
                rows={t.findings.map((f) => ({
                  id: f.key,
                  title: f.resource,
                  text: f.key,
                  badge: { text: f.status, tone: f.status === 'FAIL' ? 'warn' : 'ok' },
                }))}
              />
            )}
            <h3>Audit lines of {t.target}</h3>
            <ul aria-label={`Audit lines of ${t.target}`}>
              {t.audit.map((l, i) => (
                <li key={i}>{l}</li>
              ))}
            </ul>
          </Panel>
        ))}
      </Panels>
    </>
  );
}
