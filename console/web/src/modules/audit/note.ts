// Goal Q (#594): the lines of a saved Explain answer on its Audit line. The words are the AI answer's, not checked.
import { NOTE_LABEL, type NoteRecord } from '../../../../../app/src/core/note.ts';

export function noteFields(note: NoteRecord): { label: string; value: string }[] {
  if (!note.parts.length) return [{ label: NOTE_LABEL, value: 'Sign in to read this note.' }];
  return note.parts.map((part) => ({
    label: `${part.label} (${NOTE_LABEL})`,
    value: part.lines.map((line) => `${line.text} [Source: ${line.source}]`).join(' '),
  }));
}
