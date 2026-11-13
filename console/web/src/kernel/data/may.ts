// The permission question. A part or a module asks "may this person do audit.export?" and gets yes or no.
// It names an action, never a role. The server decides again for every request.
import { useCan } from '@refinedev/core';
import { useSession } from './session.tsx';

export function useMay(action: string): boolean {
  const { actor } = useSession().meta;
  // The person is part of the question, so another person never gets the last person's answer.
  const answer = useCan({
    resource: action.split('.')[0],
    action,
    params: { name: actor.name, as: actor.role },
  });
  return answer.data?.can === true;
}
