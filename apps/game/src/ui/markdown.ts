/**
 * A little Markdown to HTML for the title's two reading screens (owner, 21/12: "readme e
 * historico dentro do jogo", as in the other GameStudio42 games): CHANGELOG.md and
 * docs/LEIA-ME.md, read at build time. Only what those files use: headings, bold, code, list
 * entries and paragraphs. Everything is escaped first, so the files cannot inject markup.
 */

const escape = (text: string): string => text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

function inline(text: string): string {
  return escape(text)
    .replace(/\*\*(.+?)\*\*/g, '<b>$1</b>')
    .replace(/`([^`]+)`/g, '<code>$1</code>')
    .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1');
}

/** From the first `## ` heading on (skip the preface) when `fromFirstVersion` is set. */
export function markdownToHtml(markdown: string, fromFirstVersion = false): string {
  let lines = markdown.replace(/\r\n?/g, '\n').split('\n');
  if (fromFirstVersion) {
    const first = lines.findIndex((line) => line.startsWith('## '));
    if (first >= 0) lines = lines.slice(first);
  }
  const out: string[] = [];
  let list = false;
  let para: string[] = [];
  const flush = (): void => {
    if (para.length) out.push(`<p>${inline(para.join(' '))}</p>`);
    para = [];
    if (list) out.push('</ul>');
    list = false;
  };
  for (const raw of lines) {
    const line = raw.trimEnd();
    const trimmed = line.trim();
    if (trimmed === '' || /^-{3,}$/.test(trimmed)) {
      flush();
      continue;
    }
    const heading = /^(#{1,3})\s+(.+)$/.exec(trimmed);
    if (heading) {
      flush();
      const level = Math.min(3, heading[1]!.length + 1);
      out.push(`<h${level}>${inline(heading[2]!)}</h${level}>`);
      continue;
    }
    const item = /^[-*]\s+(.*)$/.exec(trimmed);
    if (item && !/^\s/.test(line)) {
      if (para.length) {
        out.push(`<p>${inline(para.join(' '))}</p>`);
        para = [];
      }
      if (!list) out.push('<ul>');
      list = true;
      out.push(`<li>${inline(item[1]!)}</li>`);
      continue;
    }
    if (list && /^\s/.test(line)) {
      // An indented line carries the list entry on.
      out[out.length - 1] = out[out.length - 1]!.replace(/<\/li>$/, ` ${inline(trimmed)}</li>`);
      continue;
    }
    if (list) flush();
    para.push(trimmed);
  }
  flush();
  return out.join('\n');
}

/** The newest version's heading ("Alfa 0.1.0 (21 de dezembro de 2026)"), to know when there is news. */
export function newestVersion(markdown: string): string {
  return /^##\s+(.+)$/m.exec(markdown)?.[1]?.trim() ?? '';
}
