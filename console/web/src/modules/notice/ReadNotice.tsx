import { useState } from 'react';
import { SAMPLE_ADVISORY_CSV } from '../../../../../app/src/core/samplenotice.ts';
import type { NoticeRow } from '../../../../contract/notice.ts';
import type { ListToolsKit } from '../../kernel/module.ts';
import { AlertIcon, Banner, Button, Drawer, Fields, Form, TextArea } from '../../kernel/ui/index.ts';

/** What one notice says: the fixes, the servers, and what a person must read. */
export function noticeFields(n: NoticeRow): { label: string; value: string }[] {
  return [
    { label: 'Rows read', value: String(n.items) },
    { label: 'Servers that need a fix', value: String(n.servers) },
    ...n.fixes.map((f, i) => ({
      label: `Fix ${i + 1} · ${f.urgency}`,
      value: `${f.pkg} → ${f.fixedVersion} on ${f.servers} server${f.servers === 1 ? '' : 's'} (${f.cves})${f.critical ? `. ${f.critical}` : ''}`,
    })),
    ...(n.notHere.length ? [{ label: 'No server has', value: n.notHere.join(', ') }] : []),
    ...n.problems.map((p, i) => ({ label: `For a person ${i + 1}`, value: p })),
  ];
}

/** "Read a notice": paste a table, and see the rows read and the servers they match. It changes nothing. */
export function ReadNotice({ kit }: { kit: ListToolsKit }) {
  const [open, setOpen] = useState(false),
    [text, setText] = useState(''),
    [busy, setBusy] = useState(false);
  const [answer, setAnswer] = useState<NoticeRow | null>(null),
    [error, setError] = useState('');
  if (kit.mode !== 'MOCK') return null;
  const read = async () => {
    setBusy(true);
    setError('');
    setAnswer(null);
    try {
      setAnswer(await kit.post<NoticeRow>('/v1/notice/read', { name: 'pasted.csv', text }));
    } catch (e) {
      setError(e instanceof Error ? e.message : 'The notice could not be read.');
    } finally {
      setBusy(false);
    }
  };
  return (
    <>
      <Button look="primary" onClick={() => setOpen(true)}>
        Read a notice
      </Button>
      <Drawer
        open={open}
        onClose={() => setOpen(false)}
        title="Read a notice"
        about="Sample data: a table (CSV or JSON) is read and matched to the sample servers. Nothing runs."
      >
        <Form
          onSubmit={(event) => {
            event.preventDefault();
            void read();
          }}
        >
          <TextArea
            label="The notice"
            value={text}
            autoFocus
            onChange={(event) => setText(event.target.value)}
          />
          <Button type="button" onClick={() => setText(SAMPLE_ADVISORY_CSV)}>
            Use the example
          </Button>
          <Button type="submit" look="primary" disabled={busy || !text.trim()}>
            {busy ? 'Reading' : 'Read'}
          </Button>
          {error && (
            <Banner tone="danger" icon={AlertIcon}>
              {error}
            </Banner>
          )}
          {answer && (
            <section aria-label="What the reader found">
              <Fields fields={[{ label: 'State', value: answer.stateText }, ...noticeFields(answer)]} />
            </section>
          )}
        </Form>
      </Drawer>
    </>
  );
}
