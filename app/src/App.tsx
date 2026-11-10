import { useState } from "react";
import { clearLedger, readLedger, type LedgerEntry, type Proof } from "./core/ledger.ts";
import { mockProvider } from "./core/run.ts";
import { SAMPLE_SERVERS } from "./data/sample.ts";
import { Security } from "./tabs/Security.tsx";
import { Audit, Operations, ProofPage } from "./tabs/Other.tsx";
import { Pill, Tab, TabList, TabPanel, Tabs } from "./ui.tsx";

export function App() {
  const [tab, setTab] = useState("security");
  const [entries, setEntries] = useState<LedgerEntry[]>(() => readLedger(localStorage));
  const [proof, setProof] = useState<Proof | null>(null);

  return (
    <div className="mx-auto flex min-h-screen max-w-3xl flex-col gap-6 px-4 py-8">
      <header className="no-print flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-bold">🛡️ Defense Factory</h1>
        <Pill className="border border-dashed border-muted text-muted">Sample data. Nothing real runs.</Pill>
      </header>

      {proof && <ProofPage proof={proof} onBack={() => setProof(null)} />}
      {/* The tabs stay mounted behind the proof page, so the Security step is not lost. */}
      <div className={proof ? "hidden" : undefined}>
        <Tabs value={tab} onValueChange={setTab} className="flex flex-col gap-6">
          <TabList>
            <Tab value="security">🔒 Security</Tab>
            <Tab value="operations">⚙️ Operations</Tab>
            <Tab value="audit">🧾 Audit</Tab>
          </TabList>
          {/* forceMount keeps the Security step alive while you look at another tab. */}
          <TabPanel value="security" forceMount className="data-[state=inactive]:hidden">
            <Security servers={SAMPLE_SERVERS} provider={mockProvider} store={localStorage}
              onLedger={setEntries} onOpenProof={setProof} onGoAudit={() => setTab("audit")} />
          </TabPanel>
          <TabPanel value="operations"><Operations /></TabPanel>
          <TabPanel value="audit">
            <Audit entries={entries} onOpenProof={setProof} onClear={() => { clearLedger(localStorage); setEntries([]); }} />
          </TabPanel>
        </Tabs>
      </div>
    </div>
  );
}
