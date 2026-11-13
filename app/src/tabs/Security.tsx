import { useEffect, useMemo, useRef, useState } from "react";
import { AdvisoryText } from "./AdvisoryText.tsx";
import { COLUMN_HELP, MAX_BYTES, isColumnProblem, looksBinary } from "../core/advisory.ts";
import type { LabServer } from "../core/lab.ts";
import { countServers, personItems, type FixGroup } from "../core/match.ts";
import type { TargetResult } from "../core/run.ts";
import { afterRollback, summarize, unreadRows, type Proof } from "../core/ledger.ts";
import { isLeft, labExample, labFleet, useProofUpdates, type Backend, type DropAnswer, type FileInput, type Inbox, type PendingFix } from "../backend.ts";
import { useAlwaysWhy } from "../why.ts";
import { SAMPLE_ADVISORY_CSV, SAMPLE_FILE_NAME } from "../core/samplenotice.ts";
import { Button, Card, Check, Pill, UrgencyChip, cn, when } from "../ui.tsx";
import { PartialState } from "./Other.tsx";
import { MAX_PDF_BYTES, PdfRefusal, isPdf, pdfText } from "../pdf.ts";
import { countOutcomes, personBySource, type Outcome } from "../core/notice.ts";
import type { RegisterRow } from "../core/register.ts";
import type { Clock } from "../core/critical.ts";
import { ClockChip } from "./Clock.tsx";
import { sourceLines } from "../core/source.ts";
import { typeName } from "../core/earned.ts";
import { batchPlanText, BATCH_SIZE } from "../core/batches.ts";
import { WINDOW_CLOSED, windowOpen, windowText, type RestartWindow } from "../core/fleet.ts";
import { plural } from "../core/plural.ts";
import { SAMPLE_TEAM_LEADER } from "../core/sample.ts";

type Step = "drop" | "review" | "second" | "running" | "done" | "declined";
const REASONS = ["Not now", "Wrong servers", "Already handled"];
const EMPTY: DropAnswer = { files: [], itemCount: 0, problems: [], match: { groups: [], needsPerson: [], notHere: [] } };

interface Props {
  backend: Backend;
  /** Real lab servers, shown above the drop area. Absent on sample data. */
  labServers?: LabServer[] | null;
  /** Called after anything that adds a line to the log. */
  onLedger: () => void;
  onOpenProof: (proof: Proof) => void;
  /** Opens the reply page for one dropped file. */
  onOpenReply: (dropId: string, file: string) => void;
  onGoAudit: () => void;
  /** Sample mode only: clears the sample log, so the demo can run again. */
  onClearSample?: () => void;
  /** The open critical notices, with their clock. Lab only. */
  clocks?: Clock[];
  /** True when this Mac has a people list: every action carries a name, and a critical fix needs two approvals. */
  named?: boolean;
  /** True while a person is signed in with a passkey (Goal 27). Comes from the page state, so the card redraws on sign-in and sign-out. */
  signed?: boolean;
  /** True in the lab when the people list was read and there is none: one person, and one approval for every fix (threat model R2). */
  oneApproval?: boolean;
}

/** The four outcomes of a notice, in the order the page shows them. */
const OUTCOMES: { id: Outcome; icon: string; label: string }[] = [
  { id: "fix", icon: "🩹", label: "Fix" }, { id: "hosted", icon: "☁️", label: "Hosted, no action" },
  { id: "not-ours", icon: "🚫", label: "Not ours" }, { id: "person", icon: "🙋", label: "Needs a person" },
];
const cveText = (cves: string[]) => (cves.length === 1 ? cves[0] : `${cves.length} CVEs`);


/** The lines of the notice that a "no action" row comes from, so a person confirms it with the words in front of them. */
function SourceText({ files, names, cves }: { files: FileInput[]; names: string[]; cves: string[] }) {
  // Worked out once for a row, not at every render: a drop can be several MB, and a tick of a box renders the page again.
  const key = `${names.join("\u0000")}\u0001${cves.join("\u0000")}`;
  const lines = useMemo(() => sourceLines(files, names, cves), [files, key]); // eslint-disable-line react-hooks/exhaustive-deps
  if (lines.length === 0) {
    return <p data-testid="source-missing" className="mt-1 rounded-xl bg-warn-bg p-2 text-sm font-bold text-warn">⚠️ The notice does not hold this name or number. The reader may have changed it. A person reads the notice before any confirm.</p>;
  }
  return (
    <ul data-testid="source-lines" className="mt-1 flex flex-col gap-1 rounded-xl border border-dashed border-muted p-2 text-sm text-muted">
      {lines.map((l, i) => <li key={i}><span className="font-bold">📄 {l.file}:</span> <q className="break-words">{l.line}</q></li>)}
    </ul>
  );
}

export function Security({ backend, labServers, onLedger, onOpenProof, onOpenReply, onGoAudit, onClearSample, clocks, named, signed, oneApproval }: Props) {
  const lab = backend.mode === "LAB";
  // Two approvals for a critical fix (Goal 8): in the lab with a people list (a manager gives the second one),
  // and on sample data (the Team leader gives it, as the sample manager role).
  const twoApprovals = !!named || !lab;
  const [step, setStep] = useState<Step>("drop");
  const [answer, setAnswer] = useState<DropAnswer>(EMPTY);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const { files, match } = answer;
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [openWhy, setOpenWhy] = useState<Set<string>>(new Set());
  const [declining, setDeclining] = useState(false);
  /** "Already handled" was pressed, but the log does not show the chosen groups as fixed: ask once more. */
  const [doubt, setDoubt] = useState(false);
  /** The names of the files dropped last, also those that could not be read. */
  const [dropped, setDropped] = useState<string[]>([]);
  // The text of the dropped notices: the page shows the lines that a "hosted" or "not ours" row comes from (threat model R5).
  const [sources, setSources] = useState<FileInput[]>([]);
  /** How the files of the last drop were read: a mail and its attachments, a scan (Goal 18). Not problems. */
  const [intake, setIntake] = useState<string[]>([]);
  /** The mail folder on this Mac (Goal 18): the mail files that wait there. Lab only. */
  const [inbox, setInbox] = useState<Inbox | null>(null);
  useEffect(() => {
    if (step !== "drop" || !backend.inbox) return;
    let live = true;
    void backend.inbox().then((now) => { if (live) setInbox(now); }, () => undefined);
    return () => { live = false; };
  }, [backend, step]);
  /** The sample log is cleared only after a second click, as in Audit. */
  const [clearing, setClearing] = useState(false);
  const [results, setResults] = useState<TargetResult[]>([]);
  const [proof, setProof] = useState<Proof | null>(null);
  useProofUpdates(backend, proof, setProof);
  const [reason, setReason] = useState("");
  const [over, setOver] = useState(false);
  const [pasted, setPasted] = useState("");
  /** The no-action outcomes confirmed for the list on screen. */
  const [confirmed, setConfirmed] = useState<Set<string>>(new Set());
  const input = useRef<HTMLInputElement>(null);
  /** Aborted when this tab goes away: a fix that is being followed goes on in the bridge, only the page's reads stop. */
  const leave = useRef(new AbortController());
  useEffect(() => { const c = new AbortController(); leave.current = c; return () => c.abort(); }, []);
  /** A critical fix after its first approval: it waits for a manager. */
  const [pending, setPending] = useState<PendingFix | null>(null);
  const [manager, setManager] = useState("");

  const chosen = useMemo(() => match.groups.filter((g) => picked.has(g.id)), [match, picked]);
  const serverCount = countServers(chosen);
  /** How many servers a fix touches at once: the fleet setting a manager chose (Goal 33). Read again whenever the ticked servers change. */
  const [batchSize, setBatchSize] = useState(BATCH_SIZE);
  const [restartWindow, setRestartWindow] = useState<RestartWindow | null>(null);
  useEffect(() => { let on = true; labFleet().then((f) => { if (on) { setBatchSize(f.settings.batchSize); setRestartWindow(f.settings.window); } }, () => undefined); return () => { on = false; }; }, [serverCount]);
  /** The reason a manager gives to start a restart fix while the window is closed (Goal 33). */
  const [windowReason, setWindowReason] = useState("");

  /** Everything that needs no restart. Restart fixes start unticked: a person decides those. */
  const safeIds = (a: DropAnswer) => a.match.groups.filter((g) => !g.restart).map((g) => g.id);

  async function load(inputs: FileInput[] | Promise<FileInput[]>, extraProblems: string[] = [], names: string[] = [], notes: string[] = []) {
    setDropped(names);
    setIntake(notes);
    setBusy(true);
    setError("");
    try {
      const files = await inputs;
      const a = await backend.drop(files, extraProblems, names);
      setSources(files);
      setAnswer(a);
      setPicked(new Set(safeIds(a)));
      setOpenWhy(new Set());
      setConfirmed(new Set());
      setDeclining(false);
      setDoubt(false);
      onLedger();
      if (a.auto?.runId && backend.followRun) {
        // Earned automation (Goal 11): the fix type is promoted, so the bridge started the fix by itself. The page only follows it.
        setResults([]);
        setProof(null);
        setStep("running");
        try {
          const done = await backend.followRun(a.auto.runId, setResults, leave.current.signal);
          setResults(done.results);
          setProof(done);
          setStep("done");
        } catch (e) { if (isLeft(e)) return false; setError((e as Error).message); setStep("review"); }
        onLedger();
      } else setStep("review");
      setBusy(false);
      return true;
    } catch (e) { setError((e as Error).message); }
    setBusy(false);
    return false;
  }

  /**
   * One dropped file, or one attachment of a mail, as text for the drop. `label` is its name on the page.
   * Nothing in a file runs. A problem is a line for a person; a note only says how a file was read.
   */
  async function readOne(label: string, file: File, inputs: FileInput[], problems: string[], notes: string[], top: boolean): Promise<void> {
    if (isPdf(file)) {
      // A PDF notice: only its text goes on. The AI agent reads that text like any other notice.
      if (file.size > MAX_PDF_BYTES) { problems.push(`${label}: the PDF is larger than 5 MB`); return; }
      let text = "";
      let refused = "";
      try { text = await pdfText(file); } catch (e) { if (e instanceof PdfRefusal) refused = e.message; /* else handled below */ }
      if (refused) { problems.push(`${label}: ${refused}`); return; }
      let why = "It may be a scan or damaged";
      if (!text && backend.readScan) {
        // A scan has no text in it (Goal 18): the bridge reads the pages with the text recognition of this Mac. Nothing leaves the Mac.
        try {
          const scan = await backend.readScan(file);
          text = scan.text;
          if (text) notes.push(`📷 ${label} is a scan. Its text was read on this Mac. Check the numbers against the original.${scan.skipped ? ` ⚠️ ${scan.skipped} page${scan.skipped === 1 ? " was" : "s were"} not read (only the first 30 pages are read). Check the rest by hand.` : ""}`);
          else why = "It is a scan, and no words were found on it";
        } catch (e) { why = `It is a scan. ${(e as Error).message}`; }
      }
      if (!text) problems.push(`${label}: no text could be read from this PDF. ${why}`);
      else if (text.length > MAX_BYTES) problems.push(`${label}: the PDF has more than 256 KB of text`);
      else inputs.push({ name: label, text });
    } else if (/\.xl(s|sm|sb|t|tm)$/i.test(file.name)) {
      // Only .xlsx is read: a file with macros, or the old binary format, is never opened.
      problems.push(`${label}: ${/m$/i.test(file.name) ? "a file with macros" : "this Excel format"} (.${file.name.split(".").pop()}) is not read. Save it as .xlsx`);
    } else if (/\.xlsx$/i.test(file.name)) {
      // An Excel file: only its cell values go on, as CSV text. Nothing in the file runs.
      try {
        const { xlsxToCsv } = await import("../core/xlsx.ts");
        inputs.push({ name: label, text: await xlsxToCsv(await file.arrayBuffer()) });
      } catch (e) { problems.push(`${label}: ${(e as Error).message}`); }
    } else if (top && /\.eml$/i.test(file.name)) {
      // A mail file (Goal 18): its words, and each attachment as a file of its own.
      const { MAX_EML_BYTES, looksLikeMail, mailNote, parseMail } = await import("../core/eml.ts");
      if (file.size > MAX_EML_BYTES) { problems.push(`${label}: the mail is larger than 8 MB`); return; }
      const bytes = new Uint8Array(await file.arrayBuffer());
      if (!looksLikeMail(new TextDecoder("latin1").decode(bytes.subarray(0, 16_384)))) {
        if (file.size > MAX_BYTES) problems.push(`${label}: the file is larger than 256 KB`); else inputs.push({ name: label, text: await file.text() });
        return;
      }
      const mail = parseMail(bytes);
      const before = inputs.length, problemsBefore = problems.length;
      // The bridge takes 20 inputs at most: one place is kept for the words of the mail, and what does not fit is told, not dropped silently.
      const room = Math.max(0, 20 - 1 - inputs.length);
      for (const f of mail.files.slice(0, room)) await readOne(`${label.slice(0, 50)} › ${f.name.slice(-60)}`, new File([f.bytes as BlobPart], f.name), inputs, problems, notes, false);
      if (mail.files.length > room) mail.skipped.push(`${mail.files.length - room} attachment${mail.files.length - room === 1 ? "" : "s"} (at most 20 files are read in one go; drop the mail again)`);
      // An attachment that is not text, or that gave a problem, could not be read: the note must not say it was (validation #80/3).
      const binary = inputs.slice(before).filter((i) => looksBinary(i.text)).length, refused = problems.length - problemsBefore;
      const usable = inputs.length - before - binary;
      // The words of the mail go on when they name a CVE, or when no attachment could be used.
      if (mail.text && inputs.length < 20 && (/CVE-\d{4}-\d{4,7}/i.test(mail.text) || !usable)) inputs.splice(before, 0, { name: label, text: mail.text.slice(0, MAX_BYTES) });
      notes.push(mailNote(label, mail, usable, binary + refused));
    } else if (file.size > MAX_BYTES) problems.push(`${label}: the file is larger than 256 KB`);
    else inputs.push({ name: label, text: await file.text() });
  }

  /** The test mailbox (Goal 36): what the last fetch did, in words. */
  const [pulled, setPulled] = useState("");
  async function pullInbox() {
    if (!backend.inboxPull) return;
    setBusy(true); setPulled("");
    try {
      const r = await backend.inboxPull();
      setPulled(r.fetched ? `${r.fetched} new mail${r.fetched === 1 ? "" : "s"} copied to the mail folder.` : "No new mail in the test mailbox.");
      setInbox(await backend.inbox!());
    } catch (e) { setPulled(e instanceof Error ? e.message : "The test mailbox could not be read."); }
    setBusy(false);
  }

  /** Reads the mail files that wait in the mail folder, like a drop. A mail that was read moves to the folder "read". */
  async function readInbox() {
    if (!backend.inboxRead || !inbox?.files.length) return;
    const inputs: FileInput[] = [], problems: string[] = [], notes: string[] = [];
    const names = inbox.files.map((f) => f.name);
    setBusy(true);
    const read: string[] = []; // only a mail that could be fetched moves to "read"
    for (const name of names) {
      try { const bytes = await backend.inboxRead(name); read.push(name); await readOne(name, new File([bytes as BlobPart], name), inputs, problems, notes, true); }
      catch (e) { problems.push(`${name}: ${(e as Error).message}`); }
    }
    notes.unshift(`📬 ${names.length} mail file${names.length === 1 ? "" : "s"} from the mail folder. After this, ${names.length === 1 ? "it is" : "they are"} in its folder "read".`);
    if (await load(inputs, problems, names, notes)) await backend.inboxDone?.(read).catch(() => undefined);
  }

  async function readFiles(list: FileList | null) {
    if (!list?.length) return;
    const inputs: FileInput[] = [];
    const tooBig: string[] = [];
    // Taken now: the file input is reset right after this call starts, and its list empties with it.
    const names = Array.from(list).map((f) => f.name);
    setBusy(true);
    const notes: string[] = [];
    for (const file of Array.from(list)) await readOne(file.name, file, inputs, tooBig, notes, true);
    await load(inputs, tooBig, names, notes);
  }

  function toggle(set: Set<string>, id: string): Set<string> {
    const next = new Set(set);
    if (next.has(id)) next.delete(id); else next.add(id);
    return next;
  }

  async function approve(reason?: string) {
    if (busy) return; // one click, one run
    setBusy(true);
    setError("");
    setResults([]);
    setProof(null);
    setStep("running");
    try {
      const done = await backend.approve(answer, chosen, setResults, reason, leave.current.signal);
      if ("pendingId" in done) {
        // A critical fix: this was the first approval. Nothing has run; a manager gives the second one.
        setPending(done);
        setManager(done.managers[0] ?? "");
        setDeclining(false);
        setStep("second");
      } else {
        setResults(done.results);
        setProof(done);
        setStep("done");
      }
    } catch (e) {
      if (isLeft(e)) return;
      setError((e as Error).message);
      setStep("review");
    }
    onLedger();
    setBusy(false);
  }

  async function decline(why: string) {
    setError("");
    try {
      await backend.decline(answer, chosen, why);
      setReason(why);
      setStep("declined");
      onLedger();
    } catch (e) { setError((e as Error).message); }
  }

  async function approveSecond(reason?: string) {
    if (busy || !pending) return; // one click, one run
    setBusy(true);
    setError("");
    setResults([]);
    setProof(null);
    setStep("running");
    try {
      const done = await backend.second!(pending, manager || pending.managers[0], setResults, reason, leave.current.signal);
      setResults(done.results);
      setProof(done);
      setPending(null);
      setStep("done");
    } catch (e) {
      if (isLeft(e)) return;
      setError((e as Error).message);
      setStep("second");
    }
    onLedger();
    setBusy(false);
  }

  async function declineSecond(why: string) {
    if (!pending) return;
    setError("");
    try {
      await backend.declineSecond!(pending, why);
      setReason(why);
      setPending(null);
      setStep("declined");
      onLedger();
    } catch (e) { setError((e as Error).message); }
  }

  async function confirm(outcome: "hosted" | "not-ours") {
    setError("");
    try {
      await backend.confirm!(answer, outcome);
      setConfirmed((c) => new Set(c).add(outcome));
      onLedger();
    } catch (e) { setError((e as Error).message); }
  }

  /** One reply page per dropped notice, for the team that sent it. */
  const replyLinks = answer.dropId && (answer.answers ?? []).some((a) => a.rows.length > 0) && (
    <div className="flex flex-wrap items-center gap-2" data-testid="reply-links">
      <span className="text-sm text-muted">Reply for the sender:</span>
      {answer.answers!.filter((a) => a.rows.length > 0).map((a) => <Button key={a.file} size="sm" onClick={() => onOpenReply(answer.dropId!, a.file)}>📨 {a.file}</Button>)}
    </div>
  );

  /** The open critical notices: 72 hours for the reply, 7 days for the fix. Red when the time is over. */
  const clockCard = lab && (clocks?.length ?? 0) > 0 && (
    <Card className="flex flex-col gap-2 border-2 border-crit p-5" data-testid="clocks">
      <b className="text-xl">⏰ Critical notices: {clocks!.length} open</b>
      <ul className="flex flex-col gap-2">
        {clocks!.map((c) => (
          <li key={`${c.dropId}|${c.file}`} data-testid="clock" data-file={c.file} className="flex flex-col gap-2 rounded-2xl bg-surface-2 p-3">
            <span><b>{c.file}</b> <span className="text-sm text-muted">received {when(c.receivedAt)}</span></span>
            <span className="flex flex-wrap items-center gap-2">
              <ClockChip label="Reply (72 hours)" part={c.reply} testid="clock-reply" />
              <ClockChip label="Fix (7 days)" part={c.fix} testid="clock-fix" />
              <Button size="sm" onClick={() => onOpenReply(c.dropId, c.file)}>Open</Button>
            </span>
          </li>
        ))}
      </ul>
    </Card>
  );

  const windowClosed = error.startsWith(WINDOW_CLOSED);
  const problem = error && (
    <div className="flex flex-col gap-3">
      <p role="alert" className="rounded-2xl bg-warn-bg p-4 font-bold text-warn">⚠️ {error}</p>
      {windowClosed && (
        <div data-testid="window-override" className="flex flex-wrap items-center gap-3">
          <input data-testid="window-reason" className="min-w-64 flex-1 rounded-xl border border-line bg-card px-3 py-2" placeholder="Why now? (a manager, with a reason)" value={windowReason} maxLength={200} onChange={(e) => setWindowReason(e.target.value)} />
          <Button variant="outline" data-testid="window-start-now" disabled={busy || !windowReason.trim()} onClick={() => void (step === "second" ? approveSecond(windowReason) : approve(windowReason))}>Start now, outside the window</Button>
        </div>
      )}
    </div>
  );

  if (step === "drop") {
    const online = labServers?.filter((s) => s.online) ?? [];
    return (
      <div className="flex flex-col gap-4">
      {lab && (
        <Card className="flex flex-col gap-2 p-5" data-testid="lab-servers">
          <b className="text-xl">{labServers == null ? "Looking for lab servers…"
            : labServers.length === 0 ? "No lab server is running" : `${plural(online.length, "lab server")} online`}</b>
          {labServers?.length === 0 && <span className="text-muted">Start them with <code>lab/lab.sh up</code>. They delete themselves when idle.</span>}
          <ul className="flex flex-col gap-1">
            {labServers?.map((s) => (
              <li key={s.name} className="flex flex-wrap items-center justify-between gap-2">
                <span><span aria-hidden="true">{s.online ? "🟢" : "⚪"}</span> <b>{s.name}</b></span>
                <span className="tabular text-sm text-muted">{s.scanned ? `${s.findings.toLocaleString("en-US")} open findings` : "scanner still starting"}</span>
              </li>
            ))}
          </ul>
        </Card>
      )}
      {clockCard}
      {problem}
      <div
        onDragOver={(e) => { e.preventDefault(); setOver(true); }}
        onDragLeave={() => setOver(false)}
        onDrop={(e) => { e.preventDefault(); setOver(false); void readFiles(e.dataTransfer.files); }}
        className={cn("flex flex-col items-center gap-4 rounded-3xl border-4 border-dashed bg-surface px-6 py-14 text-center transition-colors",
          over ? "border-go bg-brand-soft" : "border-line")}>
        <div className="text-6xl leading-none" aria-hidden="true">📄</div>
        <h2 className="text-3xl font-bold">{busy ? "Reading…" : "Drop security files here"}</h2>
        <p className="text-muted">{lab ? "CSV, Excel, JSON, or a notice as text or PDF. Many files at once is fine." : "CSV, Excel or JSON. Many files at once is fine."}</p>
        <input ref={input} id="advisory-files" type="file" multiple accept={lab ? ".csv,.json,.xlsx,.txt,.eml,.md,.pdf,text/csv,application/json,text/plain,application/pdf,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
          : ".csv,.json,.xlsx,text/csv,application/json,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"} className="hidden"
          onChange={(e) => { void readFiles(e.target.files); e.target.value = ""; }} />
        <div className="flex flex-wrap justify-center gap-3">
          {lab
            ? <Button variant="go" size="lg" disabled={busy} onClick={() => void load(labExample().then((f) => [f]))}>Use the lab example</Button>
            : <Button variant="go" size="lg" disabled={busy} onClick={() => void load([{ name: SAMPLE_FILE_NAME, text: SAMPLE_ADVISORY_CSV }])}>Use the sample file</Button>}
          <Button size="lg" disabled={busy} onClick={() => input.current?.click()}>Choose files</Button>
        </div>
      </div>
      {lab && inbox && (
        <Card data-testid="inbox" className="flex flex-col gap-2 p-5">
          <p className="text-xl font-bold">📬 Mail folder: {inbox.waiting ? `${inbox.waiting} mail file${inbox.waiting === 1 ? "" : "s"} wait${inbox.waiting === 1 ? "s" : ""}` : "empty"}</p>
          <p className="text-sm text-muted">Save a mail as a file (.eml) into <span className="font-mono">{inbox.dir}</span>. There is no mailbox login. A mail that was read moves to the folder "read" in it.</p>
          {inbox.mailbox && backend.inboxPull && (
            <div className="flex flex-wrap items-center gap-3">
              <Button data-testid="inbox-pull" disabled={busy} onClick={() => void pullInbox()}>Fetch from the test mailbox</Button>
              <span className="text-sm text-muted">Receive only. All mail there is fake test mail.</span>
              {pulled && <span data-testid="inbox-pulled" className="text-sm">{pulled}</span>}
            </div>
          )}
          {inbox.files.length > 0 && (
            <>
              <ul className="list-disc pl-6 text-sm">{inbox.files.map((f) => <li key={f.name}>{f.name} <span className="text-muted">({when(f.at)})</span></li>)}</ul>
              <div><Button data-testid="inbox-read" disabled={busy} onClick={() => void readInbox()}>Read {inbox.files.length === inbox.waiting ? (inbox.files.length === 1 ? "it" : "them") : `the first ${inbox.files.length}`}</Button></div>
            </>
          )}
          {inbox.tooBig.length > 0 && <p className="text-sm text-warn">Larger than 8 MB, not read: {inbox.tooBig.join(", ")}</p>}
        </Card>
      )}
      {lab && (
        <Card className="flex flex-col gap-3 p-5">
          <label htmlFor="notice-text" className="text-xl font-bold">✉️ Or paste a notice</label>
          <textarea id="notice-text" value={pasted} onChange={(e) => setPasted(e.target.value.slice(0, MAX_BYTES))} rows={4}
            placeholder="An email or a bulletin from a vendor or an agency. The AI agent finds the CVE numbers and packages. It only reads."
            className="w-full rounded-2xl border-2 border-line bg-surface p-3" />
          <div><Button disabled={busy || !pasted.trim()} onClick={() => void load([{ name: "pasted-notice.txt", text: pasted }]).then(() => setPasted(""))}>Read this notice</Button></div>
        </Card>
      )}
      </div>
    );
  }

  if (step === "review") {
    const nothing = match.groups.length === 0;
    const handled = match.handled ?? [];
    // Nothing new: every fix was handled before, and every no-action row was confirmed before by a person.
    const allHandled = nothing && match.needsPerson.length === 0 && !match.unchecked?.length && !(answer.answers ?? []).some((a) => a.unread) && !match.register?.some((r) => r.outcome === "person" || !r.before)
      && (handled.length > 0 || (match.register ?? []).length > 0);
    const hasRestart = match.groups.some((g) => g.restart);
    const restartChosen = chosen.some((g) => g.restart);
    const criticalChosen = twoApprovals && chosen.some((g) => g.critical);
    // What the product register says about rows with no finding on any server.
    const reg = (o: RegisterRow["outcome"]) => (match.register ?? []).filter((r) => r.outcome === o);
    const hosted = reg("hosted"), notOurs = reg("not-ours"), owned = reg("person");
    const count = answer.answers ? countOutcomes(answer.answers) : null;
    const unchecked = match.unchecked ?? [];
    // Notices that could not be read into rows: a person reads them.
    const unread = (answer.answers ?? []).filter((a) => a.unread);
    const sameAs = (answer.answers ?? []).filter((a) => a.sameAs);
    // Rows and files that could not be read. Each one is an open item for a person, never an all-clear.
    const unreadList = unreadRows(answer.problems);
    const otherProblems = answer.problems.filter((p) => !unreadList.includes(p));
    // Nothing at all could be read from the files: say so in red, with the reason open.
    const couldNotRead = answer.itemCount === 0 && unreadList.length > 0 && !(answer.notes?.length) && !unread.length && !sameAs.length;
    const bySource = personBySource(answer.answers ?? [], match.needsPerson, owned);
    const people = personItems(match.needsPerson) + owned.length + unchecked.length + unread.length + (couldNotRead ? 0 : unreadList.length);
    // The counters: a file, row or notice that could not be read is one item for a person, as the text says (validation #61/4).
    // A notice that could not be read is in the count already (its row "The whole notice"), so it is not added again (validation #80/2).
    const shown = (o: keyof NonNullable<typeof count>) => (count?.[o] ?? 0) + (o === "person" ? unreadList.length : 0);
    // Every file that was dropped, also those the page could not open.
    const shownFiles = dropped.length ? dropped : files;
    const title = couldNotRead ? `❌ Could not read ${shownFiles.length > 1 ? "these files" : "this file"}`
      : allHandled && !unreadList.length ? "♻️ Already handled. Nothing new to do"
      : !nothing ? `${plural(countServers(match.groups), "server")} need${countServers(match.groups) === 1 ? "s" : ""} a fix`
      : people > 0 ? `🙋 ${plural(people, "item")} need${people === 1 ? "s" : ""} a person`
      : hosted.length && !notOurs.length && !people ? "☁️ Hosted. No action needed"
      : notOurs.length && !hosted.length && !people ? "🚫 Not ours. No action needed"
      : hosted.length && notOurs.length && !people ? "No action needed"
      : !people && !hosted.length && !notOurs.length && (match.safe?.length ?? 0) + (match.current?.length ?? 0) > 0 ? "✅ Already safe. Nothing to do"
      : "Nothing to fix automatically";
    return (
      <div className="flex flex-col gap-5">
        <div>
          <h2 data-testid="review" className={cn("text-4xl font-bold leading-tight", couldNotRead && "text-crit")}>{title}</h2>
          <p className="text-muted">From {shownFiles.join(", ") || "your files"}. {nothing ? "" : hasRestart ? "Everything that needs no restart is already ticked." : "Everything safe is already ticked."}</p>
        </div>
        {problem}
        {answer.auto?.skipped && <p data-testid="auto-skipped" className="rounded-2xl bg-surface-2 p-4">⚡ {answer.auto.skipped}</p>}
        {couldNotRead && (
          <div data-testid="could-not-read" role="alert" className="flex flex-col gap-2 rounded-3xl border-2 border-crit bg-crit-bg p-5 text-crit">
            <p className="font-bold">🙋 Nothing was read, so nothing was checked. This is not an all-clear: a person reads {shownFiles.length > 1 ? "these files" : "this file"}.</p>
            <ul className="list-disc pl-6">{unreadList.map((p, i) => <li key={i}>{p}</li>)}</ul>
            {/* The column hint only for a table that was read but had the wrong columns (validation #64). */}
            {unreadList.some(isColumnProblem) && <p data-testid="column-help" className="text-sm">{COLUMN_HELP} {lab ? "A notice as text or PDF is read by the AI agent." : "A notice as text or PDF is read in the lab only."}</p>}
          </div>
        )}
        {count && answer.register && (
          <ul data-testid="outcomes" className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            {OUTCOMES.map((o) => (
              <li key={o.id} data-testid={`outcome-${o.id}`} data-count={shown(o.id)}
                className={cn("flex flex-col rounded-2xl border-2 p-3", shown(o.id) ? "border-ink bg-surface" : "border-line bg-surface-2 text-muted")}>
                <span className="tabular text-3xl font-bold leading-none">{shown(o.id)}</span>
                <span className="mt-1 text-sm font-bold"><span aria-hidden="true">{o.icon}</span> {o.label}</span>
              </li>
            ))}
          </ul>
        )}
        {intake.length > 0 && (
          <ul data-testid="intake-notes" className="flex flex-col gap-1 rounded-3xl bg-surface-2 p-5 text-muted">
            {intake.map((n, i) => <li key={i}>{n}</li>)}
          </ul>
        )}
        {answer.notes?.map((n) => (
          <div key={n.file} data-testid="agent-note" className="rounded-3xl bg-surface-2 p-5">
            <p className="font-bold">🤖 The AI agent read {n.file} and found {n.rows ? plural(n.rows, "item") : "no CVE number"}.</p>
            <p className="text-muted">{n.summary} {n.rows ? "The scanner then checked each item. " : ""}The agent runs nothing.</p>
            {(n.items?.length ?? 0) > 0 && (
              <ul data-testid="agent-items" className="mt-2 flex flex-wrap gap-2">
                {n.items!.slice(0, 40).map((i) => <li key={`${i.cve}-${i.pkg}`} className="tabular rounded-full border border-line bg-surface px-3 py-1 text-sm"><b>{i.cve}</b> · {i.pkg}</li>)}
              </ul>
            )}
          </div>
        ))}

        {answer.agent && <p data-testid="agent-cost" className="text-sm text-muted">🤖 {answer.agent}. An estimate at list price, not a bill.</p>}

        {sameAs.map((a) => (
          <div key={a.file} data-testid="same-as" className="rounded-3xl bg-surface-2 p-5">
            <p className="font-bold">🤖 The AI agent reads {a.file} as the same advice as {a.sameAs!.file}, received on {when(a.sameAs!.at)}.</p>
            <p className="text-muted">{a.sameAs!.reason} The items of that earlier notice were checked again just now. If this is wrong, a person reads the notice.</p>
          </div>
        ))}

        {!lab && handled.length > 0 && onClearSample && (
          <p data-testid="sample-again" className="flex flex-wrap items-center gap-2 rounded-2xl bg-surface-2 p-4">
            🔁 Start the demo again: clear the sample log.
            {clearing
              ? <><b>Clear the whole sample log?</b> <Button size="sm" onClick={() => { onClearSample(); setClearing(false); setStep("drop"); }}>Yes, clear it</Button>
                  <Button size="sm" variant="quiet" onClick={() => setClearing(false)}>Cancel</Button></>
              : <Button size="sm" onClick={() => setClearing(true)}>Clear sample log</Button>}
          </p>
        )}
        {handled.length > 0 && (
          <div data-testid="handled" className="rounded-3xl bg-ok-bg p-5 text-ok">
            <p className="font-bold">♻️ Handled before. No new task for {handled.length === 1 ? "this" : "these"}.</p>
            <ul className="mt-1 flex flex-col gap-1">
              {handled.map((h) => (
                <li key={`${h.entryId}-${h.pkg}`} className="flex flex-wrap items-center gap-2">
                  <span><b>{h.pkg}</b> ({h.cves.length === 1 ? h.cves[0] : `${h.cves.length} CVEs`}) on {plural(h.servers.length, "server")}: handled on {when(h.at)}.</span>
                  {backend.proofById && <Button size="sm" onClick={() => void backend.proofById!(h.entryId).then((p) => { if (p) onOpenProof(p); })}>Open proof</Button>}
                </li>
              ))}
            </ul>
          </div>
        )}

        {!nothing && (
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-sm text-muted">Select:</span>
            <Button size="sm" onClick={() => setPicked(new Set(safeIds(answer)))}>{hasRestart ? "All without restart" : "All"}</Button>
            {match.groups.some((g) => g.urgency === "urgent") &&
              <Button size="sm" onClick={() => setPicked(new Set(match.groups.filter((g) => g.urgency === "urgent").map((g) => g.id)))}>Urgent only</Button>}
            <Button size="sm" onClick={() => setPicked(new Set())}>None</Button>
          </div>
        )}

        {match.groups.map((g) => <GroupCard key={g.id} group={g} two={twoApprovals ? (lab ? "a manager's" : `the ${SAMPLE_TEAM_LEADER}'s`) : ""} checked={picked.has(g.id)} open={openWhy.has(g.id)}
          onCheck={() => setPicked((s) => toggle(s, g.id))} onWhy={() => setOpenWhy((s) => toggle(s, g.id))} />)}

        {people > 0 && (
          <div data-testid="needs-person" className="rounded-3xl bg-warn-bg p-5 text-warn">
            <p className="font-bold">🙋 Needs a person. {nothing ? "This tool cannot fix it." : "Not part of this fix."}</p>
            {match.scannerBehind && <p data-testid="scanner-behind">⏳ The scanner may not be finished with these servers. Drop the file again in a few minutes.</p>}
            <ul className="mt-1">
              {/* Each file's lines under its own name when the drop has several files (validation #80/1). */}
              {bySource.map((g) => (
                <li key={g.file || "other"} data-testid="person-source" data-file={g.file}>
                  {bySource.length > 1 && <p data-testid="person-source-head" className="mt-2 font-bold">📄 {g.file || "Other files"}</p>}
                  <ul className={bySource.length > 1 ? "pl-6" : ""}>
                    {g.people.map((p) => <li key={`${p.server}-${p.pkg}`}>{p.server}: {p.pkg}. {p.reason}</li>)}
                    {g.owned.map((r) => <li key={`${r.name}-${r.before?.dropId ?? ""}`}><b>{r.product ?? r.name}</b> ({cveText(r.cves)}): {r.reason}
                      <SourceText files={sources} names={[r.name, ...r.names]} cves={r.cves} />
                      {r.before && <span data-testid="seen-before"> ♻️ Seen before, on {when(r.before.at)} ({r.before.file}). It is still open.</span>}</li>)}
                  </ul>
                </li>
              ))}
              {bySource.length > 1 && (unread.length > 0 || (!couldNotRead && unreadList.length > 0) || unchecked.length > 0) &&
                <li data-testid="person-source-head" className="mt-2 font-bold">❓ Could not be read or checked</li>}
              {unread.map((a) => <li key={a.file} data-testid="unread"><b>{a.file}</b>: {a.unread}</li>)}
              {!couldNotRead && unreadList.map((p, i) => <li key={`u${i}`} data-testid="unread-row">❓ Could not read: {p}</li>)}
              {unchecked.length > 0 && <li data-testid="unchecked">Could not be checked, because no lab server answered: {unchecked.join("; ")}. Drop the notice again when the servers run.</li>}
            </ul>
          </div>
        )}

        {([["hosted", hosted, "☁️ Hosted, no action", "Confirm: no action"], ["not-ours", notOurs, "🚫 Not ours", "Confirm: not ours"]] as const).map(([id, rows, head, button]) => rows.length > 0 && (
          <div key={id} data-testid={id} className="flex flex-col gap-2 rounded-3xl border-2 border-line bg-surface p-5">
            <p className="text-xl font-bold">{head}</p>
            <ul>
              {rows.map((r) => <li key={`${r.name}-${r.before?.dropId ?? ""}`}><b>{r.product ?? r.name}</b> ({cveText(r.cves)}): {r.reason}
                <SourceText files={sources} names={[r.name, ...r.names]} cves={r.cves} />
                {r.before && <span data-testid="confirmed-before" className="font-bold text-ok"> ♻️ Confirmed before, on {when(r.before.confirmedAt ?? r.before.at)} ({r.before.file}). No second confirm is needed.</span>}</li>)}
            </ul>
            {rows.every((r) => r.before) ? null : confirmed.has(id)
              ? <p data-testid={`${id}-confirmed`} className="font-bold text-ok">✅ Recorded. Nothing was sent to any server.</p>
              : backend.confirm && <div><Button onClick={() => void confirm(id)}>{button}</Button> <span className="text-sm text-muted">One click. It only writes a line in Audit.</span></div>}
          </div>
        ))}

        {(match.alreadyFixed?.length ?? 0) > 0 && (
          <p data-testid="already-fixed" className="rounded-2xl bg-ok-bg p-4 text-ok">
            ✅ Already fixed: {match.alreadyFixed!.join("; ")}. The scanner has not caught up yet.
          </p>
        )}
        {(match.safe?.length ?? 0) > 0 && (
          <div className="flex flex-col gap-1 rounded-2xl bg-ok-bg p-4 text-ok">
            <p data-testid="safe">✅ Already on a safe version: {match.safe!.join("; ")}.</p>
            {/* For Ops: which source closed each row, what is installed, how old the feed is. */}
            {Object.entries(match.safeBecause ?? {}).map(([cve, why]) => <p key={cve} data-testid="safe-source" className="text-sm">{cve}: <AdvisoryText text={why} /></p>)}
          </div>
        )}
        {(match.current?.length ?? 0) > 0 && (
          <ul data-testid="current" className="flex flex-col gap-1 rounded-2xl bg-ok-bg p-4 text-ok">
            {match.current!.map((r) => <li key={`${r.product}-${r.cves.join()}`}>✅ <b>{r.product ?? r.name}</b> ({r.cves.join(", ")}): {r.reason} <span className="text-sm">The version comes from the product register.</span></li>)}
          </ul>
        )}
        {(match.notHere.length > 0 || otherProblems.length > 0) && (
          <details className="text-muted">
            <summary className="cursor-pointer">
              {[match.notHere.length ? (lab ? `${plural(match.notHere.length, "item")} with no open finding in the lab` : `${plural(match.notHere.length, "package")} not in your lab`) : "",
                otherProblems.length ? plural(otherProblems.length, "note") : ""].filter(Boolean).join(" · ")}
            </summary>
            <ul className="mt-2 list-disc pl-6 text-sm">
              {match.notHere.map((p) => <li key={p}>{lab ? "The scanner has no open finding for" : "Not installed anywhere:"} {p}</li>)}
              {otherProblems.map((p, i) => <li key={i}>{p}</li>)}
            </ul>
          </details>
        )}

        {!nothing && oneApproval && (
          <p data-testid="one-approval" className="rounded-2xl bg-warn-bg p-3 font-bold text-warn">☝️ One approval only. This Mac has no people list, so one click approves every fix, a critical one too.</p>
        )}

        {!nothing && lab && restartChosen && restartWindow && (
          <p data-testid="window-plan" className="text-muted">🚪 This fix restarts a server. Restart window: {windowText(restartWindow)}. {windowOpen(restartWindow, new Date()) ? "It is open now." : `It is closed now: a manager can start it anyway, with a reason.`}</p>
        )}
        {!nothing && lab && serverCount > 1 && <p data-testid="batch-plan" className="text-muted">🧩 The plan for the ticked servers: {batchPlanText(serverCount, batchSize)}.</p>}
        <div className="flex flex-wrap items-center gap-3 pt-2">
          {!nothing && (
            <Button variant="go" size="lg" disabled={serverCount === 0 || busy} onClick={() => void approve()}>
              {serverCount === 0 ? "Tick at least one group" : `Approve fix${restartChosen ? " and restart" : ""} on ${plural(serverCount, "server")}${criticalChosen ? ": first of two approvals" : ""}`}
            </Button>
          )}
          {!nothing && <Button size="lg" onClick={() => setDeclining(true)}>Decline</Button>}
          <Button variant="quiet" onClick={() => setStep("drop")}>Other files</Button>
        </div>
        {replyLinks}
        {declining && !doubt && (
          <div ref={(el) => el?.scrollIntoView({ block: "nearest" })} data-testid="decline-reasons" className="flex flex-wrap items-center gap-2">
            <span className="font-bold">Why?</span>
            {/* "Already handled" is checked against the log: the groups on this list are not fixed there. */}
            {REASONS.map((r) => <Button key={r} onClick={() => (r === "Already handled" && (chosen.length || match.needsPerson.length) ? setDoubt(true) : void decline(r))}>{r}</Button>)}
            <Button variant="quiet" onClick={() => setDeclining(false)}>Cancel</Button>
          </div>
        )}
        {declining && doubt && (
          <div ref={(el) => el?.scrollIntoView({ block: "nearest" })} data-testid="handled-doubt" className="flex flex-col gap-2 rounded-3xl bg-warn-bg p-5 text-warn">
            <p className="font-bold">⚠️ The log does not show {chosen.length + match.needsPerson.length === 1 ? "this" : "these"} as closed:</p>
            <ul className="list-disc pl-6">
              {chosen.map((g) => <li key={g.id}>{g.pkg} → {g.fixedVersion} on {plural(g.servers.length, "server")}{g.skippedAt ? `. Skipped on purpose on ${when(g.skippedAt)}` : ""}</li>)}
              {match.needsPerson.map((p) => <li key={`p-${p.server}-${p.pkg}`} data-testid="doubt-person">{p.pkg} on {p.server}: needs a person</li>)}
            </ul>
            <div className="flex flex-wrap items-center gap-2">
              <Button onClick={() => void decline("Already handled, not shown as fixed in the log")}>Save “Already handled” anyway</Button>
              <Button variant="quiet" onClick={() => { setDoubt(false); setDeclining(false); }}>Cancel</Button>
            </div>
          </div>
        )}
      </div>
    );
  }

  if (step === "second" && pending) {
    return (
      <div className="flex flex-col gap-5" data-testid="second-approval" data-pending={pending.pendingId}>
        <div>
          <h2 className="text-4xl font-bold leading-tight">⏳ Waits for the {lab ? "management" : `${SAMPLE_TEAM_LEADER}'s`} approval</h2>
          <p className="text-muted">This fix is critical. It needs two approvals. Nothing has run yet.</p>
        </div>
        {problem}
        {clockCard}
        <Card className="flex flex-col gap-3 p-5">
          <ul className="flex flex-col gap-1">{pending.why.map((w) => <li key={w} data-testid="second-why" className="font-bold text-crit">🚨 {w}</li>)}</ul>
          <dl className="grid grid-cols-[auto_1fr] gap-x-6 gap-y-1">
            <dt className="text-muted">The fix</dt><dd className="font-bold">{plural(pending.plan.targets.length, "fix")} on {plural(pending.servers, "server")}, from {pending.plan.files.join(", ")}</dd>
            <dt className="text-muted">First approval</dt><dd data-testid="second-first" className="font-bold">✅ {pending.first}</dd>
            <dt className="text-muted">Plan fingerprint</dt><dd className="font-mono text-sm">{pending.plan.digest.slice(0, 16)}</dd>
          </dl>
          {lab && !!signed
            ? <p data-testid="second-signed" className="font-bold">🔑 The manager who is signed in gives this approval.</p>
            : <label className="flex flex-wrap items-center gap-2 font-bold">{lab ? "Manager" : SAMPLE_TEAM_LEADER}
                <select data-testid="second-person" value={manager} onChange={(e) => setManager(e.target.value)} className="rounded-full border-2 border-line bg-surface px-3 py-1.5">
                  {pending.managers.map((m) => <option key={m} value={m}>{m}</option>)}
                </select>
              </label>}
          <p className="text-sm text-muted">{lab ? (signed ? "It must be a manager, and not the person who gave the first approval. The bridge takes the name from the sign-in, not from the page."
            : "The manager picks their own name and presses the button. It cannot be the person who gave the first approval. There is no sign-in on this page: the name is recorded as it was picked.")
            : `Sample data: the ${SAMPLE_TEAM_LEADER} gives the second approval. It cannot be the person who gave the first approval. In the lab a manager from the people list gives it.`}</p>
        </Card>
        <div className="flex flex-wrap items-center gap-3">
          <Button variant="go" size="lg" data-testid="second-approve" disabled={busy} onClick={() => void approveSecond()}>✅ {lab ? "Management" : SAMPLE_TEAM_LEADER} approval: fix {plural(pending.servers, "server")}</Button>
          <Button size="lg" onClick={() => setDeclining(true)}>Decline</Button>
        </div>
        {declining && (
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-bold">Why?</span>
            {REASONS.map((r) => <Button key={r} onClick={() => void declineSecond(r)}>{r}</Button>)}
            <Button variant="quiet" onClick={() => setDeclining(false)}>Cancel</Button>
          </div>
        )}
        {replyLinks}
      </div>
    );
  }

  // Earned automation (Goal 11): this notice's fixes started with no Approve, because their type is promoted.
  const autoBanner = answer.auto?.runId ? (
    <p data-testid="auto-banner" className="rounded-2xl border-2 border-go p-4">
      ⚡ <b>Started with no Approve.</b> The fix type “{typeName(answer.auto.type ?? "package")}” was promoted by <b>{answer.auto.promotedBy}</b>{answer.auto.promotedAt ? ` on ${when(answer.auto.promotedAt)}` : ""}. Same fixed command, read-back and proof. To stop this: Operations, Earned automation.
    </p>
  ) : null;

  if (step === "running") {
    const done = results.filter((r) => r.status === "fixed" || r.status === "not-fixed" || r.status === "needs-person" || r.status === "not-started").length;
    const pct = results.length ? Math.round((done / results.length) * 100) : 0;
    return (
      <div className="flex flex-col gap-5" aria-live="polite">
        <div>
          <h2 className="text-4xl font-bold leading-tight">Fixing…</h2>
          <p className="text-muted">{lab ? `Real servers: ${batchPlanText(new Set(results.map((r) => r.server)).size, batchSize)}. Each fix runs once, then the version is read back up to three times. If a fix does not complete, or a server is not healthy after it, the rest is not started.`
            : "Each server is fixed once, then checked again up to three times."}</p>
        </div>
        {autoBanner}
        <div className="h-4 overflow-hidden rounded-full border border-line bg-surface-2" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100}>
          <div className="h-full bg-go transition-[width] duration-500" style={{ width: `${pct}%` }} />
        </div>
        <ul className="flex flex-col gap-2">
          {results.map((r) => (
            <li key={`${r.server}-${r.pkg}`} className="flex items-center justify-between gap-3 rounded-2xl border border-line bg-surface px-4 py-3">
              <span className="min-w-0"><b>{r.server}</b> <span className="text-muted">{r.pkg} → {r.fixedVersion}</span></span>
              <span className="tabular whitespace-nowrap text-sm font-bold">{statusText(r)}</span>
            </li>
          ))}
        </ul>
      </div>
    );
  }

  if (step === "declined") {
    return (
      <div className="flex flex-col gap-5">
        <Card className="border-2">
          <h2 className="text-3xl font-bold">🛑 Declined. Nothing ran.</h2>
          <p className="mt-1 text-muted">Reason saved: {reason}.</p>
        </Card>
        <div className="flex flex-wrap gap-3">
          <Button onClick={onGoAudit}>See it in Audit</Button>
          <Button onClick={() => setStep("drop")}>Start again</Button>
        </div>
      </div>
    );
  }

  // The proof is the newer one after a roll-back: a change that was taken back is not counted as fixed. A copy from before a
  // completed roll-back is worked out again from its roll-backs, so the numbers and rows match the proof page (validation #75/2).
  const shown = proof ? afterRollback(proof) : null;
  const sum = summarize(shown?.results ?? results);
  // A server that was fixed but not healthy after its batch stops the run (Goal 17).
  const sickBatch = shown?.batches?.find((b) => b.sick?.length);
  const allFixed = sum.fixed === sum.total && !sickBatch;
  return (
    <div className="flex flex-col gap-5">
      <div className={cn("rounded-3xl p-6", allFixed ? "bg-ok-bg text-ok" : "bg-warn-bg text-warn")}>
        <h2 className="text-3xl font-bold">{allFixed ? "✅ Fixed and checked again" : lab ? "⚠️ Stopped. Not everything was fixed" : "⚠️ Partly fixed"}</h2>
        <p className="mt-1 text-xl">{sum.fixed} of {plural(sum.total, "server")} {sum.fixed === 1 ? "is" : "are"} on the safe version.{sickBatch ? " A server was not healthy after the fix." : ""}</p>
      </div>
      {autoBanner}
      {shown && proof && lab && <PartialState proof={shown} onRollBack={backend.rollBack ? async () => {
        await backend.rollBack!(proof);
        const next = await backend.latest?.(proof);
        if (next) setProof(next);
        onLedger();
      } : undefined} />}
      {shown?.scanner && (
        <p data-testid="second-check" className={shown.scanner.state === "agrees" ? "font-bold text-ok" : "text-muted"}>
          {shown.scanner.state === "agrees" ? "✅" : shown.scanner.state === "waiting" ? "⏳" : "🔎"} Second check: {shown.scanner.note}
        </p>
      )}
      {shown && shown.openItems.length > 0 && (
        <div className="rounded-3xl bg-warn-bg p-5 text-warn">
          <p className="font-bold">🙋 Still open</p>
          <ul className="mt-1">{shown.openItems.map((o) => <li key={o}>{o}</li>)}</ul>
        </div>
      )}
      <div className="flex flex-wrap gap-3">
        {proof && <Button variant="go" size="lg" onClick={() => onOpenProof(proof)}>Open the proof page</Button>}
        <Button size="lg" onClick={onGoAudit}>See it in Audit</Button>
        <Button variant="quiet" onClick={() => setStep("drop")}>Start again</Button>
      </div>
      {replyLinks}
    </div>
  );
}

function statusText(r: TargetResult): string {
  switch (r.status) {
    case "waiting": return "⏳ Waiting";
    case "applying": return "🩹 Fixing";
    case "checking": return r.checks ? `🔁 Check ${r.checks} of 3` : "🔁 Checking";
    case "fixed": return "✅ Fixed";
    case "not-fixed": return "⚠️ Not fixed";
    case "needs-person": return "🙋 Needs a person";
    case "not-started": return "⏸️ Not started";
    case "rolled-back": return "↩️ Rolled back";
  }
}

function GroupCard({ group, checked, open: clicked, onCheck, onWhy, two }: { group: FixGroup; checked: boolean; open: boolean; onCheck: () => void; onWhy: () => void; /** Set when a critical fix needs two approvals: whose the second one is ("a manager's"). */ two?: string }) {
  const always = useAlwaysWhy();
  const open = always || clicked;
  return (
    <div className={cn("rounded-3xl border-2 bg-surface p-5", checked ? "border-go" : "border-line")}>
      <div className="flex items-center gap-4">
        <Check checked={checked} onChange={onCheck} label={`Include ${group.pkg} ${group.fixedVersion}`} />
        <button type="button" onClick={onCheck} className="min-w-0 flex-1 text-left">
          <span className="block text-2xl font-bold">{group.pkg} → {group.fixedVersion}</span>
          <span className="block text-muted">{plural(group.servers.length, "server")}{group.restart ? ". Not ticked: the server restarts." : ""}</span>
          {group.how && <span data-testid={`how-${group.pkg}`} className="block text-sm text-muted">🔧 {group.how}</span>}
          {group.skippedAt && <span data-testid={`skipped-before-${group.pkg}`} className="block text-sm font-bold text-warn">⏭️ Skipped on purpose on {when(group.skippedAt)}. Still open.</span>}
        </button>
        {group.critical && <Pill data-testid={`critical-${group.pkg}`} className="bg-crit-bg text-crit">🚨 Critical</Pill>}
        {group.restart && <Pill className="bg-warn-bg text-warn">🔁 Needs a restart</Pill>}
        {!group.critical && <UrgencyChip urgency={group.urgency} />}
      </div>
      <div className="mt-2 pl-12">
        {group.critical && <p data-testid={`critical-why-${group.pkg}`} className="mb-1 text-sm font-bold text-crit">{group.critical}{two ? ` It needs two approvals: yours, then ${two}.` : ""}</p>}
        {!always && <Button variant="quiet" size="sm" aria-expanded={open} onClick={onWhy}>{open ? "Hide why" : "Why?"}</Button>}
        {open && (
          <div className="mt-2 rounded-2xl bg-surface-2 p-4 text-base">
            <p>💡 {group.why}</p>
            <p className="mt-2 text-sm text-muted">Servers: {group.servers.map((s) => s.name).join(", ")}</p>
            {group.packages && group.packages.length > 1 && <p className="text-sm text-muted">Packages: {group.packages.map((p) => p.name).join(", ")}</p>}
            <p className="text-sm text-muted">{group.cves.join(", ")}</p>
          </div>
        )}
      </div>
    </div>
  );
}
