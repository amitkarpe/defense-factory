import assert from "node:assert/strict";
import { test } from "node:test";
import { htmlToText, looksLikeMail, parseMail } from "./eml.ts";

const b64 = (text: string) => Buffer.from(text, "utf8").toString("base64").replace(/(.{60})/g, "$1\r\n");
const text = (bytes: Uint8Array) => new TextDecoder().decode(bytes);
const csv = "cve,package,fixed_version,severity,title\nCVE-2025-32462,sudo,1.9.15-1.p5.amzn2023.0.2,high,sudo host option flaw\n";

const plain = ["From: Sample Sender <sender@example.org>", "To: ops@example.org", "Subject: Advisory 2026-041", "Date: Mon, 9 Nov 2026 09:00:00 +0800",
  "MIME-Version: 1.0", "Content-Type: text/plain; charset=utf-8", "", "Please update sudo to 1.9.15-1.p5.amzn2023.0.2 (CVE-2025-32462).", ""].join("\r\n");

const mixed = ["From: =?utf-8?B?" + Buffer.from("Sämple Sender").toString("base64") + "?= <sender@example.org>", "Subject: =?utf-8?Q?Advisory_=E2=80=93_table_attached?=",
  "MIME-Version: 1.0", 'Content-Type: multipart/mixed; boundary="b1"', "", "This is a multi-part message.",
  "--b1", 'Content-Type: multipart/alternative; boundary="b2"', "",
  "--b2", "Content-Type: text/plain; charset=utf-8", "Content-Transfer-Encoding: quoted-printable", "", "The table is attached. Fix within 14 days =E2=80=93 thank you.=", " One line.", "",
  "--b2", "Content-Type: text/html; charset=utf-8", "", "<html><body><p>The table is attached.</p><script>alert(1)</script></body></html>", "--b2--", "",
  "--b1", 'Content-Type: text/csv; name="advisory.csv"', "Content-Disposition: attachment; filename=\"advisory.csv\"", "Content-Transfer-Encoding: base64", "", b64(csv), "",
  "--b1", "Content-Type: image/png", 'Content-Disposition: inline; filename="logo.png"', "Content-Transfer-Encoding: base64", "", "iVBORw0KGgo=", "",
  "--b1--", ""].join("\r\n");

test("a plain mail: the subject, the sender and the words", () => {
  const mail = parseMail(plain);
  assert.equal(mail.subject, "Advisory 2026-041");
  assert.match(mail.text, /^Subject: Advisory 2026-041\nFrom: Sample Sender <sender@example\.org>\nDate: Mon, 9 Nov 2026/);
  assert.match(mail.text, /Please update sudo to 1\.9\.15-1\.p5\.amzn2023\.0\.2 \(CVE-2025-32462\)\.$/);
  assert.deepEqual(mail.files, []);
});

test("a mail with a table attached: the plain words once, the attachment as bytes, the picture named as not read", () => {
  const mail = parseMail(new TextEncoder().encode(mixed));
  assert.equal(mail.subject, "Advisory – table attached");
  assert.equal(mail.from, "Sämple Sender <sender@example.org>");
  assert.match(mail.text, /The table is attached\. Fix within 14 days – thank you\. One line\./);
  assert.equal(mail.text.match(/The table is attached/g)?.length, 1); // the HTML copy of the same words is not added
  assert.ok(!mail.text.includes("alert(1)"));
  assert.equal(mail.files.length, 1);
  assert.equal(mail.files[0].name, "advisory.csv");
  assert.equal(text(mail.files[0].bytes), csv);
  assert.deepEqual(mail.skipped, ["logo.png (this kind of file is not read)"]);
});

test("a mail with HTML only: the words without the tags; a script never comes through", () => {
  const html = ["From: a@example.org", "Subject: HTML only", "Content-Type: text/html; charset=utf-8", "",
    "<html><head><style>p{color:red}</style></head><body><p>Update <b>curl</b> to 8.21.0-5.amzn2023.0.3</p><table><tr><td>CVE-2026-92392</td><td>curl</td></tr></table><script>fetch('http://x')</script></body></html>"].join("\r\n");
  const mail = parseMail(html);
  assert.match(mail.text, /Update curl to 8\.21\.0-5\.amzn2023\.0\.3/);
  assert.match(mail.text, /CVE-2026-92392 \| +\| curl|CVE-2026-92392 \| \| curl|\| CVE-2026-92392 \| \| curl \|/);
  assert.ok(!/fetch|color:red|<p>/.test(mail.text));
});

test("a forwarded mail inside a mail: its words and its attachment count", () => {
  const outer = ["From: boss@example.org", "Subject: Fwd: please handle", "MIME-Version: 1.0", 'Content-Type: multipart/mixed; boundary="x"', "",
    "--x", "Content-Type: text/plain", "", "See below.", "",
    "--x", "Content-Type: message/rfc822", "Content-Disposition: attachment; filename=\"original.eml\"", "", mixed,
    "--x--", ""].join("\r\n");
  const mail = parseMail(outer);
  assert.match(mail.text, /See below\./);
  assert.match(mail.text, /Forwarded mail\. Subject: Advisory – table attached/);
  assert.deepEqual(mail.files.map((f) => f.name), ["advisory.csv"]);
});

test("limits: an attachment over 5 MB and the eleventh attachment are named, not read; a path in a file name is cut off", () => {
  const part = (name: string, body: string) => ["--z", `Content-Disposition: attachment; filename="${name}"`, "Content-Transfer-Encoding: base64", "", body, ""];
  const many = ["From: a@example.org", "Subject: many", 'Content-Type: multipart/mixed; boundary="z"', "",
    ...Array.from({ length: 11 }, (_, i) => part(`../../etc/n${i}.csv`, b64("a,b\n1,2\n"))).flat(),
    ...part("big.pdf", Buffer.alloc(5 * 1024 * 1024 + 10, 65).toString("base64")), "--z--", ""].join("\r\n");
  const mail = parseMail(many);
  assert.equal(mail.files.length, 10);
  assert.equal(mail.files[0].name, "n0.csv");
  assert.deepEqual(mail.skipped, ["n10.csv (only the first 10 attachments are read)", "big.pdf (larger than 5 MB)"]);
});

test("what is a mail and what is not", () => {
  assert.equal(looksLikeMail(plain), true);
  assert.equal(looksLikeMail("cve,package,fixed_version\nCVE-2025-32462,sudo,1.9.15\n"), false);
  assert.equal(looksLikeMail("Subject: only one header\n\nhello"), false);
  assert.equal(looksLikeMail("[EXTERNAL] Dear team,\nFrom: tomorrow we patch.\n"), false);
  assert.doesNotThrow(() => parseMail("\u0000\u0001 junk\r\n--x\r\nContent-Type: multipart/mixed"));
});

test("HTML to text keeps the words and the line breaks", () => {
  assert.equal(htmlToText("<p>one</p><p>two &amp; three&nbsp;&lt;4&gt;</p>"), "one\n\ntwo & three <4>");
});

import { readFileSync } from "node:fs";
const sample = (name: string) => new Uint8Array(readFileSync(new URL(`../../../lab/scenarios/${name}`, import.meta.url)));

test("the sample mail with a table: the words, the CSV attachment, the picture not read", () => {
  const mail = parseMail(sample("mail-with-table.eml"));
  assert.equal(mail.subject, "SAMPLE advisory 2026-052: table attached");
  assert.match(mail.text, /are in the attached table\.\nPlease update within 14 days – and keep the proof\./);
  assert.ok(!/CVE-\d{4}-\d+/.test(mail.text)); // the words name no CVE: the table does
  assert.deepEqual(mail.files.map((f) => f.name), ["advisory-2026-052.csv"]);
  assert.match(text(mail.files[0].bytes), /^cve,package,fixed_version,severity,title\nCVE-2026-49839,jq,1\.8\.1-60\.amzn2023,high,/);
  assert.deepEqual(mail.skipped, ["logo.png (this kind of file is not read)"]);
});

test("the sample forwarded mail: the words of the mail inside it come through", () => {
  const mail = parseMail(sample("forwarded-notice.eml"));
  assert.match(mail.text, /^Subject: Fwd: npm package lodash: command injection\nFrom: Sample Manager <manager@company\.example>/);
  assert.match(mail.text, /Please check if this is ours\./);
  assert.match(mail.text, /Forwarded mail\. Subject: npm package lodash: command injection[\s\S]*CVE-2021-23337/);
});

test("a long attachment name in pieces (RFC 2231) is joined, and mails nested too deep do not throw", () => {
  const mail = 'Subject: s\nContent-Type: multipart/mixed; boundary=B\n\n--B\nContent-Type: text/csv\nContent-Disposition: attachment; filename*0="advisory-"; filename*1="list.csv"\n\na,b\n1,2\n--B--\n';
  assert.deepEqual(parseMail(mail).files.map((f) => f.name), ["advisory-list.csv"]);
  const deep = "Subject: x\nContent-Type: message/rfc822\n\n" + "Content-Type: message/rfc822\n\n".repeat(30000) + "Subject: end\n\nhi";
  assert.doesNotThrow(() => parseMail(deep));
  assert.ok(htmlToText("<script>".repeat(50000) + "x".repeat(100000)).length < 10);
});

test("an HTML advisory in a mixed mail is kept when a plain footer is there too", () => {
  const raw = ["Subject: x", "MIME-Version: 1.0", 'Content-Type: multipart/mixed; boundary="B"', "", "--B", "Content-Type: text/html", "", "<p>CVE-2024-1111 in jq</p>", "--B", "Content-Type: text/plain", "", "Footer text", "--B--", ""].join("\r\n");
  const t = parseMail(raw).text;
  assert.match(t, /CVE-2024-1111/);
  assert.match(t, /Footer text/);
});
