import { render } from 'preact';
import '@fontsource/barlow/latin-400.css';
import '@fontsource/barlow/latin-600.css';
import '@fontsource/barlow-semi-condensed/latin-600.css';
import '@fontsource/barlow-semi-condensed/latin-700.css';
import './styles.css';
import { App } from './app';
import { registerWorker } from './update';
import { startTheme } from './settings/theme';

startTheme();
render(<App />, document.getElementById('app')!);

if (import.meta.env.PROD) registerWorker();
