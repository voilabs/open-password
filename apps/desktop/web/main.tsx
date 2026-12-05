import { createRoot } from 'react-dom/client';
// Fonts ship inside the app: the desktop app must look right offline
import '@fontsource/instrument-sans/400.css';
import '@fontsource/instrument-sans/500.css';
import '@fontsource/instrument-sans/600.css';
import '@fontsource/bricolage-grotesque/500.css';
import '@fontsource/bricolage-grotesque/600.css';
import '@fontsource/jetbrains-mono/400.css';
import '@fontsource/jetbrains-mono/500.css';
import { App } from './App';
import './styles.css';

createRoot(document.getElementById('root')!).render(<App />);
