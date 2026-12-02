import { loadConfig } from './src/config.js';
import { createApp } from './src/app.js';

const config = loadConfig();
config.warnings.forEach((w) => console.warn(`[config] ${w}`));
createApp(config).listen(config.port, () => {
  const modo = config.provider === 'demo' ? 'DEMONSTRAÇÃO (dados fictícios)' : `provedor ${config.provider}`;
  console.log(`BolaJá no ar em http://localhost:${config.port} — modo: ${modo}`);
});
