// The Profile page (Goal 42, M5 slice 5.1; FUTURE row 65): who the person is, how they signed in, and the Audit
// lines of their own actions. It only reads, and nothing here can be edited. The frame opens it from the person's
// name in the header; a signed-out reader has no link and the server refuses it.
import { useEffect, useState } from 'react';
import { methodWords, NO_EMAIL, type Profile } from '../../../../contract/profile.ts';
import type { PageModule, ViewKit } from '../../kernel/module.ts';
import { roleWords } from '../../../../contract/people.ts';
import {
  ErrorState,
  Fields,
  Lead,
  Lines,
  Panel,
  Panels,
  PersonIcon,
  Skeleton,
  time,
} from '../../kernel/ui/index.ts';

function ProfileView({ kit }: { kit: ViewKit }) {
  const [profile, setProfile] = useState<Profile | null>(null);
  const [error, setError] = useState('');
  useEffect(() => {
    let current = true;
    kit.get<Profile>('/v1/profile/me').then(
      (answer) => {
        if (!current) return;
        setProfile(answer);
        setError('');
      },
      (e: Error) => current && setError(e.message),
    );
    return () => {
      current = false;
    };
  }, [kit]);
  if (error) return <ErrorState title="Your profile cannot be shown" text={error} />;
  if (!profile) return <Skeleton />;
  const fields = [
    { label: 'Name', value: profile.name },
    { label: 'Role', value: roleWords(profile.role) },
    { label: 'E-mail', value: profile.email ?? NO_EMAIL },
    { label: 'Signed in with', value: methodWords(profile.method) || 'Not known' },
    ...(profile.since ? [{ label: 'Since', value: time(profile.since) }] : []),
  ];
  return (
    <>
      <Lead>What this console knows about you. Nothing here can be edited.</Lead>
      <Panels>
        <Panel title="You">
          <div data-part="profile-who">
            <Fields fields={fields} />
          </div>
        </Panel>
        <Panel title="Your actions" hint="The newest five lines that are yours">
          {profile.actions.length === 0 ? (
            <p data-part="profile-none">Nothing yet.</p>
          ) : (
            <div data-part="profile-actions">
              <Lines
                label="Your actions"
                lines={profile.actions.map((action) => ({
                  id: action.id,
                  text: `${time(action.at)}: ${action.what}`,
                }))}
              />
            </div>
          )}
        </Panel>
      </Panels>
    </>
  );
}

export const profilePages: PageModule = {
  id: 'profile',
  pages: [
    {
      kind: 'view',
      path: '/profile',
      title: 'Profile',
      icon: PersonIcon,
      hidden: true,
      View: ProfileView,
    },
  ],
};
