// Goal L (#569), milestone 2: read one proof receipt from Pentest Factory (PF) in the browser and say what it says and whether it
// is about the asset the person names. The file is read here and forgotten: nothing is stored, nothing is sent. It is context, not a call.
import { useMemo, useRef, useState } from 'react';
import { Block, Button, Drawer, Fields, FileField, TextField, UploadIcon } from '../../kernel/ui/index.ts';
import { NO_ASSET, RECEIPT_MAX_CHARS, readReceipt, type AssetFields } from './receipt.ts';

export function ReceiptTool() {
  const [open, setOpen] = useState(false);
  // Each choice and each close starts a new generation: a slower, older read never overwrites a newer choice or a closed panel.
  const generation = useRef(0);
  const [raw, setRaw] = useState<string | null>(null);
  const [tooBig, setTooBig] = useState(false);
  const [asset, setAsset] = useState<AssetFields>(NO_ASSET);
  const reading = useMemo(() => (raw === null ? null : readReceipt(raw, asset)), [raw, asset]);
  const close = () => {
    // The file is forgotten when the panel closes, and a read still in flight is dropped.
    generation.current++;
    setOpen(false);
    setRaw(null);
    setTooBig(false);
    setAsset(NO_ASSET);
  };
  const field = (key: keyof AssetFields, label: string) => (
    <TextField
      label={label}
      value={asset[key]}
      onChange={(e) => setAsset({ ...asset, [key]: e.target.value })}
    />
  );
  return (
    <>
      <Button icon={UploadIcon} data-action="receipt-open" onClick={() => setOpen(true)}>
        Read a proof receipt
      </Button>
      <Drawer
        open={open}
        onClose={close}
        title="Read a proof receipt"
        about="A receipt from Pentest Factory is read here, in your browser, and forgotten. Nothing is stored or sent."
      >
        <FileField
          label="Proof receipt (JSON)"
          accept=".json,application/json"
          data-field="receipt-file"
          onChange={(event) => {
            const file = event.target.files?.[0];
            event.currentTarget.value = '';
            if (!file) return;
            const mine = ++generation.current;
            // The old receipt goes at once: while the new file is read, no stale receipt is shown as the current choice.
            setRaw(null);
            if (file.size > RECEIPT_MAX_CHARS) {
              setTooBig(true);
              setRaw(null);
              return;
            }
            setTooBig(false);
            const keep = (text: string) => {
              if (generation.current === mine) setRaw(text);
            };
            void file.text().then(keep, () => keep(''));
          }}
        />
        {tooBig && (
          <Block
            part="receipt-refused"
            label="Receipt not read"
            title="Receipt not read"
            lines={[{ text: 'Receipt not read: the file is too large.' }]}
          />
        )}
        {reading && !reading.ok && (
          <Block
            part="receipt-refused"
            label="Receipt not read"
            title="Receipt not read"
            lines={[{ text: reading.message }]}
          />
        )}
        {reading?.ok && (
          <>
            <Block part="receipt-says" label="What the receipt says" title="What the receipt says" lines={[]}>
              <Fields fields={reading.facts} />
            </Block>
            <Block
              part="receipt-asset"
              label="The asset you are looking at"
              title="The asset you are looking at"
              lines={[
                { text: 'A server: account, region and name. An image: repository and digest.', quiet: true },
              ]}
            >
              {field('account', 'Account')}
              {field('region', 'Region')}
              {field('name', 'Server name')}
              {field('pkg', 'Package (optional)')}
              {field('version', 'Version (optional)')}
              {field('repository', 'Image repository')}
              {field('digest', 'Image digest')}
            </Block>
            <Block
              part="receipt-verdict"
              label="Does it fit this asset"
              title="Does it fit this asset"
              lines={reading.verdict}
            />
          </>
        )}
      </Drawer>
    </>
  );
}
