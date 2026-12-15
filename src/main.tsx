import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './app/App';
import './app/theme/tokens.css';
import './app/theme/base.css';
import './ui/ui.css';
import './app/layout/layout.css';
import './app/sim/sim.css';

const container = document.getElementById('root');
if (!container) throw new Error('Root element #root not found');

const root = createRoot(container);

if (import.meta.env.DEV && new URLSearchParams(location.search).get('dev') === 'gestures') {
  // The gesture recording page: dev server only, never in a build (scripts/ci/check-dev-pages.mjs).
  void import('./input/hand/dev/RecordPage').then(({ RecordPage }) => {
    root.render(
      <StrictMode>
        <RecordPage />
      </StrictMode>,
    );
  });
} else {
  root.render(
    <StrictMode>
      <App />
    </StrictMode>,
  );
}
