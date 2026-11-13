import { MODULES } from '@modules';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { Console } from './kernel/Console.tsx';
import { createDoor } from './kernel/data/door.ts';
import { chosenPerson } from './kernel/data/session.tsx';
import './kernel/theme/base.css';

// The console server is on this computer, on its own port, under the same name as the page.
const door = createDoor({
  base: `http://${location.hostname}:${__DF_CONSOLE_SERVER_PORT__}`,
  person: chosenPerson(),
});

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <Console modules={MODULES} door={door} />
  </StrictMode>,
);
