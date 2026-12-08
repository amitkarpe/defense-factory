// Owners of rows (Goal P, #593): the shape shared by the server and the page. The rules are pure code in app/src/core/owner.ts.
export type { OwnerNote } from '../../app/src/core/owner.ts';

/** The owner of one row as the page reads it. `owner` is "" when a person took the name off. */
export interface RowOwner {
  key: string;
  label: string;
  owner: string;
  setBy: string;
  setAt: string;
}
