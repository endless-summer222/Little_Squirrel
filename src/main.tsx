import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { Root } from './App';
import { initI18n } from './core/i18n';
import './styles/app.css';

const root = document.getElementById('root');
if (!root) throw new Error('#root not found');

initI18n();

createRoot(root).render(
  <StrictMode>
    <Root />
  </StrictMode>,
);
