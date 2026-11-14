// The primary look keeps its words readable under the pointer (Issue #237). An opacity is not a colour: it
// blends the blue with whatever is behind it, and on the light page the blend fell below WCAG AA. The hover
// colour is a theme token instead, and this test reads it: the part, then the two tokens it names.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

const part = readFileSync(new URL('./button.tsx', import.meta.url), 'utf8');
const tokens = readFileSync(new URL('../theme/tokens.css', import.meta.url), 'utf8');

/** The classes of one look, from `primary: '…'` in the part. */
function look(name: string): string {
  const found = new RegExp(`${name}:\\s*'([^']*)'`).exec(part)?.[1];
  assert.ok(found, `the part names the ${name} look`);
  return found;
}

/** The colours of one block of tokens.css: `:root` is light, `.dark` is dark. */
function colours(block: string): Record<string, string> {
  const found: Record<string, string> = {};
  for (const [, name, value] of block.matchAll(/(--[a-z-]+):\s*(#[0-9a-fA-F]{6});/g)) found[name] = value;
  return found;
}
const dark = tokens.indexOf('.dark {');
const LIGHT = colours(tokens.slice(0, dark));
const DARK = colours(tokens.slice(dark));

/** WCAG 2.2, relative luminance and contrast ratio, from two hex colours. */
function luminance(hex: string): number {
  const channels = [1, 3, 5].map((at) => {
    const value = Number.parseInt(hex.slice(at, at + 2), 16) / 255;
    return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * channels[0] + 0.7152 * channels[1] + 0.0722 * channels[2];
}
function contrast(a: string, b: string): number {
  const [high, low] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (high + 0.05) / (low + 0.05);
}

test('the primary look has a hover colour from the theme, not an opacity (#237)', () => {
  const primary = look('primary');
  assert.doesNotMatch(primary, /hover:opacity|(^|\s)opacity-\d+/, 'a faded blue is not a colour');
  assert.match(primary, /(^|\s)hover:bg-primary-hover(\s|$)/, 'the hover colour is the theme token');
  // The other looks keep the look that passes the check today.
  assert.equal(look('plain'), 'border bg-card text-foreground hover:bg-muted');
});

test('the primary hover keeps 4.5 to 1 with its words, light and dark (#237)', () => {
  for (const [mode, tokens] of [
    ['light', LIGHT],
    ['dark', DARK],
  ] as const) {
    const hover = tokens['--primary-hover'];
    const words = tokens['--primary-foreground'];
    const rest = tokens['--primary'];
    assert.ok(hover, `${mode}: the theme names --primary-hover`);
    assert.ok(words, `${mode}: the theme names --primary-foreground`);
    assert.ok(rest, `${mode}: the theme names --primary`);
    assert.ok(
      contrast(hover, words) >= 4.5,
      `${mode}: the hover colour and its words are ${contrast(hover, words).toFixed(2)} to 1`,
    );
    assert.ok(
      contrast(rest, words) >= 4.5,
      `${mode}: the resting colour and its words are ${contrast(rest, words).toFixed(2)} to 1`,
    );
  }
});
