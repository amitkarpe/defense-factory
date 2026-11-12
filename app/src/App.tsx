import { useCallback, useEffect, useMemo, useState } from "react";
import { clearLedger, readLedger, type LedgerEntry, type Proof } from "./core/ledger.ts";
import type { LabServer } from "./core/lab.ts";
import { mockProvider } from "./core/run.ts";
import { feedLines, type FeedFacts } from "./core/feeds.ts";
import { labBackend, labFeeds, labHealth, labLedger, labPeople, labReplied, labServers, loadPilot, pilotFeeds, sampleBackend, setOpsSample, setPerson, useProofUpdates, type LabHealth, type PeopleList } from "./backend.ts";
import { openClocks } from "./core/critical.ts";
import { showPerson } from "./core/people.ts";
import { SAMPLE_SERVERS } from "./data/sample.ts";
import { inventoryLabel, type Inventory } from "./core/inventory.ts";
import { resetSampleOps } from "./sampleOps.ts";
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
import { setAlwaysWhy, useAlwaysWhy } from "./why.ts";
import { AgentSidebar } from "./tabs/AgentSidebar.tsx";
import { SignIn } from "./SignIn.tsx";
import { Estate } from "./estate/Estate.tsx";
import { restoreSession, type Me } from "./signin.ts";
import { ConsoleControls, Palette, ServerGate } from "./console/Console.tsx";
import { Overview } from "./console/Overview.tsx";
import { Findings } from "./console/Findings.tsx";
import { Detail } from "./console/Detail.tsx";
import { ALL_OPEN, go, useRoute } from "./console/route.ts";

/**
 * Lab or sample is a deliberate choice, never a surprise. `npm run lab` starts the page in the lab;
 * `npm run dev` and plain `vite` start it on sample data, also when a bridge happens to run.
 * The switch in the header changes it, and the choice is kept in this browser across a reload.
 */
const MODE_KEY = "defense-factory.mode";
function startInLab(): boolean {
  try { const saved = localStorage.getItem(MODE_KEY); if (saved === "lab" || saved === "sample") return saved === "lab"; } catch { /* nothing saved */ }
  return import.meta.env.VITE_DF_MODE === "lab";
}

/** Demo reset: opening the page with ?reset forgets everything this browser kept for the sample data (log, mode, name), then goes on at the plain address. Used by demo/reset.sh. */
try {
  if (new URLSearchParams(location.search).has("reset")) {
    for (const k of Object.keys(localStorage)) if (k.startsWith("defense-factory")) localStorage.removeItem(k);
    history.replaceState(null, "", location.pathname);
  }
} catch { /* a browser with no storage has nothing to reset */ }

export function App() {
  // Goal 40 prototype A: the tab is in the address, so a link opens the same screen. "/" is the overview.
  const route = useRoute();
  const findingId = route.path.match(/^\/findings\/([^/]+)$/)?.[1];
  const tab = route.path.startsWith("/findings") ? "findings" : route.query.get("tab") ?? "overview";
  const setTab = useCallback((t: string) => go(t === "overview" ? "/" : t === "findings" ? ALL_OPEN : `/?tab=${t}`), []);
  const consoleTab = tab === "overview" || tab === "findings";
  const [palette, setPalette] = useState(false);
  useEffect(() => {
    const key = (e: KeyboardEvent) => { if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") { e.preventDefault(); setPalette((open) => !open); } };
    window.addEventListener("keydown", key); return () => window.removeEventListener("keydown", key);
  }, []);
  const [sampleEntries, setSampleEntries] = useState<LedgerEntry[]>(() => readLedger(localStorage));
  const [labEntries, setLabEntries] = useState<LedgerEntry[]>([]);
  const [proof, setProof] = useState<Proof | null>(null);
  const [reply, setReply] = useState<{ dropId: string; file: string } | null>(null);
  const [patchProof, setPatchProof] = useState<PatchProof | null>(null);
  const [imageProof, setImageProof] = useState<ImageProof | null>(null);
  const [ruleProof, setRuleProof] = useState<RuleProof | null>(null);
  const [tidyProof, setTidyProof] = useState<TidyProof | null>(null);
  // The lab is used when it was chosen and the local bridge answers. Otherwise the page runs on sample data.
  const [health, setHealth] = useState<LabHealth | null>(null);
  const [useLab, setUseLab] = useState(startInLab);
  const [askLab, setAskLab] = useState(false);
  const choose = (toLab: boolean) => {
    setUseLab(toLab);
    try { localStorage.setItem(MODE_KEY, toLab ? "lab" : "sample"); } catch { /* the choice holds until a reload */ }
  };
  const [servers, setServers] = useState<LabServer[] | null>(null);
  // The pilot inventory (`npm run pilot`): undefined while it loads, null when there is none.
  const [pilot, setPilot] = useState<Inventory | null | undefined>(undefined);
  useEffect(() => { void loadPilot().then(setPilot, () => setPilot(null)); }, []);
  const lab = useLab && health !== null;
  setOpsSample(!lab); // the Operations cards answer from invented data unless the lab is on screen (Issue #77)
  // The people list of this Mac (Goal 8): with it, every action carries the name picked here.
  const [people, setPeople] = useState<PeopleList | null>(null);
  const alwaysWhy = useAlwaysWhy();
  const [agentOpen, setAgentOpen] = useState(false);
  const [me, setMe] = useState("");
  // Signed in with a passkey (Goal 27): set once a passkey is registered on this Mac. Then the name is never picked, it is proved.
  const [signed, setSigned] = useState<Me | null>(null);
  const [now, setNow] = useState(() => new Date());
  useEffect(() => { const timer = setInterval(() => setNow(new Date()), 30_000); return () => clearInterval(timer); }, []);
  const pick = useCallback((name: string) => {
    setMe(name);
    setPerson(name);
    try { if (name) localStorage.setItem("defense-factory.person", name); } catch { /* the page still works */ }
  }, []);

  const refresh = useCallback(() => {
    setSampleEntries(readLedger(localStorage));
    void labLedger().then(setLabEntries);
  }, []);

  useEffect(() => {
    void labHealth().then((h) => { setHealth(h); if (h) refresh(); });
  }, [refresh]);
  useEffect(() => {
    if (!lab) return;
    setServers(null);
    void labServers().then(setServers, () => setServers([]));
    void labPeople().then(async (list) => {
      setPeople(list);
      if (list.file && list.signin) { setSigned(await restoreSession()); return; }
      let saved = "";
      try { saved = localStorage.getItem("defense-factory.person") ?? ""; } catch { /* nothing saved */ }
      // The first ops engineer is picked already. A person changes it with one click.
      pick(list.file ? (list.people.find((x) => x.name === saved) ?? list.people.find((x) => x.role === "ops") ?? list.people[0])?.name ?? "" : "");
    });
  }, [lab, pick]);

  // Where the fixed versions come from and how fresh each source is: asked when the Audit tab opens, in the lab and on a pilot inventory (Goal 20 phase B M5).
  const [feedFacts, setFeedFacts] = useState<FeedFacts | null>(null);
  const pilotOn = !lab && !!pilot && pilot.servers.length > 0;
  useEffect(() => {
    if (tab !== "audit" || (!lab && !pilotOn)) { setFeedFacts(null); return; }
    let live = true;
    void (lab ? labFeeds() : pilotFeeds()).then((f) => { if (live) setFeedFacts(f); });
    return () => { live = false; };
  }, [tab, lab, pilotOn]);
  const feedLinesNow = useMemo(() => (feedFacts ? feedLines(feedFacts, new Date()) : undefined), [feedFacts]);

  // The reply page reads the log, so the log is read again first.
  const openReply = useCallback((dropId: string, file: string) => { refresh(); setReply({ dropId, file }); }, [refresh]);

  const backend = useMemo(() => {
    if (lab) return labBackend();
    // While the inventory loads, a drop is refused: it must never be answered from the invented servers by mistake.
    const waiting: Inventory = { servers: [], register: null, problems: ["The pilot inventory is still loading. Try again in a moment."] };
    const use = pilot === undefined ? waiting : pilot;
    return sampleBackend(use ? use.servers : SAMPLE_SERVERS, mockProvider, localStorage, use ?? undefined);
  }, [lab, pilot]);
  useProofUpdates(backend, proof, setProof); // an open proof page gets the scanner's answer when it arrives
  // Sample lines and lab lines are never mixed: the Audit tab shows the lines of the mode on screen.
  const entries = useMemo(() => [...(lab ? labEntries : sampleEntries)].sort((a, b) => b.at.localeCompare(a.at)), [lab, labEntries, sampleEntries]);
  // `now` is the tick: the clocks are worked out again every 30 seconds, and after every change of the log, from the time at that moment.
  const clocks = useMemo(() => { void now; return lab ? openClocks(labEntries, new Date()) : []; }, [lab, labEntries, now]);
  const signin = lab && !!people?.file && !!people.signin;
  const named = lab && !!people?.file && !signin;
  // Lab, and the people list was read, and there is none: every fix, a critical one too, needs one approval (threat model R2).
  const oneApproval = lab && !!people && !people.file;

  return (
    <div className={consoleTab ? "mx-auto flex min-h-screen max-w-[96rem] flex-col gap-4 px-6 py-5" : "mx-auto flex min-h-screen max-w-3xl flex-col gap-6 px-4 py-8"}>
      <header className="no-print flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-bold">🛡️ Defense Factory</h1>
        <div className="flex flex-wrap items-center gap-2">
          {consoleTab ? <ConsoleControls onPalette={() => setPalette(true)} /> : <>
          {tab === 'estate' ? <Pill data-testid="mode" className="bg-brand-soft">Estate · mode shown below</Pill> : lab
            ? <Pill data-testid="mode" className="bg-brand-soft font-bold">🧪 Lab. Real servers.{health?.approval === "TEST" ? " Test approvals." : ""}</Pill>
            : <Pill data-testid="mode" className="border border-dashed border-muted text-muted">Sample data. Nothing real runs.</Pill>}
          {!lab && pilot && (pilot.servers.length
            ? <Pill data-testid="pilot-pill" className="bg-brand-soft font-bold">📋 {inventoryLabel(pilot)}</Pill>
            : <Pill data-testid="pilot-pill" className="border-2 border-line font-bold">⚠️ Pilot inventory cannot be read</Pill>)}
          {named && (people!.people.length > 0
            ? <label className="flex items-center gap-1 text-sm font-bold"><span aria-hidden="true">👤</span><span className="sr-only">Who you are</span>
                <select data-testid="person" value={me} onChange={(e) => pick(e.target.value)} className="rounded-full border-2 border-line bg-surface px-3 py-1.5">
                  {people!.people.map((x) => <option key={x.name} value={x.name}>{showPerson(x)}</option>)}
                </select>
              </label>
            : <Pill data-testid="people-problem" className="bg-warn-bg text-warn">⚠️ The people list cannot be read</Pill>)}
          {lab && people?.file && people.people.length > 0 && <SignIn people={people} me={signed} on={signin} onMe={setSigned} onRegistered={() => void labPeople().then(setPeople)} entries={entries} />}
          {oneApproval && <Pill data-testid="one-approval-pill" className="bg-warn-bg font-bold text-warn">☝️ One approval only: no people list</Pill>}
          <Button size="sm" variant="quiet" data-testid="agent-open" aria-expanded={agentOpen} aria-label="Agent steps" onClick={() => setAgentOpen(!agentOpen)}>🤖<span className="hidden sm:inline"> Agent steps</span></Button>
          <label className="flex items-center gap-2 text-sm font-bold"><input data-testid="always-why" type="checkbox" className="size-5" checked={alwaysWhy} onChange={(e) => setAlwaysWhy(e.target.checked)} /> Always show why</label>
          {health && !askLab && <Button size="sm" variant="quiet" data-testid="mode-switch" onClick={() => (lab ? choose(false) : setAskLab(true))}>{lab ? "Use sample data" : "Use the lab"}</Button>}
          {/* One confirm on the way to real servers (validation #61/9). The way back to sample data needs none. */}
          {health && askLab && (
            <span data-testid="lab-confirm" role="alert" className="flex flex-wrap items-center gap-2 rounded-full bg-warn-bg px-3 py-1 text-sm font-bold text-warn">
              🧪 Real servers. Continue?
              <Button size="sm" data-testid="lab-yes" onClick={() => { setAskLab(false); choose(true); }}>Yes, use the lab</Button>
              <Button size="sm" variant="quiet" onClick={() => setAskLab(false)}>Cancel</Button>
            </span>
          )}
          </>}
        </div>
      </header>
      {!lab && pilot && pilot.servers.length > 0 && pilot.problems.length > 0 && (
        <details data-testid="pilot-problems" className="rounded-2xl border-2 border-line bg-surface p-3 text-sm">
          <summary className="cursor-pointer font-bold">⚠️ {pilot.problems.length === 1 ? "1 line of the inventory file was not used" : `${pilot.problems.length} lines of the inventory file were not used`}</summary>
          <ul className="mt-2 list-disc pl-5">{pilot.problems.slice(0, 20).map((p) => <li key={p}>{p}</li>)}</ul>
        </details>
      )}

      {proof && <ProofPage proof={proof} onBack={() => setProof(null)} />}
      {patchProof && !proof && <PatchProofPage proof={patchProof} onBack={() => setPatchProof(null)} />}
      {imageProof && !proof && !patchProof && <ImageProofPage proof={imageProof} onBack={() => setImageProof(null)} />}
      {ruleProof && !proof && !patchProof && !imageProof && <RuleProofPage proof={ruleProof} onBack={() => setRuleProof(null)} />}
      {tidyProof && !proof && !patchProof && !imageProof && !ruleProof && <TidyProofPage proof={tidyProof} onBack={() => setTidyProof(null)} />}
      {reply && !proof && !patchProof && !imageProof && !ruleProof && !tidyProof && <ReplyPage entries={entries} dropId={reply.dropId} file={reply.file} onBack={() => setReply(null)} onOpenProof={setProof} now={now}
        onReplied={lab ? async (dropId, file) => { await labReplied(dropId, file); refresh(); } : undefined} />}
      {/* The tabs stay mounted behind the proof page and the reply page, so the Security step is not lost. */}
      <div className={proof || reply || patchProof || imageProof || ruleProof || tidyProof ? "hidden" : undefined}>
        <Tabs value={tab} onValueChange={(t) => { setTab(t); if (t === "audit") refresh(); }} className="flex flex-col gap-6">
          <TabList>
            <Tab value="overview" data-testid="nav-overview">📊 Overview</Tab>
            <Tab value="findings" data-testid="nav-findings" onClick={() => { if (findingId) go(ALL_OPEN); }}>📋 Findings</Tab>
            <Tab value="security">🔒 Security</Tab>
            <Tab value="operations" short="⚙️ Ops">⚙️ Operations</Tab>
            <Tab value="audit">🧾 Audit</Tab>
            <Tab value="estate">🌐 Estate</Tab>
          </TabList>
          {/* forceMount keeps the Security step alive while you look at another tab. */}
          <TabPanel value="security" forceMount className="data-[state=inactive]:hidden">
            <Security key={backend.mode} backend={backend} labServers={lab ? servers : undefined} clocks={clocks} named={named} signed={signed !== null} oneApproval={oneApproval}
              onLedger={refresh} onOpenProof={setProof} onOpenReply={openReply} onGoAudit={() => { setTab("audit"); refresh(); }}
              onClearSample={lab ? undefined : () => { clearLedger(localStorage); resetSampleOps(); refresh(); }} />
          </TabPanel>
          <TabPanel value="operations"><Operations lab={lab} bridge={health !== null} onLedger={refresh} onOpenPatchProof={setPatchProof} onOpenImageProof={setImageProof} onOpenRuleProof={setRuleProof} onOpenTidyProof={setTidyProof} /></TabPanel>
          <TabPanel value="overview"><ServerGate><Overview /></ServerGate></TabPanel>
          <TabPanel value="findings"><ServerGate>{findingId ? <Detail id={findingId} /> : <Findings />}</ServerGate></TabPanel>
          <TabPanel value="estate"><Estate showSignIn={!lab}/></TabPanel>
          <TabPanel value="audit">
            <Audit feeds={feedLinesNow} entries={entries} onOpenProof={setProof} onOpenPatchProof={setPatchProof} onOpenImageProof={setImageProof} onOpenRuleProof={setRuleProof} onOpenTidyProof={setTidyProof} onOpenReply={openReply} lab={lab} onChanged={refresh} canClear={!lab && sampleEntries.length > 0}
              onClear={() => { clearLedger(localStorage); resetSampleOps(); refresh(); }} />
          </TabPanel>
        </Tabs>
      </div>
      <Palette open={palette} onClose={() => setPalette(false)} onTab={setTab} />
      <AgentSidebar open={agentOpen} onClose={() => setAgentOpen(false)} lab={lab} />
    </div>
  );
}
