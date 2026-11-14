// The Fleet page's one tool (M5 slice 6): ask to change a fleet setting. A manager who did not ask decides, in
// Requests. The server and the bridge check the values; the words of a refusal show as they are.
import { useState } from 'react';
import type { ListToolsKit } from '../../kernel/module.ts';
import { Button, Drawer, FleetIcon, Form, say, TextField } from '../../kernel/ui/index.ts';

const ASKED = 'Asked. A manager who did not ask decides, in Requests.';

export function FleetTools({ kit }: { kit: ListToolsKit }) {
  const [open, setOpen] = useState(false);
  const [size, setSize] = useState('');
  const [start, setStart] = useState('');
  const [end, setEnd] = useState('');
  if (!kit.may('automation.fleet')) return null;
  const ask = async (input: object) => {
    try {
      await kit.post('/v1/automation/commands/fleet', { input });
      say(ASKED, 'ok');
      setOpen(false);
    } catch (e) {
      say(e instanceof Error ? e.message : 'The request was not taken.', 'danger');
    }
  };
  return (
    <>
      <Button icon={FleetIcon} onClick={() => setOpen(true)}>
        Ask to change
      </Button>
      <Drawer
        open={open}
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
