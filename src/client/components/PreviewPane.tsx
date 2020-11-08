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
          {rendered.wordCount} words · {rendered.readingMinutes} min read
        </span>
      </div>

      <article
        className="cm-markdown-body"
        dangerouslySetInnerHTML={{ __html: rendered.html }}
      />
    </section>
  );
};
