import { useCallback, useEffect, useMemo, useState } from "react";
import { clearLedger, readLedger, type LedgerEntry, type Proof } from "./core/ledger.ts";
import type { LabServer } from "./core/lab.ts";
import { mockProvider } from "./core/run.ts";
import { labBackend, labHealth, labLedger, labServers, sampleBackend, useProofUpdates, type LabHealth } from "./backend.ts";
import { SAMPLE_SERVERS } from "./data/sample.ts";
import { Security } from "./tabs/Security.tsx";
import { Audit, ProofPage } from "./tabs/Other.tsx";
import { Operations, PatchProofPage } from "./tabs/Operations.tsx";
import { ImageProofPage } from "./tabs/Images.tsx";
import type { PatchProof } from "./core/patching.ts";
import type { ImageProof } from "./core/images.ts";
import { RuleProofPage } from "./tabs/Rules.tsx";
import type { RuleProof } from "./core/rules.ts";
import { TidyProofPage } from "./tabs/Costs.tsx";
import type { TidyProof } from "./core/costs.ts";
import { ReplyPage } from "./tabs/Reply.tsx";
import { Button, Pill, Tab, TabList, TabPanel, Tabs } from "./ui.tsx";

export function App() {
  const [tab, setTab] = useState("security");
  const [sampleEntries, setSampleEntries] = useState<LedgerEntry[]>(() => readLedger(localStorage));
  const [labEntries, setLabEntries] = useState<LedgerEntry[]>([]);
  const [proof, setProof] = useState<Proof | null>(null);
  const [reply, setReply] = useState<{ dropId: string; file: string } | null>(null);
  const [patchProof, setPatchProof] = useState<PatchProof | null>(null);
  const [imageProof, setImageProof] = useState<ImageProof | null>(null);
  const [ruleProof, setRuleProof] = useState<RuleProof | null>(null);
  const [tidyProof, setTidyProof] = useState<TidyProof | null>(null);
  // The lab is used when the local bridge answers. Without it the page runs on sample data.
  const [health, setHealth] = useState<LabHealth | null>(null);
  const [useLab, setUseLab] = useState(false);
  const [servers, setServers] = useState<LabServer[] | null>(null);
  const lab = useLab && health !== null;

  const refresh = useCallback(() => {
    setSampleEntries(readLedger(localStorage));
    void labLedger().then(setLabEntries);
  }, []);

  useEffect(() => {
    void labHealth().then((h) => { setHealth(h); setUseLab(h !== null); if (h) refresh(); });
  }, [refresh]);
  useEffect(() => {
    if (!lab) return;
    setServers(null);
    void labServers().then(setServers, () => setServers([]));
  }, [lab]);

  // The reply page reads the log, so the log is read again first.
  const openReply = useCallback((dropId: string, file: string) => { refresh(); setReply({ dropId, file }); }, [refresh]);

  const backend = useMemo(() => (lab ? labBackend() : sampleBackend(SAMPLE_SERVERS, mockProvider, localStorage)), [lab]);
  useProofUpdates(backend, proof, setProof); // an open proof page gets the scanner's answer when it arrives
  const entries = useMemo(() => [...labEntries, ...sampleEntries].sort((a, b) => b.at.localeCompare(a.at)), [labEntries, sampleEntries]);

  return (
    <div className="mx-auto flex min-h-screen max-w-3xl flex-col gap-6 px-4 py-8">
      <header className="no-print flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-bold">🛡️ Defense Factory</h1>
        <div className="flex flex-wrap items-center gap-2">
          {lab
            ? <Pill data-testid="mode" className="bg-brand-soft font-bold">🧪 Lab. Real servers.{health?.approval === "TEST" ? " Test approvals." : ""}</Pill>
            : <Pill data-testid="mode" className="border border-dashed border-muted text-muted">Sample data. Nothing real runs.</Pill>}
          {health && <Button size="sm" variant="quiet" onClick={() => setUseLab(!useLab)}>{lab ? "Use sample data" : "Use the lab"}</Button>}
        </div>
      </header>

      {proof && <ProofPage proof={proof} onBack={() => setProof(null)} />}
      {patchProof && !proof && <PatchProofPage proof={patchProof} onBack={() => setPatchProof(null)} />}
      {imageProof && !proof && !patchProof && <ImageProofPage proof={imageProof} onBack={() => setImageProof(null)} />}
      {ruleProof && !proof && !patchProof && !imageProof && <RuleProofPage proof={ruleProof} onBack={() => setRuleProof(null)} />}
      {tidyProof && !proof && !patchProof && !imageProof && !ruleProof && <TidyProofPage proof={tidyProof} onBack={() => setTidyProof(null)} />}
      {reply && !proof && !patchProof && !imageProof && !ruleProof && !tidyProof && <ReplyPage entries={entries} dropId={reply.dropId} file={reply.file} onBack={() => setReply(null)} onOpenProof={setProof} />}
      {/* The tabs stay mounted behind the proof page and the reply page, so the Security step is not lost. */}
      <div className={proof || reply || patchProof || imageProof || ruleProof || tidyProof ? "hidden" : undefined}>
        <Tabs value={tab} onValueChange={(t) => { setTab(t); if (t === "audit") refresh(); }} className="flex flex-col gap-6">
          <TabList>
            <Tab value="security">🔒 Security</Tab>
            <Tab value="operations">⚙️ Operations</Tab>
            <Tab value="audit">🧾 Audit</Tab>
          </TabList>
          {/* forceMount keeps the Security step alive while you look at another tab. */}
          <TabPanel value="security" forceMount className="data-[state=inactive]:hidden">
            <Security key={backend.mode} backend={backend} labServers={lab ? servers : undefined}
              onLedger={refresh} onOpenProof={setProof} onOpenReply={openReply} onGoAudit={() => { setTab("audit"); refresh(); }} />
          </TabPanel>
          <TabPanel value="operations"><Operations lab={lab} onLedger={refresh} onOpenPatchProof={setPatchProof} onOpenImageProof={setImageProof} onOpenRuleProof={setRuleProof} onOpenTidyProof={setTidyProof} /></TabPanel>
          <TabPanel value="audit">
            <Audit entries={entries} onOpenProof={setProof} onOpenPatchProof={setPatchProof} onOpenImageProof={setImageProof} onOpenRuleProof={setRuleProof} onOpenTidyProof={setTidyProof} onOpenReply={openReply} lab={lab} onChanged={refresh} canClear={sampleEntries.length > 0}
              onClear={() => { clearLedger(localStorage); refresh(); }} />
          </TabPanel>
        </Tabs>
      </div>
    </div>
  );
}
