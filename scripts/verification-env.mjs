#!/usr/bin/env node
/** Isolated local Supabase runtime. CLI reference: https://supabase.com/docs/reference/cli/supabase-start */
import { execFileSync } from 'node:child_process';
import { mkdirSync, readFileSync, existsSync, realpathSync, symlinkSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join, resolve } from 'node:path';
import { parse, stringify } from 'smol-toml';

export const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
export const workdir = join(root, 'supabase/.temp/verification-runtime');
export const projectId = 'fynvita-verification';
export const apiUrl = 'http://127.0.0.1:54421';
export const databasePort = 54422;

export function configure() {
  const config = parse(readFileSync(join(root, 'supabase/config.toml'), 'utf8'));
  config.project_id = projectId;
  config.api.port = 54421;
  config.db.port = databasePort;
  config.db.shadow_port = 54420;
  config.db.pooler.port = 54429;
  config.db.seed.enabled = false;
  config.studio.port = 54423;
  config.local_smtp.port = 54424;
  config.analytics.port = 54427;
  config.edge_runtime.inspector_port = 8084;
  config.auth.site_url = 'http://127.0.0.1:3100';
  config.auth.additional_redirect_urls = ['http://localhost:3100'];
  const directory = join(workdir, 'supabase');
  mkdirSync(directory, { recursive: true });
  const migrations = join(directory, 'migrations');
  const source = join(root, 'supabase/migrations');
  if (existsSync(migrations)) {
    if (realpathSync(migrations) !== realpathSync(source)) {
      throw new Error('Verification migrations do not point at the canonical migration directory.');
    }
  } else {
    symlinkSync(source, migrations, 'dir');
  }
  if (existsSync(join(directory, '.temp/project-ref'))) {
    throw new Error('Verification runtime is linked to a hosted project; refusing to continue.');
  }
  writeFileSync(join(directory, 'config.toml'), stringify(config));
}

function cli(args) {
  try {
    // Capture stdout because Supabase prints credentials even during startup.
    return execFileSync('supabase', [...args, '--workdir', workdir], {
      cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], maxBuffer: 32 * 1024 * 1024,
    });
  } catch (error) {
    // Raw CLI output may contain keys. Expose status only.
    throw new Error(`Local Supabase ${args[0]} failed (exit ${error.status ?? 'unavailable'}).`, { cause: undefined });
  }
}

export function localStatus() {
  const status = JSON.parse(cli(['status', '--output', 'json']));
  if (status.API_URL !== apiUrl) throw new Error('Supabase API URL does not match the isolated runtime.');
  const database = new URL(status.DB_URL);
  if (database.hostname !== '127.0.0.1' || Number(database.port) !== databasePort) {
    throw new Error('Supabase database URL does not match the isolated runtime.');
  }
  if (!status.ANON_KEY || !status.SERVICE_ROLE_KEY) throw new Error('Local Supabase keys are unavailable.');
  return status;
}

export async function health() {
  const status = localStatus();
  for (const path of ['/auth/v1/health', '/rest/v1/']) {
    const response = await fetch(`${apiUrl}${path}`, {
      headers: { apikey: status.ANON_KEY }, signal: AbortSignal.timeout(10000), redirect: 'error',
    });
    if (!response.ok) throw new Error(`Local ${path} health check returned ${response.status}.`);
  }
  return { project: projectId, api_url: apiUrl, database_port: databasePort, health: 'passed' };
}

async function main() {
  const command = process.argv[2] ?? 'status';
  if (!['up', 'status'].includes(command)) throw new Error('Usage: node scripts/verification-env.mjs [up|status]');
  if (command === 'up') {
    configure();
    console.log(`Starting ${projectId}; schema replay only, explicit seed is a separate step.`);
    cli(['start']);
  }
  console.log(JSON.stringify(await health(), null, 2));
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch(error => { console.error(error.message); process.exitCode = 1; });
}
