import '@fontsource-variable/inter-tight';
import '../styles/app.css';

import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { RealOrRemulator } from './RealOrRemulator';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <RealOrRemulator />
  </StrictMode>
);
