// Goal L (#569), milestone 2: the words of the receipt reader on the Audit page. Pure: it reads the text of one PF proof receipt
// and the asset a person names, and says what the receipt says and whether it is about that asset. Nothing is stored or sent.
// A receipt is context, never a call: nothing here returns a call, a recommendation, a clock or an Approve.
import {
  bindReceipt,
  parseReceiptText,
  receiptLine,
  RECEIPT_MAX_CHARS,
  RECEIPT_NOTE,
  type Asset,
  type Receipt,
} from '../../../../../app/src/core/proofreceipt.ts';

export { RECEIPT_MAX_CHARS };

/** What the person types about the asset in front of them. Empty means "not given". */
export interface AssetFields {
  account: string;
  region: string;
  name: string;
  pkg: string;
  version: string;
  repository: string;
  digest: string;
}
export const NO_ASSET: AssetFields = {
  account: '',
  region: '',
  name: '',
  pkg: '',
  version: '',
  repository: '',
  digest: '',
};

export interface Fact {
  label: string;
  value: string;
  code?: boolean;
}
export type Reading =
  { ok: false; message: string } | { ok: true; facts: Fact[]; verdict: { text: string; quiet?: boolean }[] };

const clean = (s: string) => s.trim();
const given = (f: AssetFields) => Object.values(f).some((v) => clean(v) !== '');

/** The asset the fields name: a server (account, region, name) or an image (repository, digest). Else null, with the reason. */
export function assetOf(f: AssetFields): { asset: Asset } | { reason: string } | null {
  if (!given(f)) return null;
  const server = [f.account, f.region, f.name, f.pkg, f.version].some((v) => clean(v) !== '');
  const image = clean(f.repository) !== '' || clean(f.digest) !== '';
  if (server && image) return { reason: 'Name a server or an image, not both.' };
  if (server) {
    if (!clean(f.account) || !clean(f.region) || !clean(f.name))
      return {
        reason: 'A server needs its account, region and name: the same name can exist in two accounts.',
      };
    return {
      asset: {
        kind: 'server',
        account: clean(f.account),
        region: clean(f.region),
        name: clean(f.name),
        ...(clean(f.pkg) ? { package: clean(f.pkg) } : {}),
        ...(clean(f.version) ? { version: clean(f.version) } : {}),
      },
    };
  }
  if (!clean(f.repository) || !clean(f.digest))
    return { reason: 'An image needs its repository and its digest: a tag is not an identity.' };
  return { asset: { kind: 'image', repository: clean(f.repository), digest: clean(f.digest) } };
}

function facts(r: Receipt): Fact[] {
  const t = r.target;
  const out: Fact[] = [
    { label: 'Made by', value: `${r.source.product} (${r.source.repository} at ${r.source.commit})` },
    { label: 'Flaws', value: r.cves.join(', ') },
    t.kind === 'server'
      ? {
          label: 'About',
          value: `Server ${t.name}, account ${t.account}, region ${t.region}${t.package ? `, package ${t.package}` : ''}${t.version ? `, version ${t.version}` : ''}`,
        }
      : { label: 'About', value: `Image ${t.repository}, digest ${t.digest}` },
    { label: 'Observed', value: r.observedAt },
    {
      label: 'Proof',
      value: {
        positive: 'The flaw was shown to work.',
        negative: 'The flaw was not shown to work.',
        inconclusive: 'The probe did not settle it.',
      }[r.proof],
    },
    {
      label: 'Fix',
      value: `${{ fixed: 'Fixed since', 'not-fixed': 'Not fixed', unknown: 'Not known' }[r.remediation.state]}${r.remediation.at ? ` (${r.remediation.at})` : ''}`,
    },
    { label: 'Evidence kept at', value: r.evidenceRef, code: true },
    // Unknown stays unknown: a receipt that does not say is never read as "not listed" or "zero".
    {
      label: 'Known exploited (KEV)',
      value:
        r.kev === undefined || r.kev === 'unknown'
          ? 'Not given'
          : r.kev === 'yes'
            ? `Yes${r.kevRevision ? ` (revision ${r.kevRevision})` : ''}`
            : `No${r.kevRevision ? ` (revision ${r.kevRevision})` : ''}`,
    },
    {
      label: 'Exploit chance (EPSS)',
      value:
        r.epss === undefined || r.epss === null
          ? 'Not given'
          : `${r.epss}${r.epssDay ? ` on ${r.epssDay}` : ''}`,
    },
  ];
  return out;
}

/** Read the text of a receipt file and compare it with the named asset. A receipt that cannot be read says why; it is never half shown. */
export function readReceipt(raw: string, fields: AssetFields): Reading {
  const parsed = parseReceiptText(raw);
  if (!parsed.ok) return { ok: false, message: parsed.message };
  const r = parsed.receipt;
  const named = assetOf(fields);
  const verdict: { text: string; quiet?: boolean }[] = [];
  if (named === null)
    verdict.push({
      text: 'Name the asset you are looking at, below, to see whether this receipt is about it.',
      quiet: true,
    });
  else if ('reason' in named) verdict.push({ text: named.reason });
  else {
    const b = bindReceipt(r, named.asset);
    if (b.binding === 'this-asset')
      verdict.push({ text: `This receipt is about this asset. ${b.reason}` }, { text: receiptLine(r, b) });
    else if (b.binding === 'different-target')
      verdict.push({
        text: `This receipt is about a different target. ${b.reason} It is not shown against this asset.`,
      });
    else verdict.push({ text: `Not enough to tell. ${b.reason} It is not shown against this asset.` });
  }
  verdict.push({ text: `Context, not a call. ${RECEIPT_NOTE}`, quiet: true });
  return { ok: true, facts: facts(r), verdict };
}
