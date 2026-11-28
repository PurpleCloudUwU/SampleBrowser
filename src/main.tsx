import { createRoot } from 'react-dom/client';
import '@fontsource-variable/inter';
import './styles.css';
import App from './App';

// In a normal browser tab the app sits in a narrow, resizable frame like the desktop window will.
if (!('electron' in window)) document.body.classList.add('framed');

createRoot(document.getElementById('root')!).render(<App />);
