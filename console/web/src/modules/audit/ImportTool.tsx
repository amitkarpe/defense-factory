// The Audit page's one tool (M5 slice 6): ask to import the memory file of another Mac (the Export's format). Its
// lab lines join the log, marked as imported, after a manager who did not ask approves it in Approvals.
import { useState } from 'react';
import type { ListToolsKit } from '../../kernel/module.ts';
import { Button, Drawer, FileField, say, UploadIcon } from '../../kernel/ui/index.ts';
import { ReceiptTool } from './ReceiptTool.tsx';

/** The server takes a command of at most 1 MB. */
const MAX_FILE = 1024 * 1024;

/** The Audit page's tools: the memory import (a manager approves it) and the proof-receipt reader (read here, nothing stored or sent). */
export function ImportTool({ kit }: { kit: ListToolsKit }) {
  return (
    <>
      <MemoryImport kit={kit} />
      <ReceiptTool />
    </>
  );
}

function MemoryImport({ kit }: { kit: ListToolsKit }) {
  const [open, setOpen] = useState(false);
  if (!kit.may('operations.memory-import')) return null;
  const ask = async (file: File) => {
    try {
      if (file.size > MAX_FILE) throw new Error('The file is larger than 1 MB.');
      let data: unknown;
      try {
        data = JSON.parse(await file.text());
      } catch {
        throw new Error('This is not a Defense Factory memory file.');
      }
      await kit.post('/v1/operations/commands/memory-import', { input: { file: data } });
      say('Asked. A manager who did not ask decides, in Approvals.', 'ok');
      setOpen(false);
    } catch (e) {
      say(e instanceof Error ? e.message : 'The file was not taken.', 'danger');
    }
  };
  return (
    <>
      <Button icon={UploadIcon} onClick={() => setOpen(true)}>
        Import memory
      </Button>
      <Drawer
        open={open}
        onClose={() => setOpen(false)}
        title="Import the memory of another Mac"
        about="Its lab lines join this log, marked as imported. Nothing changes until a manager who did not ask approves it."
      >
        <FileField
          label="Memory file (JSON, from Export)"
          accept=".json,application/json"
          onChange={(event) => {
            const file = event.target.files?.[0];
            event.currentTarget.value = '';
            if (file) void ask(file);
          }}
        />
      </Drawer>
    </>
  );
}
