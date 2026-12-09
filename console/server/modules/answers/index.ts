// A person's answers to "Needs review" lines (Goal S, #606): a reason from a short list, one sentence and an end date.
// It runs nothing on any server and approves nothing. In LIVE the bridge writes one line of its log (kind
// "review-answer") and answers with the fact; this console keeps that fact, and reads the log too, so a new database
// shows the earlier answers. MOCK does the same here.
import {
  answersIn,
  confirmProblem,
  noteOfAnswer,
  parseAnswer,
  type AnswerFact,
  type AnswerRecord,
} from '../../../../app/src/core/personAnswer.ts';
import { namedActions, READER, Refusal } from '../../kernel/auth.ts';
import type { Reader } from '../../kernel/db.ts';
import type { OperationCommand, Provider, ServerModule } from '../../kernel/module.ts';
import { logSource } from '../audit/api.ts';
import type { Source } from '../audit/api.ts';

const SQL = `CREATE TABLE answers_items (id TEXT PRIMARY KEY, fact TEXT NOT NULL) STRICT;`;
const DECIDE = 'answers.decide';

/** `source`: the log to read. Without it, the same source as the Audit module. */
export function answersModuleOf(source?: Source): ServerModule {
  let log = source;
  let mode: 'LAB' | 'MOCK' = 'MOCK';
  /** The answers of the log and of this database, each once, newest first. */
  const all = (read: Reader): AnswerFact[] => {
    const byId = new Map(
      read
        .all<{ fact: string }>('SELECT fact FROM answers_items')
        .map((r) => JSON.parse(r.fact) as AnswerFact)
        .map((a) => [a.id, a]),
    );
    for (const a of answersIn(log?.entries(read) ?? [], mode)) byId.set(a.id, a);
    return [...byId.values()].sort((a, b) => (Date.parse(b.at) || 0) - (Date.parse(a.at) || 0));
  };
  const record: OperationCommand<AnswerRecord> = {
    kind: 'operation',
    action: 'answers.record',
    approve: DECIDE,
    modes: ['MOCK', 'LIVE'],
    operation: 'answer-record',
    readOnly: true,
    input(raw) {
      const parsed = parseAnswer(raw);
      if (!parsed.ok) throw new Refusal(400, parsed.message);
      return parsed.value;
    },
    target: (input) => `answer:${input.product.toLowerCase()}`,
    mayDecide(tx, input) {
      // Whether a test answer may be confirmed depends on the session: the bridge knows it and checks it.
      const problem = confirmProblem(input, all(tx), new Date(), true);
      if (problem) throw new Refusal(409, problem);
    },
    // The provider (the bridge, or the sample) made the fact: its id, its days and its person. This is its read copy.
    applied(tx, _input, result) {
      const a = (result as { answer?: AnswerFact } | null)?.answer;
      if (!a?.id) throw new Error('The answer has no fact.');
      tx.run('INSERT OR IGNORE INTO answers_items (id, fact) VALUES (?, ?)', a.id, JSON.stringify(a));
    },
  };
  return {
    id: 'answers',
    migrations: [SQL],
    actions: namedActions({ read: ['answers.read'], write: ['answers.record', DECIDE] }),
    commands: [record],
    routes(kit) {
      log = source ?? logSource(kit.mode);
      mode = kit.mode === 'LIVE' ? 'LAB' : 'MOCK';
      // Reading changes nothing. A signed-out reader gets what each answer is about, never its sentence.
      kit.get('/v1/answers/items', 'answers.read', (c) => {
        const reader = c.var.actor.role === READER.role;
        const data = all(c.var.read).map((a) => (reader ? { ...a, sentence: '' } : a));
        return c.json({ data, total: data.length });
      });
    },
  };
}
export const answersModule: ServerModule = answersModuleOf();

/** MOCK: the sample bridge. It makes the same fact the bridge makes. Nothing leaves this process. */
export const MOCK_PROVIDER: Provider = {
  'answer-record': {
    apply(input, run) {
      const now = new Date();
      const note = noteOfAnswer(input as AnswerRecord, crypto.randomUUID().replaceAll('-', ''), now);
      return Promise.resolve({
        ok: true,
        answer: { ...note, who: run.who ?? 'Someone', at: now.toISOString() },
      });
    },
  },
};
