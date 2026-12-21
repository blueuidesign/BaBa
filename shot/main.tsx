import { createRoot } from 'react-dom/client';
import { MemoryRouter } from 'react-router-dom';
import '../src/styles.css';
import { SCREENS } from './Lx';
const p = new URLSearchParams(location.search).get('s') || 'LX00';
const C = SCREENS[p];
createRoot(document.getElementById('root')!).render(<MemoryRouter>{C ? <C /> : <div>?</div>}</MemoryRouter>);
