// The values of one filter, as one text: `kind=scan,patch`. The page writes it (its address, a list request,
// the query of a selection) and the server reads it, both with these two functions.
// A comma inside a value is written `\,` and a backslash `\\`: a name like "Defense Factory, by itself" is one value.

export const joinValues = (values: readonly string[]): string =>
  values.map((value) => value.replace(/[\\,]/g, '\\$&')).join(',');

export function splitValues(text: string): string[] {
  const out: string[] = [];
  let value = '';
  for (let i = 0; i < text.length; i += 1) {
    const c = text[i];
    if (c === '\\' && i + 1 < text.length) {
      value += text[i + 1];
      i += 1;
    } else if (c === ',') {
      out.push(value);
      value = '';
    } else value += c;
  }
  out.push(value);
  return out;
}
