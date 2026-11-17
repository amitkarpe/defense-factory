// The Profile module (Goal 42, M5 slice 5.1; FUTURE row 65): a person's own e-mail, how they signed in, and the
// Audit lines of their own actions. It only reads. The bridge's own /api/signin/me gives the e-mail and the method
// (the console's route does not ask a new question of it); the lines come from the same source the Audit page reads.
import { ROLE_LABEL } from '../../../../app/src/core/people.ts';
import { namesOn } from '../../../../app/src/core/transfer.ts';
import type { LedgerEntry } from '../../../../app/src/core/ledger.ts';
import type { Profile, ProfileAction } from '../../../contract/profile.ts';
import { namedActions, READER, Refusal, type Actor } from '../../kernel/auth.ts';
import type { Handler, ServerModule } from '../../kernel/module.ts';
import { logSource } from '../audit/api.ts';

export const PROFILE_ACTIONS = namedActions({ read: ['profile.read'], write: [] });

/** MOCK: the sample people's e-mail, as a people file has it. One has none, as a row of the file may. */
const SAMPLE_EMAIL: Record<string, string | null> = {
  'Ben Tan': 'ben.tan@example.test',
  'Asha Rao': 'asha.rao@example.test',
  'Mei Lin': null,
  'Dev Kumar': 'dev.kumar@example.test',
};
/** MOCK: how a sample person signed in. There is no sign-in here, so this is sample data like the rest. */
const SAMPLE_METHOD = 'password';
/** How many of the person's newest actions the profile shows (the old page showed five). */
const SHOWN = 5;

/** The words of a role, as the People list writes them. A reader has no row there; the route refuses it first. */
const roleWords = (role: Actor['role']): string => ROLE_LABEL[role as keyof typeof ROLE_LABEL] ?? 'Reader';

/** A name as the log writes a person: "Ben Tan", "Ben Tan (Ops engineer), signed in". */
const shown = (actor: Actor): string => `${actor.name} (${roleWords(actor.role)})`;

/** True when a name on a line is this person's: the bare name, the log's form, or a test approval's "as" form. */
function isOwn(name: string, actor: Actor): boolean {
  const mine = shown(actor);
  return name === actor.name || name.startsWith(mine) || name.includes(`, as ${mine}`);
}

/** The person's own lines, newest first, as the Audit filter finds them (`namesOn`, #385). */
export function ownActions(entries: LedgerEntry[], actor: Actor, limit = SHOWN): ProfileAction[] {
  return entries
    .filter((entry) => namesOn(entry).some((name) => isOwn(name, actor)))
    .slice(0, limit)
    .map((entry) => ({ id: entry.id, at: entry.at, what: entry.what }));
}

/** The bridge's answer, kept to the shapes this page may show. */
function facts(answer: unknown): Pick<Profile, 'email' | 'method' | 'since'> {
  const said = (answer ?? {}) as Record<string, unknown>;
  const email =
    said.email === null
      ? null
      : typeof said.email === 'string' && said.email.length <= 254
        ? said.email
        : null;
  const method = said.method === 'password' || said.method === 'passkey' ? (said.method as string) : '';
  const since = typeof said.since === 'string' && !Number.isNaN(Date.parse(said.since)) ? said.since : '';
  return { email, method, since };
}

export function profileModule(): ServerModule {
  return {
    id: 'profile',
    actions: PROFILE_ACTIONS,
    routes: (kit) => {
      const live = kit.mode === 'LIVE';
      const source = logSource(kit.mode);
      const me: Handler = async (c) => {
        const actor = c.var.actor;
        // A signed-out reader has no profile: the frame shows no link, and the route says why.
        if (actor.role === READER.role) throw new Refusal(401, 'Sign in to see your profile.');
        const told = live
          ? facts(await c.var.bridge?.me())
          : { email: SAMPLE_EMAIL[actor.name] ?? null, method: SAMPLE_METHOD, since: '' };
        return c.json({
          name: actor.name,
          role: roleWords(actor.role),
          ...told,
          actions: ownActions(source.entries(c.var.read), actor),
        } satisfies Profile);
      };
      kit.get('/v1/profile/me', 'profile.read', me);
    },
  };
}
