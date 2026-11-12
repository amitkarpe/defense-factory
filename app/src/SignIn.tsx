// The sign-in at the top of the lab page (Goal 27, Issue #151). Shown when a passkey is registered on this Mac.
// Sign in with a passkey, or register one with the one-time code from `node bridge/enrol.ts "Name"`.
import { useState } from "react";
import { ROLE_LABEL, showPerson } from "./core/people.ts";
import type { PeopleList } from "./backend.ts";
import { passkeyHost, register, signIn, signInPassword, signOut, wrongHostNote, type Me } from "./signin.ts";
import type { LedgerEntry } from "./core/ledger.ts";
import { Button, Pill } from "./ui.tsx";

/** `on`: a passkey is registered, so a person must sign in. Off, only "Register a passkey" shows: the first one turns sign-in on. */
export function SignIn({ people, me, on, onMe, onRegistered, entries }: { people: PeopleList; me: Me | null; on: boolean; onMe: (me: Me | null) => void; onRegistered: () => void; entries: LedgerEntry[] }) {
  const [name, setName] = useState(people.people.find((p) => people.registered?.includes(p.name))?.name ?? people.people[0]?.name ?? "");
  const [reg, setReg] = useState(false);
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [profile, setProfile] = useState(false);
  const host = passkeyHost();
  const run = async (job: () => Promise<void>) => {
    setBusy(true); setNote("");
    try { await job(); } catch (e) { setNote(e instanceof DOMException ? "The passkey was not used. Try again." : (e as Error).message); }
    finally { setBusy(false); }
  };

  if (me) {
    const person = people.people.find((p) => p.name === me.name) ?? { name: me.name, role: me.role };
    return (
      <span className="flex flex-wrap items-center gap-2" data-testid="signed-in">
        <Pill className="bg-brand-soft font-bold" data-testid="signed-in-as">👤 {showPerson(person)} ✓ signed in</Pill>
        <Button size="sm" variant="quiet" data-testid="profile-open" aria-expanded={profile} onClick={() => setProfile(!profile)}>Profile</Button>
        <Button size="sm" variant="quiet" data-testid="sign-out" onClick={() => void signOut().then(() => { setProfile(false); onMe(null); })}>Sign out</Button>
        {profile && <Profile me={me} person={person} entries={entries} />}
      </span>
    );
  }
  const keys = (people.registered?.length ?? 0) > 0;
  const names = (
    <label className="flex items-center gap-1 text-sm font-bold"><span aria-hidden="true">👤</span><span className="sr-only">Your name</span>
      <select data-testid="signin-name" value={name} onChange={(e) => setName(e.target.value)} className="rounded-full border-2 border-line bg-surface px-3 py-1.5">
        {people.people.map((p) => <option key={p.name} value={p.name}>{showPerson(p)}</option>)}
      </select>
    </label>
  );
  return (
    <span className="flex flex-wrap items-center gap-2" data-testid="sign-in">
      {on && <Pill className="bg-warn-bg font-bold text-warn">🔒 Sign in to approve</Pill>}
      {((on && keys) || reg) && names}
      {on && keys && <Button size="sm" data-testid="signin-go" disabled={busy || !host || !name} onClick={() => void run(async () => onMe(await signIn(name)))}>🔑 Sign in with a passkey</Button>}
      {people.password && (
        <form data-testid="password-form" className="flex w-full flex-wrap items-center gap-2"
          onSubmit={(e) => { e.preventDefault(); void run(async () => { onMe(await signInPassword(email, password)); setPassword(""); }); }}>
          <input data-testid="password-email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="E-mail" autoComplete="username" aria-label="E-mail"
            className="w-52 rounded-full border-2 border-line bg-surface px-3 py-1.5" />
          <input data-testid="password-secret" type="password" value={password} onChange={(e) => setPassword(e.target.value)} placeholder="Password" autoComplete="current-password" aria-label="Password"
            className="w-40 rounded-full border-2 border-line bg-surface px-3 py-1.5" />
          <Button size="sm" type="submit" data-testid="password-go" disabled={busy || !email.trim() || !password}>🔐 Sign in</Button>
        </form>
      )}
      {(keys || !people.password) && <Button size="sm" variant="quiet" data-testid="register-open" aria-expanded={reg} onClick={() => setReg(!reg)}>Register a passkey</Button>}
      {reg && (
        <span className="flex flex-wrap items-center gap-2">
          <input data-testid="register-code" value={code} onChange={(e) => setCode(e.target.value)} placeholder="One-time code" autoComplete="off" aria-label="One-time code"
            className="w-40 rounded-full border-2 border-line bg-surface px-3 py-1.5 font-mono" />
          <Button size="sm" data-testid="register-go" disabled={busy || !host || !name || !code.trim()}
            onClick={() => void run(async () => { await register(name, code); setCode(""); setReg(false); setNote(`Passkey registered for ${name}. Now sign in.`); onRegistered(); })}>Register</Button>
        </span>
      )}
      {!host && <Pill data-testid="signin-host" className="bg-warn-bg text-warn">⚠️ {wrongHostNote}</Pill>}
      {note && <span role="status" data-testid="signin-note" className="w-full text-sm font-bold">{note}</span>}
    </span>
  );
}

const METHOD: Record<string, string> = { passkey: "a passkey", password: "an e-mail and a password" };

/** The profile of the person who is signed in (Goal 28): who they are, how they signed in, and their own actions from the log. Nothing here can be edited. */
function Profile({ me, person, entries }: { me: Me; person: { name: string; role: "ops" | "manager" }; entries: LedgerEntry[] }) {
  // The log writes "Asha Rao (Ops engineer), signed in": a line is this person's when it starts with their name as shown.
  const own = entries.filter((e) => e.who.startsWith(showPerson(person)) || e.who.includes(`, ${showPerson(person)}`)).slice(0, 5);
  return (
    <div data-testid="profile" className="w-full rounded-2xl border-2 border-line bg-surface p-3 text-sm">
      <p className="font-bold" data-testid="profile-name">👤 {person.name}</p>
      <dl className="mt-1 grid grid-cols-[auto_1fr] gap-x-3 gap-y-0.5">
        <dt className="text-muted">Role</dt><dd data-testid="profile-role">{ROLE_LABEL[person.role]}</dd>
        {me.email && <><dt className="text-muted">E-mail</dt><dd data-testid="profile-email">{me.email}</dd></>}
        {me.method && <><dt className="text-muted">Signed in with</dt><dd data-testid="profile-method">{METHOD[me.method] ?? me.method}</dd></>}
        {me.since && <><dt className="text-muted">Since</dt><dd>{new Date(me.since).toLocaleString()}</dd></>}
      </dl>
      <p className="mt-2 font-bold">Your actions</p>
      {own.length === 0
        ? <p data-testid="profile-none" className="text-muted">Nothing yet.</p>
        : <ul data-testid="profile-actions" className="list-disc pl-5">{own.map((e) => <li key={e.id}>{new Date(e.at).toLocaleString()}: {e.what}</li>)}</ul>}
    </div>
  );
}
