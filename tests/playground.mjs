// Run the installed CLI directly. Its launcher can respawn Node for JSPI,
// which would otherwise leave a grandchild server behind on Windows.
import { parseOptionsAndRunCLI } from '@wp-playground/cli';

const instance = await parseOptionsAndRunCLI(process.argv.slice(2));
if ('exitCode' in instance) throw new Error('Playground did not return a running server');
process.stdin.once('end', async () => {
  await instance[Symbol.asyncDispose]();
  process.exit(0);
});
process.stdin.resume();
console.log('WDR test server ready');
