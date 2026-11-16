// The Fleet page's one tool (M5 slice 6): ask to change a fleet setting. A manager who did not ask decides, in
// Requests. The server and the bridge check the values; the words of a refusal show as they are.
// Row 63 (M4 slice 4.3): the old card's example plan and its window state go above the settings' own rows, from the
// saved settings (a read, which changes nothing).
import { useCallback, useEffect, useState } from 'react';
import type { FleetRow } from '../../../../contract/automation.ts';
import type { ListToolsKit } from '../../kernel/module.ts';
import { Button, Drawer, Fields, FleetIcon, Form, say, TextField } from '../../kernel/ui/index.ts';
import { DEFAULT_FLEET } from '../../../../../app/src/core/fleet.ts';
import { fleetLines, type FleetLine } from './fleetLines.ts';

const ASKED = 'Asked. A manager who did not ask decides, in Requests.';

/** The two settings as the Fleet page's own list gives them: the words, and the value that made them. */
interface FleetAnswer {
  data: FleetRow[];
}

export function FleetTools({ kit }: { kit: ListToolsKit }) {
  const [open, setOpen] = useState(false);
  const [size, setSize] = useState('');
  const [start, setStart] = useState('');
  const [end, setEnd] = useState('');
  const [lines, setLines] = useState<FleetLine[] | null>(null);
  const { get, source } = kit;
  // One read of the saved settings for the two lines. The hour is read here, once, when the answer comes.
  const load = useCallback(async () => {
    try {
      const answer = await get<FleetAnswer>(source);
      const batch = answer.data.find((row) => row.id === 'batch')?.batchSize ?? DEFAULT_FLEET.batchSize;
      const window = answer.data.find((row) => row.id === 'window')?.window ?? null;
      setLines(fleetLines(batch, window, new Date()));
    } catch {
      setLines(null);
    }
  }, [get, source]);
  useEffect(() => {
    void load();
  }, [load]);
  const ask = async (input: object) => {
    try {
      await kit.post('/v1/automation/commands/fleet', { input });
      say(ASKED, 'ok');
      setOpen(false);
      void load();
    } catch (e) {
      say(e instanceof Error ? e.message : 'The request was not taken.', 'danger');
    }
  };
  const may = kit.may('automation.fleet');
  return (
    <>
      {lines && <Fields fields={lines} />}
      {may && (
        <Button icon={FleetIcon} onClick={() => setOpen(true)}>
          Ask to change
        </Button>
      )}
      <Drawer
        open={may && open}
        onClose={() => setOpen(false)}
        title="Ask to change a fleet setting"
        about="Nothing changes until a manager who did not ask approves it."
      >
        <Form
          onSubmit={(e) => {
            e.preventDefault();
            void ask({ batchSize: Number(size) });
          }}
        >
          <TextField
            label="Batch size (1 to 4 servers)"
            type="number"
            min={1}
            max={4}
            value={size}
            onChange={(e) => setSize(e.target.value)}
          />
          <Button type="submit" look="primary" disabled={!size}>
            Ask for this batch size
          </Button>
        </Form>
        <Form
          onSubmit={(e) => {
            e.preventDefault();
            void ask({ window: { start: Number(start), end: Number(end) } });
          }}
        >
          <TextField
            label="Restart window starts (hour, Singapore time)"
            type="number"
            min={0}
            max={23}
            value={start}
            onChange={(e) => setStart(e.target.value)}
          />
          <TextField
            label="Restart window ends (hour, Singapore time)"
            type="number"
            min={0}
            max={23}
            value={end}
            onChange={(e) => setEnd(e.target.value)}
          />
          <Button type="submit" look="primary" disabled={!start || !end}>
            Ask for this window
          </Button>
          <Button type="button" onClick={() => void ask({ window: null })}>
            Ask for no window
          </Button>
        </Form>
      </Drawer>
    </>
  );
}
