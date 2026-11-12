// The sign-in at the top of the lab page (Goal 27, Issue #151). Shown when a passkey is registered on this Mac.
// Sign in with a passkey, or register one with the one-time code from `node bridge/enrol.ts "Name"`.
import { useState } from "react";
import { showPerson } from "./core/people.ts";
import type { PeopleList } from "./backend.ts";
import { passkeyHost, register, signIn, signOut, wrongHostNote, type Me } from "./signin.ts";
import { Button, Pill } from "./ui.tsx";

/** `on`: a passkey is registered, so a person must sign in. Off, only "Register a passkey" shows: the first one turns sign-in on. */
export function SignIn({ people, me, on, onMe, onRegistered }: { people: PeopleList; me: Me | null; on: boolean; onMe: (me: Me | null) => void; onRegistered: () => void }) {
  const [name, setName] = useState(people.people.find((p) => people.registered?.includes(p.name))?.name ?? people.people[0]?.name ?? "");
  const [reg, setReg] = useState(false);
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState("");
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
        <Button size="sm" variant="quiet" data-testid="sign-out" onClick={() => void signOut().then(() => onMe(null))}>Sign out</Button>
      </span>
    );
  }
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
      {(on || reg) && names}
      {on && <Button size="sm" data-testid="signin-go" disabled={busy || !host || !name} onClick={() => void run(async () => onMe(await signIn(name)))}>🔑 Sign in</Button>}
      <Button size="sm" variant="quiet" data-testid="register-open" aria-expanded={reg} onClick={() => setReg(!reg)}>Register a passkey</Button>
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
