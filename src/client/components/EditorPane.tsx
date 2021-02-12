import * as React from 'react';
import { CollaboratorPresence, CursorRange } from '../../shared/types';
import { offsetToLineColumn, selectionLabel } from '../../shared/cursor';

export interface EditorPaneProps {
  content: string;
  localCursor: CursorRange | null;
  peers: CollaboratorPresence[];
  readOnly?: boolean;
  onChange: (nextContent: string, nextCursor: CursorRange | null) => void;
  onCursorChange: (cursor: CursorRange | null) => void;
}

export const EditorPane: React.FC<EditorPaneProps> = ({
  content,
  localCursor,
  peers,
  readOnly = false,
  onChange,
  onCursorChange,
}) => {
  const lineCount = Math.max(1, content.split('\n').length);

  const reportCursor = (target: HTMLTextAreaElement) => {
    const start = target.selectionStart || 0;
    const end = target.selectionEnd || 0;
    onCursorChange({ anchor: start, head: end });
  };

  const handleChange = (event: React.ChangeEvent<HTMLTextAreaElement>) => {
    const target = event.target;
    const nextCursor: CursorRange = {
      anchor: target.selectionStart || 0,
      head: target.selectionEnd || 0,
    };
    onChange(target.value, nextCursor);
  };

  const activePeers = peers.filter((p) => p.cursor !== null);

  return (
    <section className="cm-pane cm-editor-pane" aria-label="Markdown editor">
      <div className="cm-pane-bar">
        <span className="cm-pane-heading">Markdown Source</span>
        <span className="cm-pane-meta">
          {`${lineCount} lines · ${selectionLabel(content, localCursor)}`}
        </span>
      </div>

      {activePeers.length > 0 && (
        <div className="cm-remote-carets" aria-label="Collaborator cursor positions">
          {activePeers.map((peer) => {
            const pos = offsetToLineColumn(content, peer.cursor ? peer.cursor.head : 0);
            return (
              <span key={peer.clientId} className="cm-caret-chip">
                <span
                  className="cm-peer-dot"
                  style={{ backgroundColor: peer.color }}
                  aria-hidden="true"
                />
                {`${peer.name} @ L${pos.line}:C${pos.column}`}
              </span>
            );
          })}
        </div>
      )}

      <div className="cm-editor-surface">
        <div className="cm-gutter" aria-hidden="true">
          {Array.from({ length: lineCount }, (_, idx) => (
            <div key={idx} className="cm-gutter-line">
              {idx + 1}
            </div>
          ))}
        </div>
        <label htmlFor="cm-markdown-textarea" className="visually-hidden">
          RFC Markdown content
        </label>
        <textarea
          id="cm-markdown-textarea"
          className="cm-textarea"
          value={content}
          readOnly={readOnly}
          spellCheck={false}
          onChange={handleChange}
          onSelect={(e) => reportCursor(e.currentTarget)}
          onKeyUp={(e) => reportCursor(e.currentTarget)}
          onClick={(e) => reportCursor(e.currentTarget)}
        />
      </div>
    </section>
  );
};
