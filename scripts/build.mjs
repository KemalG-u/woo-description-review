// Builds dist/: the static page, the installable plugin zip and the Playground blueprint.
// The zip comes from the committed files (git archive), so commit before building.
import { execFileSync } from 'node:child_process';
import { cpSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';

const base = (process.env.SITE_URL || 'https://kemalg-u.github.io/woo-description-review').replace(/\/$/, '');
const WOO = '11.4.2';

export function blueprint({ pluginUrl } = {}) {
  const steps = [
    { step: 'login', username: 'admin', password: 'password' },
    {
      step: 'installPlugin',
      pluginData: { resource: 'url', url: `https://downloads.wordpress.org/plugin/woocommerce.${WOO}.zip` },
      options: { activate: true },
    },
  ];
  if (pluginUrl) {
    steps.push({
      step: 'installPlugin',
      pluginData: { resource: 'url', url: pluginUrl },
      options: { activate: true },
    });
  }
  steps.push({ step: 'runPHP', code: readFileSync(new URL('./seed.php', import.meta.url), 'utf8') });
  return {
    $schema: 'https://playground.wordpress.net/blueprint-schema.json',
    meta: {
      title: 'Description review for WooCommerce',
      author: 'KemalG-u',
      description: 'Fictional shop with three products. Demo mode, no AI model connected.',
    },
    landingPage: '/?wdr_demo=1',
    preferredVersions: { php: '8.3', wp: '7.2' },
    features: { networking: true },
    steps,
  };
}

if (process.argv[1]?.endsWith('build.mjs')) {
  mkdirSync('dist', { recursive: true });
  cpSync('site', 'dist', { recursive: true });
  for (const f of ['review.js', 'review.css']) cpSync(`plugin/woo-description-review/assets/${f}`, `dist/${f}`);
  execFileSync('git', ['archive', '--format=zip', '-o', 'dist/woo-description-review.zip', 'HEAD:plugin']);
  writeFileSync('dist/blueprint.json', JSON.stringify(blueprint({ pluginUrl: `${base}/woo-description-review.zip` }), null, 2));
  console.log('dist/ ready');
}
