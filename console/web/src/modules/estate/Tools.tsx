import { useRef, useState } from 'react';
import type { ListToolsKit } from '../../kernel/module.ts';
import type { Mapping, Comparison } from '../../../../contract/estate.ts';
import {
  Button,
  Drawer,
  Form,
  FileField,
  SelectField,
  Banner,
  Fields,
  AlertIcon,
} from '../../kernel/ui/index.ts';
export function EstateTools({ kit }: { kit: ListToolsKit }) {
  const selection = useRef(0);
  const [open, setOpen] = useState(false),
    [csv, setCsv] = useState(''),
    [columns, setColumns] = useState<string[]>([]),
    [mapping, setMapping] = useState<Mapping>({ account: -1, type: -1, name: -1 });
  const [result, setResult] = useState<Comparison | null>(null),
    [error, setError] = useState(''),
    [busy, setBusy] = useState(false);
  async function ask(text: string, map?: Mapping, id = selection.current) {
    if (id !== selection.current) return;
    setBusy(true);
    setError('');
    try {
      if (map) {
        const answer = await kit.post<Comparison>('/v1/estate/compare', { csv: text, mapping: map });
        if (id === selection.current) setResult(answer);
      } else {
        const answer = await kit.post<{ columns: string[]; mapping: Mapping }>('/v1/estate/compare', {
          csv: text,
        });
        if (id === selection.current) {
          setColumns(answer.columns);
          setMapping(answer.mapping);
        }
      }
    } catch (e) {
      if (id === selection.current) setError(e instanceof Error ? e.message : 'CSV could not be read.');
    } finally {
      if (id === selection.current) setBusy(false);
    }
  }
  return (
    <>
      <Button onClick={() => setOpen(true)}>Compare CSV</Button>
      <Drawer
        open={open}
        onClose={() => setOpen(false)}
        title="Compare CSV"
        about="MOCK only. Compare account aliases and resource names. Nothing is changed or deleted."
      >
        {kit.mode !== 'MOCK' ? (
          <Banner tone="warn" icon={AlertIcon}>
            Live mode locked
          </Banner>
        ) : (
          <Form
            onSubmit={(e) => {
              e.preventDefault();
              void ask(csv, mapping);
            }}
          >
            <FileField
              label="CSV file"
              accept=".csv,text/csv"
              onChange={async (e) => {
                const id = ++selection.current;
                setCsv('');
                setMapping({ account: -1, type: -1, name: -1 });
                setColumns([]);
                setResult(null);
                setError('');
                const file = e.target.files?.[0];
                e.currentTarget.value = '';
                setBusy(!!file);
                if (!file) return;
                if (file.size > 1024 * 1024) {
                  setError('Use a CSV under 1 MB');
                  setBusy(false);
                  return;
                }
                try {
                  const text = await file.text();
                  if (id !== selection.current) return;
                  setCsv(text);
                  await ask(text, undefined, id);
                } catch {
                  if (id === selection.current) {
                    setError('CSV file could not be read.');
                    setBusy(false);
                  }
                }
              }}
            />
            {columns.length > 0 && (
              <>
                {(['account', 'type', 'name'] as const).map((field) => (
                  <SelectField
                    key={field}
                    label={`CSV ${field} column`}
                    options={columns}
                    value={mapping[field]}
                    disabled={busy}
                    onChange={(v) => {
                      setResult(null);
                      setMapping({ ...mapping, [field]: v });
                    }}
                  />
                ))}
                <Button
                  type="submit"
                  look="plain"
                  disabled={
                    busy ||
                    Object.values(mapping).some((i) => i < 0) ||
                    new Set(Object.values(mapping)).size !== 3
                  }
                >
                  {busy ? 'Comparing' : 'Confirm mapping'}
                </Button>
              </>
            )}
            {error && (
              <Banner tone="danger" icon={AlertIcon}>
                {error}
              </Banner>
            )}
            {result && (
              <Fields
                fields={[
                  { label: 'New', value: String(result.new) },
                  { label: 'Known', value: String(result.known) },
                  { label: 'Gone from file', value: String(result.gone) },
                  { label: 'Duplicates skipped', value: String(result.duplicates) },
                  { label: 'Fixes proposed', value: String(result.proposals.length) },
                  { label: 'Scope', value: result.scope },
                ]}
              />
            )}
          </Form>
        )}
      </Drawer>
    </>
  );
}
