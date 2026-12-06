import '@fontsource-variable/inter-tight';
import './styles/app.css';

import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App';
import { applyLook } from './lib/plain-look';

// Glass, or the plain look: decided once, before anything is drawn.
applyLook();

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>
);
