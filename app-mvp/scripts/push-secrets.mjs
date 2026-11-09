/**
 * Pushes the deployed Worker's configuration to Cloudflare.
 *
 *   npm run secrets:push
 *
 * Reads .env.production, NOT .env. Production and local deliberately do not
 * share an admin passcode: the local one gets typed in front of people, pasted
 * into notes and shared while a thing is being built, and the one guarding real
 * customer records should never have been through any of that.
 *
 * EVERYTHING GOES UP AS A SECRET, including the budget numbers, which are not
 * really secret. That is on purpose. vinext regenerates dist/server/wrangler.json
 * on every build with `vars: {}`, so anything put there as a plain var is wiped
 * by the next deploy. Secrets live on the Worker itself and survive, which makes
 * "set it once" actually true.
 *
 * Values are never printed. The script says which keys it sent and nothing else,
 * so this is safe to run with someone watching your screen.
 */

import { spawn } from 'node:child_process';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

const CONFIG = 'dist/server/wrangler.json';

/**
 * Everything the Worker reads out of process.env at runtime.
 *
 * REQUIRED fails the push when missing. OPTIONAL is skipped silently, because
 * every one of them has a documented behaviour when absent: no Google button,
 * no WhatsApp, no wall previews.
 *
 * ADDING A VARIABLE MEANS ADDING IT HERE. PUBLIC_BASE_URL was set in
 * .env.production and not listed, so it was silently not pushed and the
 * deployed agent went on refusing to send previews with nothing to explain why.
 * The same shape of mistake as the drop list in db-setup, and worth the same
 * suspicion: a hand kept list beside a file that already knows the answer.
 */
const REQUIRED = ['DATABASE_URL', 'OPENROUTER_API_KEY', 'ADMIN_PASSCODE'];
const OPTIONAL = [
  'OPENROUTER_SITE_URL', 'OPENROUTER_SITE_NAME',
  'AI_DAILY_BUDGET_USD', 'AI_RENDER_BUDGET_USD',
  'PUBLIC_BASE_URL',
  'WHATSAPP_TOKEN', 'WHATSAPP_PHONE_ID', 'WHATSAPP_APP_SECRET', 'WHATSAPP_VERIFY_TOKEN',
  'GOOGLE_CLIENT_ID', 'GOOGLE_CLIENT_SECRET', 'PAYSTACK_SECRET_KEY',
];

/**
 * A deliberately small parser. It handles KEY=value and quoted values and
 * nothing else, because a connection string full of query parameters is the
 * main thing going through here and the clever parsers are the ones that
 * mangle it.
 */
function parseEnv(text) {
  const out = {};
  for (const line of text.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const at = trimmed.indexOf('=');
    if (at < 1) continue;
    const key = trimmed.slice(0, at).trim();
    let value = trimmed.slice(at + 1).trim();
    if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) {
      value = value.slice(1, -1);
    }
    if (value) out[key] = value;
  }
  return out;
}

/**
 * Sends one value on stdin so it never appears in a command line or a shell
 * history, or in the output above if someone is watching the screen.
 *
 * Runs wrangler's entry script under this same Node rather than going through
 * `npx`. On Windows the npx shim is a .cmd file, and Node refuses to spawn one
 * without a shell (EINVAL), while turning the shell on would put the secret one
 * quoting mistake away from the command line. Calling the .js directly sidesteps
 * both and behaves the same on every platform.
 */
const WRANGLER = fileURLToPath(new URL('../node_modules/wrangler/bin/wrangler.js', import.meta.url));

function putSecret(name, value) {
  return new Promise((resolve, reject) => {
    const child = spawn(
      process.execPath,
      [WRANGLER, 'secret', 'put', name, '--config', CONFIG],
      { stdio: ['pipe', 'ignore', 'inherit'] },
    );
    child.on('error', reject);
    child.on('close', (code) => (code === 0 ? resolve() : reject(new Error(`${name} failed, wrangler exited ${code}`))));
    child.stdin.end(value + '\n');
  });
}

let file;
try {
  file = await readFile('.env.production', 'utf8');
} catch {
  console.error('.env.production not found.');
  console.error('Copy .env to .env.production, then change ADMIN_PASSCODE so production has its own.');
  process.exit(1);
}

const env = parseEnv(file);
const missing = REQUIRED.filter((key) => !env[key]);
if (missing.length) {
  console.error(`.env.production is missing: ${missing.join(', ')}`);
  process.exit(1);
}

// A production admin passcode that matches the local one means the secret that
// guards real customer records is the same string that has been shared around
// while building. Worth stopping for rather than warning about.
try {
  const local = parseEnv(await readFile('.env', 'utf8'));
  if (local.ADMIN_PASSCODE && local.ADMIN_PASSCODE === env.ADMIN_PASSCODE) {
    console.error('ADMIN_PASSCODE in .env.production is the same as the local one. Change it, then run this again.');
    process.exit(1);
  }
} catch { /* no local .env is fine */ }

const keys = [...REQUIRED, ...OPTIONAL].filter((key) => env[key]);

for (const key of keys) {
  await putSecret(key, env[key]);
  console.log(`  sent ${key}`);
}

console.log(`\n${keys.length} secrets set. Redeploy is not needed: secrets apply to the running Worker.`);
