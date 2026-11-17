// "Use the example" fetches the example text, and a quick click on "Read" can come before it arrives.
// Read then waits for the example, and reads it: the click is never lost.

/** The text that a read should use: the example that is still on its way, else the text in the box.
 * `null` when the example did not come: its own note says why, and nothing is read. */
export async function textToRead(pending: Promise<string> | null, typed: string): Promise<string | null> {
  if (!pending) return typed;
  try {
    return await pending;
  } catch {
    return null;
  }
}
