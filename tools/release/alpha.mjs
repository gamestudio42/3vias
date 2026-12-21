// The release build for the GameStudio42 game server (.gs42/standards/rules/web/deployment.md),
// ready to upload by hand: nothing is uploaded from here. The game is built with relative paths,
// so the same zip loads under /games/3vias/, on GitHub Pages or from any folder; index.html is
// at the root of the archive.
//
//   pnpm alpha              -> release/3vias-<version>.zip  (game_id 3vias)
//   pnpm alpha --id teste   -> release/teste-<version>.zip, for a throwaway trial upload
import { execFileSync, execSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync } from 'node:fs';
import { join } from 'node:path';

const root = join(import.meta.dirname, '..', '..');
const dist = join(root, 'apps', 'game', 'dist');
const out = join(root, 'release');
const version = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8')).version;
const idAt = process.argv.indexOf('--id');
const gameId = idAt > 0 ? process.argv[idAt + 1] : '3vias';
const zip = join(out, `${gameId}-${version}.zip`);

execSync('pnpm --filter @tres-vias/game build', { cwd: root, stdio: 'inherit', shell: true, env: { ...process.env, BASE_PATH: './' } });

// What must never ship: source maps, env files.
const stray = readdirSync(dist, { recursive: true }).map(String).filter((name) => /\.map$|(^|[\\/])\.env/.test(name));
if (stray.length) throw new Error(`Não pode ir no zip: ${stray.join(', ')}`);

mkdirSync(out, { recursive: true });
if (existsSync(zip)) rmSync(zip);
if (process.platform === 'win32') {
  // Windows' own tar writes a zip with forward slashes (Compress-Archive writes backslashes,
  // which some hosts unpack as flat file names).
  execFileSync(join(process.env.SystemRoot ?? 'C:\\Windows', 'System32', 'tar.exe'), ['-a', '-c', '-f', zip, '-C', dist, '.'], { stdio: 'inherit' });
} else {
  execFileSync('zip', ['-r', zip, '.'], { cwd: dist, stdio: 'inherit' });
}
console.log(`Pronto: ${zip} (game_id ${gameId}, versão ${version})`);
