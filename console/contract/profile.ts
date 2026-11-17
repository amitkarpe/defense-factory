// The Profile module's answer (Goal 42, M5 slice 5.1; FUTURE row 65). Shared by the server and the page.
// A person sees their own e-mail, how they signed in and their own actions, and nothing of another person.

/** One line of the person's own actions, as the Audit list writes it. */
export interface ProfileAction {
  id: string;
  at: string;
  what: string;
}

export interface Profile {
  name: string;
  /** The words of the role: "Ops engineer" or "Manager", as the People list writes them. */
  role: string;
  /** The address the person signs in with; null when the people list has none. */
  email: string | null;
  /** "password" or "passkey"; empty when the bridge did not say. */
  method: string;
  /** When the session began; empty when it is not known. */
  since: string;
  actions: readonly ProfileAction[];
}

/** What the page says when the people list has no e-mail for the person. */
export const NO_EMAIL = 'No e-mail on file';

const METHOD: Record<string, string> = {
  password: 'an e-mail and a password',
  passkey: 'a passkey',
};
/** How the person signed in, in the old page's words. */
export const methodWords = (method: string): string => METHOD[method] ?? '';
