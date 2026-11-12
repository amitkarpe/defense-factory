// Feature module: Compliance. In this prototype it only brings its findings. Its own tables, routes and pages go in this folder later.
import type { Feature } from '../features.ts';

export default {
  id: 'compliance', label: 'Compliance',
  collectMock: data => data.findings.filter(f => f.module === 'compliance'),
} satisfies Feature;
