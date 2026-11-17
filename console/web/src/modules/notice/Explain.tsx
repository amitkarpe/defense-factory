// A reading of one notice (F-1). The words are the row's own fields. A missing notice stays missing.
import { useEffect, useState } from 'react';
import { NOT_IN_LOG } from '../../../../contract/explain.ts';
import type { ViewKit } from '../../kernel/module.ts';
import { EmptyState, ErrorState, NoticeIcon, Skeleton } from '../../kernel/ui/index.ts';

/** What the server returns: the file name, and the words built from that row alone. */
interface ExplainAnswer {
  id: string;
  words: string;
}

/** One notice, named by `id`. Closed until a person opens it. Sample mode does not need it. */
export function ExplainView({ kit }: { kit: ViewKit }) {
  const id = kit.query.get('id') ?? '';
  const [words, setWords] = useState('');
  const [failed, setFailed] = useState('');
  useEffect(() => {
    if (!id) return;
    let mine = true;
    setFailed('');
    setWords('');
    kit.get<ExplainAnswer>(`/v1/notice/explain?id=${encodeURIComponent(id)}`).then(
      (found) => mine && setWords(found.words),
      (e: unknown) => mine && setFailed(e instanceof Error ? e.message : NOT_IN_LOG),
    );
    return () => {
      mine = false;
    };
  }, [kit, id]);

  if (!id)
    return (
      <EmptyState
        icon={NoticeIcon}
        title="No notice is named"
        text="Open a notice from the Notice list. This page adds nothing of its own."
      />
    );
  if (failed) return <ErrorState title="The notice is not here" text={failed} />;
  if (!words) return <Skeleton />;
  return (
    <section aria-label="In plain words" data-part="explain">
      <p>{words}</p>
    </section>
  );
}
