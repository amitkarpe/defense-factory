import type { Resource } from '../../../contract/estate.ts';
export const TYPES = { S3: 1000, SG: 20, IAM: 20, EC2: 20 } as const;
export function seed(): Resource[] {
  const rows: Resource[] = [];
  for (let a = 1; a <= 10; a++)
    for (const [type, count] of Object.entries(TYPES))
      for (let n = 1; n <= count; n++) {
        const id = `mock-${a}-${type.toLowerCase()}-${String(n).padStart(4, '0')}`;
        rows.push({
          id,
          mode: 'MOCK',
          account: `Account ${String(a).padStart(2, '0')}`,
          type,
          name: id,
          finding: (a + n) % 3 === 0 ? 'Needs fix' : 'Compliant',
          revision: 1,
        });
      }
  return rows;
}
