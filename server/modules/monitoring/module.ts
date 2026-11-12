// Feature module: Monitoring. In this prototype it only brings its findings. Its own tables, routes and pages go in this folder later.
import type { Feature } from '../features.ts';

export default {
  id: 'monitoring', label: 'Monitoring',
  collectMock: data => data.findings.filter(f => f.module === 'monitoring'),
} satisfies Feature;
