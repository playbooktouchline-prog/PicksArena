import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import App from './App';
import { StoreProvider } from './store';
import '@fontsource-variable/archivo/wdth.css';
import '@fontsource-variable/archivo/wdth-italic.css';
import './styles.css';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <BrowserRouter>
      <StoreProvider>
        <App />
      </StoreProvider>
    </BrowserRouter>
  </StrictMode>,
);

// Keep the loading screen up for at least a second after the page opens, so it doesn't just flash.
const splash = document.getElementById('splash');
if (splash)
  setTimeout(() => {
    splash.classList.add('done');
    setTimeout(() => splash.remove(), 350);
  }, Math.max(0, 1000 - performance.now()));
