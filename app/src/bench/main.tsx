// A page for measuring what the glass costs over a moving scene. It is built only on request and
// is not part of the site.
import '@fontsource-variable/inter-tight';
import '../styles/app.css';

import { createRoot } from 'react-dom/client';
import { applyLook, choosePlainControls } from '../lib/plain-look';
import { Bench, type BenchMode } from './Bench';

const asked = new URLSearchParams(location.search).get('glass');
const mode: BenchMode = asked === 'still' || asked === 'plain' || asked === 'none' ? asked : 'live';

choosePlainControls(mode === 'plain' ? 'on' : 'off');
applyLook();

createRoot(document.getElementById('root')!).render(<Bench mode={mode} />);
