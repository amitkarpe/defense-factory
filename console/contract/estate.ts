export interface Resource {
  id: string;
  mode: 'MOCK';
  account: string;
  type: string;
  name: string;
  finding: string;
  revision: number;
}
export interface Mapping {
  account: number;
  type: number;
  name: number;
}
export interface Comparison {
  mode: 'MOCK';
  known: number;
  new: number;
  gone: number;
  duplicates: number;
  proposals: Resource[];
  scope: string;
}
