// MOCK or LIVE, decided once when the server starts (docs/foundation/M1.md, section 3.1).
// A request can never change the mode: it can only be refused for asking for another one.

export const MODES = ['MOCK', 'LIVE'] as const;
export type Mode = (typeof MODES)[number];

/** The mode of this server. Unset means MOCK. Only the exact words MOCK and LIVE are accepted. */
export function readMode(env: Record<string, string | undefined> = process.env): Mode {
  const raw = env.DF_CONSOLE_MODE;
  if (raw === undefined) return 'MOCK';
  if (raw === 'MOCK' || raw === 'LIVE') return raw;
  throw new Error(`DF_CONSOLE_MODE must be MOCK or LIVE, exactly. It is "${raw}".`);
}

/** The words for a request that names another mode, or a mode that does not exist. */
export const wrongMode = (mode: Mode): string =>
  `This server runs in ${mode} mode. It does not answer for another mode.`;
