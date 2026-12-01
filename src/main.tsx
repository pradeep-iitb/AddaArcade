import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import '@fontsource/young-serif/400.css';
import '@fontsource-variable/hanken-grotesk/index.css';
import './index.css';
import { App } from './App';
import { unlockAudio } from './lib/feedback';
import { captureInstallPrompt } from './lib/install';

captureInstallPrompt();

// Browsers only allow audio after a user gesture.
const unlock = () => {
  unlockAudio();
  window.removeEventListener('pointerdown', unlock);
  window.removeEventListener('keydown', unlock);
};
window.addEventListener('pointerdown', unlock);
window.addEventListener('keydown', unlock);

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <BrowserRouter>
      <App />
    </BrowserRouter>
  </StrictMode>,
);
