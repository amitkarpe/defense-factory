// The Audit page: the lines of the log, newest first. The same lines, order, filters and search as the Audit
// tab of the old page (docs/foundation/M1.md, section 5.1); the server does all of it. M5 slice 6: AWS's record of a
// line, and a memory import that a manager approves.
import {
  NO_APPROVAL,
  whoShown,
  type EntryKind,
  type LedgerEntry,
} from '../../../../../app/src/core/ledger.ts';
import type { ListPage, PageModule } from '../../kernel/module.ts';
import { DownloadIcon, LogIcon, RefreshIcon, SourcesIcon, time, type Tone } from '../../kernel/ui/index.ts';
import type { Trail } from '../../../../../app/src/core/trail.ts';
import { asked, confirmed, type Answered } from '../operations/api.ts';
import { ImportTool } from './ImportTool.tsx';
import { approvalWords, proofFields } from './proof.ts';
import { imageFields, madeFields } from './proof-image.ts';
import { patchFields } from './proof-patch.ts';
import { rulesFields } from './proof-rules.ts';
import { tidyFields } from './proof-tidy.ts';
import { shieldFields, shieldUndoOffered } from './proof-shield.ts';
import { containersFields } from './proof-containers.ts';
import { functionsFields } from './proof-functions.ts';
import { rollbackOffered, stillOffered } from './rollback-offer.ts';
import { trailWords } from './trail.ts';
import { noteFields } from './note.ts';

/** A change that was done is green. A change that was refused or taken back is amber. A read is plain. */
const TONES: Partial<Record<EntryKind, Tone>> = {
  approved: 'ok',
  patched: 'ok',
  'image-replace': 'ok',
  'rule-fix': 'ok',
  'container-fix': 'ok',
  'container-proposal': 'ok',
  'function-fix': 'ok',
  tidied: 'ok',
  // A shield is not a fix: it is never green. Amber, like a roll-back.
  shielded: 'warn',
  unshielded: 'warn',
  declined: 'warn',
  rollback: 'warn',
  'image-rollback': 'warn',
  demoted: 'warn',
};

interface ExportFile {
  format: string;
  exportedAt: string;
  entries: unknown[];
}

const audit: ListPage<LedgerEntry> = {
  kind: 'list',
  group: 'main',
  path: '/audit',
  Tools: ImportTool,
  title: 'Audit',
  icon: LogIcon,
  source: '/v1/audit/entries',
  noun: ['line', 'lines'],
  id: (e) => e.id,
  columns: [
    { id: 'at', title: 'Time', width: 'medium', value: (e) => e.at, kind: 'time', sort: 'at', first: 'desc' },
    {
      id: 'kind',
      title: 'Kind',
      width: 'medium',
      value: (e) => e.kind,
      kind: 'badge',
      tone: (e) => TONES[e.kind] ?? 'plain',
      sort: 'kind',
    },
    { id: 'what', title: 'What', width: 'fill', value: (e) => e.what, opens: true },
    { id: 'outcome', title: 'Outcome', width: 'wide', value: (e) => e.outcome },
    { id: 'who', title: 'Who', width: 'medium', value: whoShown, sort: 'who' },
  ],
  defaultSort: { sort: 'at', order: 'desc' },
  filters: [
    { id: 'kind', title: 'Kind' },
    { id: 'who', title: 'Who' },
  ],
  search: 'Search the log',
  detail: (e) => ({
    title: e.what,
    about: e.outcome,
    // A fix's proof prints, as the old proof page did (Goal 42, M2 slice 2.3: FUTURE row 51).
    print: !!e.proof,
    fields: [
      { label: 'Time', value: time(e.at) },
      { label: 'Kind', value: e.kind },
      { label: 'Who', value: whoShown(e) },
      { label: 'Mode', value: e.mode },
      // A dropped file or a check carries no approval, so the page does not name one.
      ...(NO_APPROVAL.has(e.kind) || !e.approval
        ? []
        : [{ label: 'Approval', value: approvalWords(e.approval) }]),
      ...(e.agent ? [{ label: 'AI agent', value: e.agent }] : []),
      ...(e.ended ? [{ label: 'Work ended', value: time(e.ended) }] : []),
      ...(e.imported ? [{ label: 'Imported', value: time(e.imported) }] : []),
      // A fix's proof, as the old page's proof page said it (G41 M2).
      ...(e.proof ? proofFields(e.proof) : []),
      // A saved Explain answer (Goal Q, #594): each line with its source, under its label.
      ...(e.note ? noteFields(e.note) : []),
      // A patch install's proof: before and after per server (Goal 42, M3 slice 3.1: FUTURE row 56).
      ...(e.patch ? patchFields(e.patch) : []),
      // A rule fix's proof: one row per finding, before and after (Goal 42, M3 slice 3.2: FUTURE row 57).
      ...(e.rules ? rulesFields(e.rules, e.outcome) : []),
      // An image replace or roll-back, and a made image (Goal 42, M3 slice 3.3: FUTURE row 58).
      ...(e.image ? imageFields(e.image) : []),
      ...(e.made ? madeFields(e.made, time) : []),
      // A tidy-up's proof: one row per leftover, the read-back and the saved money (Goal 42, M3 slice 3.4: FUTURE row
      // 59).
      ...(e.tidy ? tidyFields(e.tidy) : []),
      // A shield's proof (Goal Y, #619): what was stopped or removed, the read-back, the undo. Never called a fix.
      ...(e.shield ? shieldFields(e.shield) : []),
      // A container rebuild's proof: one row per image, then one per library, before and after in both sources (Goal 42,
      // M3 slice 3.5: FUTURE row 61).
      ...(e.containers ? containersFields(e.containers) : []),
      // A function fix's proof: one row per function, then one per library, with the function's own version (Goal 42,
      // M3 slice 3.6: FUTURE row 61).
      ...(e.functions ? functionsFields(e.functions) : []),
      { label: 'Line', value: e.id, code: true },
    ],
  }),
  actions: [
    {
      id: 'export',
      title: 'Export',
      icon: DownloadIcon,
      action: 'audit.export',
      run: async (selection, kit) => {
        const file = await kit.post<ExportFile>('/v1/audit/entries/export', { selection });
        // The server names the format: a mock file says "mock" in its name too.
        kit.save(`${file.format}-${file.exportedAt.slice(0, 10)}.json`, file);
        return `Exported ${file.entries.length.toLocaleString('en-SG')} lines.`;
      },
    },
    {
      // AWS's own record of what this line did (CloudTrail, read by the bridge). It reads only.
      id: 'trail',
      title: 'AWS’s record',
      icon: SourcesIcon,
      action: 'audit.trail',
      one: true,
      run: async (selection, kit) => {
        if (!('ids' in selection)) throw new Error('Pick one line.');
        const t = await kit.get<Trail>(`/v1/audit/entries/${encodeURIComponent(selection.ids[0])}/trail`);
        return trailWords(t);
      },
    },
    {
      // Goal W (#612): read the servers of a proven fix again. It reads only; the answer is kept on the proof.
      id: 'still-check',
      title: 'Check again',
      icon: RefreshIcon,
      action: 'operations.still-check',
      one: true,
      shown: stillOffered,
      run: async (selection, kit) => {
        if (!('ids' in selection)) throw new Error('Pick one line.');
        const answer = await kit.post<Answered>('/v1/operations/commands/still-check', {
          input: { entryId: selection.ids[0] },
        });
        return confirmed(
          answer,
          'Checked. The proof says what the servers have now. Nothing was changed.',
          'done',
        );
      },
    },
    {
      // A roll-back of a fix that stopped (Goal 42, slice 2.2: FUTURE rows 49 and 64). The line offers it, a person
      // asks, and a manager who did not ask decides it in Approvals. The console never rolls a fix back by itself.
      id: 'rollback',
      title: 'Roll back',
      icon: RefreshIcon,
      action: 'operations.fix-rollback',
      one: true,
      // Only a fix made on this Mac whose proof still offers a roll-back. An imported line is evidence.
      shown: rollbackOffered,
      run: async (selection, kit) => {
        if (!('ids' in selection)) throw new Error('Pick one line.');
        const ask = asked('fix-rollback', 'Roll back', { entryId: selection.ids[0] });
        const answer = await kit.post<Answered>('/v1/operations/commands/fix-rollback', {
          input: ask.input,
        });
        return confirmed(answer, ask.said, ask.ends);
      },
    },
    {
      // The undo of a shield (Goal Y, #619). The line offers it, a person asks, and a manager who did not ask decides in Approvals.
      id: 'shield-undo',
      title: 'Undo the shield',
      icon: RefreshIcon,
      action: 'operations.shield-undo',
      one: true,
      shown: shieldUndoOffered,
      run: async (selection, kit) => {
        if (!('ids' in selection)) throw new Error('Pick one line.');
        const ask = asked('shield-undo', 'Undo the shield', { entryId: selection.ids[0] });
        const answer = await kit.post<Answered>('/v1/operations/commands/shield-undo', { input: ask.input });
        return confirmed(answer, ask.said, ask.ends);
      },
    },
  ],
  empty: { title: 'No line yet', text: 'A line shows here when the first one is written to the log.' },
};

export const auditPages: PageModule = { id: 'audit', pages: [audit] };
