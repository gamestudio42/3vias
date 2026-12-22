// The public tree (owner, 21/12: "documentos internos que não usam no jogo podem ficar só
// local"). The local `main` keeps everything; this writes the commit that would go up, on the
// local branch `publico`, without the internal documents. It never pushes: that waits for the
// owner's yes.
//
//   node tools/release/public.mjs          -> a new commit on `publico` with main's tree, minus INTERNAL
//   node tools/release/public.mjs HEAD     -> the same from another branch or commit
//
// `publico` has its own history, one commit per publish, so the internal files never appear in it,
// not even in old commits. It does not touch the working tree or the checked-out branch.
import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

/** Kept local only: notes, agents' rules, standards and references the game does not use. */
export const INTERNAL = [
  'AGENTS.md',
  'CLAUDE.md',
  '.gs42',
  'docs/HANDOFF.md',
  'docs/historico.md',
  'docs/qa-noturno.md',
  'docs/decisoes.md',
  'docs/design',
  'docs/referencias',
  'docs/README.md',
  'docs/PUBLICAR.md',
  'docs/screenshots/spike0-batida.png',
  // The launch video, filmed in the game.
  'tools/teaser',
  'apps/game/src/telejornal.ts',
  'apps/game/src/tv.ts',
  'apps/game/telejornal.html',
  'apps/game/tv.html',
];

const root = join(import.meta.dirname, '..', '..');
const source = process.argv[2] ?? 'main';
const git = (args, env) => execFileSync('git', args, { cwd: root, encoding: 'utf8', env: { ...process.env, ...env } }).trim();

const dir = mkdtempSync(join(tmpdir(), 'tresvias-public-'));
const env = { GIT_INDEX_FILE: join(dir, 'index') };
try {
  git(['read-tree', source], env);
  // -f: the source may not be the branch checked out; only the index above is touched.
  git(['rm', '-r', '-f', '--cached', '--quiet', '--ignore-unmatch', '--', ...INTERNAL], env);
  const tree = git(['write-tree'], env);
  let parent = '';
  try {
    parent = git(['rev-parse', '--verify', '--quiet', 'refs/heads/publico']);
  } catch {
    parent = '';
  }
  if (parent && git(['rev-parse', `${parent}^{tree}`]) === tree) {
    console.log(`publico já está igual a ${source} (sem os internos).`);
  } else {
    const version = JSON.parse(git(['show', `${source}:package.json`])).version;
    const message = `Três Vias ${version}\n\nPublic tree of ${git(['rev-parse', '--short', source])}, internal documents left out.`;
    const commit = git(['commit-tree', tree, ...(parent ? ['-p', parent] : []), '-m', message]);
    git(['update-ref', 'refs/heads/publico', commit]);
    console.log(`publico → ${commit.slice(0, 7)} (${version}). Nada foi enviado.`);
  }
  console.log(git(['ls-tree', '-r', '--name-only', 'refs/heads/publico']).split('\n').filter((f) => f.startsWith('docs/') || !f.includes('/')).join('\n'));
} finally {
  rmSync(dir, { recursive: true, force: true });
}
