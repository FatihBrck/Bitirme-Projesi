import React from 'react';
import { createRoot } from 'react-dom/client';
import { Theme } from '@astryxdesign/core/theme';
import { InternationalizationProvider } from '@astryxdesign/core/i18n';
import turkish from '@astryxdesign/core/locales/tr-TR.generated.js';
import '@astryxdesign/core/reset.css';
import '@astryxdesign/core/astryx.css';
import '../theme/generated/archive.css';
import { archiveTheme } from '../theme/generated/archive.js';
import { Prototype } from './Prototype';
import './prototype.css';

createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <InternationalizationProvider locale="tr-TR" messages={{ 'tr-TR': turkish }}>
      <Theme theme={archiveTheme} mode="light">
        <Prototype />
      </Theme>
    </InternationalizationProvider>
  </React.StrictMode>,
);
