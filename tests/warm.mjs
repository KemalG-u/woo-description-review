// Downloads WordPress into the shared cache once, before the test files start in parallel.
import { parseOptionsAndRunCLI } from '@wp-playground/cli';

const server = await parseOptionsAndRunCLI(['server', '--port', '0', '--workers', '1', '--wp', '7.2', '--php', '8.3']);
await server[Symbol.asyncDispose]();
process.exit(0);
