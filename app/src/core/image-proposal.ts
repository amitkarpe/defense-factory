// Goal E (Issue #533, milestone 3): the RESULT of an approved fix is a proposed Dockerfile change, written as ONE text file in a DF-owned folder.
// DF never pushes it, never opens a pull request, and never writes into another project's repository: a person opens that PR.
// Pure: this module only makes the text and checks a path. The caller writes the file (the console server in Sample mode, the bridge in the lab).

import type { FixProposal } from "./image-fix.ts";

export interface ProposalFile { name: string; text: string }

/** A library name or version from a finding goes into a line a person will copy: only these characters, so a finding can never carry a command. */
const SAFE = /^[A-Za-z0-9._+:~-]{1,100}$/;
export const safeToken = (s: string): string | null => (SAFE.test(s) ? s : null);

/** The list of proposals the person saw: the approval covers exactly this list, and a changed list is refused. */
export const proposalSetText = (list: { tag: string; kind: string; candidate: string }[]): string =>
  list.map((p) => `${p.tag}|${p.kind}|${p.candidate}`).sort().join("\n");

/** One file name for one proposal: letters, digits, dot, dash and underscore only. */
export function proposalName(p: FixProposal): string {
  const stem = `${p.source.repo}__${p.source.tag}__${p.kind}`;
  // The stem is cut first, so the ".md" is never cut off (a name over 160 characters would be refused by proposalPath).
  return `${stem.replace(/[^A-Za-z0-9._-]/g, "_").replace(/^\.+/, "_").slice(0, 157)}.md`;
}

/** The path of a proposal file inside `dir`. The name has no slash, so it cannot leave the folder; anything else is refused. (No node import: the browser app uses this module too.) */
export function proposalPath(dir: string, name: string): string {
  if (!/^[A-Za-z0-9_][A-Za-z0-9._-]{0,159}\.md$/.test(name)) throw new Error("This file name is not allowed in the proposals folder.");
  return `${dir.replace(/\/+$/, "")}/${name}`;
}

/** The text of the proposed change. `mode` says where the facts came from, so a sample is never read as a real finding. */
export function proposalFile(p: FixProposal, mode: "SAMPLE" | "LAB", newestBase: string, verdict?: string): ProposalFile {
  if (p.kind === "none") throw new Error("There is no proposal to write for this image.");
  const lines = [
    `# Proposed Dockerfile change for ${p.source.repo}:${p.source.tag}`,
    "",
    `Made by Defense Factory (${mode === "SAMPLE" ? "SAMPLE data: invented, nothing real ran" : "REAL: read from the lab account"}).`,
    "Defense Factory did NOT push this, did NOT open a pull request, and did NOT change the source image or its repository. A person opens the pull request.",
    "",
    `- Source image (never changed): ${p.source.repo}:${p.source.tag}`,
    `- Candidate image (a new tag in a DF-owned repository): ${p.candidate.repo}:${p.candidate.tag}`,
    ...(verdict ? [`- Before and after: ${verdict}`] : []),
    "",
    "## What to change",
    "",
  ];
  if (p.kind === "base-bump") {
    const base = safeToken(newestBase);
    lines.push(`Change the base image (the FROM line) to the newest Amazon Linux 2023 release${base ? ` (${base})` : ""}, then rebuild the image.`, "");
  } else {
    const upgrades = p.packages.flatMap((k) => { const n = safeToken(k.name), v = safeToken(k.to); return n && v ? [`${n}-${v}`] : []; });
    if (!upgrades.length) lines.push("No library name or version in the finding was safe to copy into a command, so no line is proposed. Read the finding.", "");
    else lines.push("Add this line to the Dockerfile, after the packages are installed, then rebuild the image:", "", "```", `RUN dnf upgrade -y ${upgrades.join(" ")}`, "```", "");
  }
  lines.push("Then scan the new image again. It is better only when it has fewer critical and high findings and no new finding.", "");
  return { name: proposalName(p), text: lines.join("\n") };
}
