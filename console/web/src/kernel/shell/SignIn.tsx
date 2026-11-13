// LIVE: the sign-in drawer. E-mail and password first (Cognito checks them in the bridge), a passkey second.
// After a sign-in the page loads again, so nothing of the reader before lives on under the new person.
import { useState, type FormEvent } from 'react';
import { useSession } from '../data/session.tsx';
import { passkeyHere, PASSKEY_HOST, signInPasskey, signInPassword } from '../data/signin.ts';
import { Button, Drawer, Form, PasskeyIcon, SignInIcon, TextField } from '../ui/index.ts';

export function SignIn(props: { open: boolean; onClose(): void }) {
  const { door } = useSession();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const run = (step: () => Promise<unknown>) => async (event: FormEvent) => {
    event.preventDefault();
    setBusy(true);
    setError('');
    try {
      await step();
      location.reload();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'The sign-in did not work.');
      setBusy(false);
    }
  };
  return (
    <Drawer
      open={props.open}
      onClose={props.onClose}
      title="Sign in"
      about="The lab's people list says what you may do."
    >
      <div className="flex flex-col gap-6" data-part="signin">
        <Form onSubmit={run(() => signInPassword(door, email, password))}>
          <TextField
            label="E-mail"
            type="email"
            autoComplete="username"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
          />
          <TextField
            label="Password"
            type="password"
            autoComplete="current-password"
            required
            value={password}
            onChange={(e) => setPassword(e.target.value)}
          />
          <Button look="primary" icon={SignInIcon} type="submit" disabled={busy}>
            Sign in
          </Button>
        </Form>
        <Form onSubmit={run(() => signInPasskey(door, name))}>
          <p className="text-sm font-semibold">Or use a passkey</p>
          <TextField
            label="Your name, as on the people list"
            autoComplete="name"
            required
            value={name}
            onChange={(e) => setName(e.target.value)}
          />
          <Button icon={PasskeyIcon} type="submit" disabled={busy || !passkeyHere()}>
            Use my passkey
          </Button>
          {!passkeyHere() && <p className="text-xs text-muted-foreground">{PASSKEY_HOST}</p>}
        </Form>
        {error && (
          <p role="alert" className="text-sm text-danger">
            {error}
          </p>
        )}
      </div>
    </Drawer>
  );
}
