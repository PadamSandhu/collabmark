import marked from 'marked';
import DOMPurify from 'dompurify';

export interface HeadingItem {
  level: number;
  text: string;
  id: string;
}

export interface RenderedMarkdown {
  html: string;
  headings: HeadingItem[];
  wordCount: number;
  readingMinutes: number;
}

function slugifyHeading(text: string): string {
  return text
    .toLowerCase()
    .trim()
    .replace(/<[^>]+>/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

export function sanitizeHtml(rawHtml: string): string {
  if (typeof DOMPurify === 'function' || (DOMPurify && DOMPurify.isSupported)) {
    const purifier: any = DOMPurify;
    if (typeof purifier.sanitize === 'function' && purifier.isSupported) {
      return purifier.sanitize(rawHtml);
    }
  }

  return rawHtml
    .replace(/<script\b[^<]*(?:(?!<\/script>)<[^<]*)*<\/script>/gi, '')
    .replace(/<(iframe|object|embed|style|link|meta)\b[^>]*>[\s\S]*?<\/\1>/gi, '')
    .replace(/<(iframe|object|embed|style|link|meta)\b[^>]*\/?>/gi, '')
    .replace(/\son[a-z]+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, '')
    .replace(/(href|src)\s*=\s*(["'])\s*javascript:[^"']*\2/gi, '$1="#"');
}

export function extractHeadings(markdown: string): HeadingItem[] {
  const headings: HeadingItem[] = [];
  const lines = markdown.split('\n');
  let inFence = false;

  for (const line of lines) {
    if (/^\s*```/.test(line)) {
      inFence = !inFence;
      continue;
    }
    if (inFence) {
      continue;
    }
    const match = /^(#{1,6})\s+(.+?)\s*#*$/.exec(line);
    if (match) {
      const level = match[1].length;
      const text = match[2].trim();
      headings.push({
        level,
        text,
        id: slugifyHeading(text),
      });
    }
  }

  return headings;
}

export function countWords(markdown: string): number {
  const stripped = markdown
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/[#*_`>\-\[\]()]/g, ' ')
    .trim();
  if (!stripped) {
    return 0;
  }
  return stripped.split(/\s+/).length;
}

export function renderMarkdown(markdown: string): RenderedMarkdown {
  const source = markdown || '';
  const rawHtml = marked(source, {
    gfm: true,
    breaks: false,
    headerIds: true,
  });
  const html = sanitizeHtml(rawHtml);
  const headings = extractHeadings(source);
  const wordCount = countWords(source);
  const readingMinutes = Math.max(1, Math.ceil(wordCount / 220));

  return {
    html,
    headings,
    wordCount,
    readingMinutes,
  };
}
