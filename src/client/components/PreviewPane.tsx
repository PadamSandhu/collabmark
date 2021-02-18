import * as React from 'react';
import { renderMarkdown } from '../../server/markdown';

export interface PreviewPaneProps {
  content: string;
}

export const PreviewPane: React.FC<PreviewPaneProps> = ({ content }) => {
  const rendered = React.useMemo(() => renderMarkdown(content), [content]);

  return (
    <section className="cm-pane cm-preview-pane" aria-label="Rendered RFC preview">
      <div className="cm-pane-bar">
        <span className="cm-pane-heading">Rendered Preview</span>
        <span className="cm-pane-meta">
          {`${rendered.wordCount} words · ${rendered.readingMinutes} min read`}
        </span>
      </div>

      {rendered.headings.length > 0 && (
        <nav className="cm-toc" aria-label="Document outline">
          {rendered.headings.slice(0, 8).map((heading, idx) => (
            <a
              key={`${heading.id}-${idx}`}
              href={`#${heading.id}`}
              className="cm-toc-link"
              data-level={heading.level}
            >
              {heading.text}
            </a>
          ))}
        </nav>
      )}

      <article
        className="cm-markdown-body"
        dangerouslySetInnerHTML={{ __html: rendered.html }}
      />
    </section>
  );
};
