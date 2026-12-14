/* The default config and the made-up seed data, read from the prototype's mock files in a throwaway sandbox. */
import { makeSandbox } from './sandbox.js';

export function loadPrototypeDefaults() {
  const { F, M } = makeSandbox();
  return { config: JSON.parse(JSON.stringify(M.fullConfig())), db: JSON.parse(JSON.stringify(M.db())), languages: Object.keys(F.i18n?.LANGS || { en: 1 }) };
}
