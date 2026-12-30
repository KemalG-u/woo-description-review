// Starts the demo shop locally with the working copy of the plugin mounted.
// Optional: PORT, and SHOP_MINUTES to close the shop by itself.
import { mkdirSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { parseOptionsAndRunCLI } from '@wp-playground/cli';
import { blueprint } from './build.mjs';

mkdirSync('.tmp', { recursive: true });
const plan = blueprint();
plan.steps.splice(-1, 0, { step: 'activatePlugin', pluginPath: 'woo-description-review/woo-description-review.php' });
const file = `.tmp/shop-${process.pid}.json`;
writeFileSync(file, JSON.stringify(plan));
// One worker and fixed versions, as in the tests. Several workers sometimes fail to start on Windows.
const shop = await parseOptionsAndRunCLI(['server', '--port', process.env.PORT || '9400', '--workers', '1', '--wp', '7.2', '--php', '8.3',
  '--blueprint', file, '--mount-dir', resolve('plugin/woo-description-review'), '/wordpress/wp-content/plugins/woo-description-review']);
const close = async () => {
  await shop[Symbol.asyncDispose]();
  process.exit(0);
};
process.on('SIGINT', close);
process.on('SIGTERM', close);
if (process.env.SHOP_MINUTES) setTimeout(close, process.env.SHOP_MINUTES * 60000);
console.log('Shop ready');
