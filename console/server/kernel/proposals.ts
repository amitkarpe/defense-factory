// Goal E (#533): the one place a MOCK proposal (a proposed Dockerfile change) is written as a file. A module writes no file (contract/rules.test.ts),
// so the module's command calls this. A private `proposals` folder inside the console's own data folder (DF_CONSOLE_DIR). Nowhere else.
import { mkdirSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { proposalPath, type ProposalFile } from '../../../app/src/core/image-proposal.ts';

export const proposalsDir = (): string =>
  join(process.env.DF_CONSOLE_DIR || join(homedir(), '.cache', 'defense-factory', 'console'), 'proposals');

export const writeProposal = (f: ProposalFile): string => {
  const dir = proposalsDir();
  const path = proposalPath(dir, f.name);
  mkdirSync(dir, { recursive: true, mode: 0o700 });
  writeFileSync(path, f.text, { mode: 0o600 });
  return path;
};
