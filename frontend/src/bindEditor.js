import { MonacoBinding } from 'y-monaco';
import * as Y from 'yjs';
import monaco from './monaco';

/**
 * Connects an editor to the shared text and shows everyone's cursors.
 *
 * y-monaco writes other people's edits into the editor in a way that Monaco's
 * own undo doesn't know about. Undo then changes the wrong text, for everyone.
 * So undo comes from Yjs here, which knows who typed what. y-monaco also drops
 * all but one of your cursors when someone else types, so they are put back.
 *
 * Everything is removed again when the editor disposes of its model.
 */
export function bindEditor(editor, text, presence) {
  const { doc } = text;
  const model = editor.getModel();
  const binding = new MonacoBinding(text, model, new Set([editor]), presence);
  // Yjs positions count characters, so every client needs the same line
  // endings. Monaco would otherwise use CRLF on Windows.
  model.setEOL(monaco.editor.EndOfLineSequence.LF);

  // Cursors are saved as places in the shared text, so they move along with it.
  const toPlace = (position) => Y.createRelativePositionFromTypeIndex(text, model.getOffsetAt(position));
  const toPosition = (place) => (
    model.getPositionAt(Y.createAbsolutePositionFromRelativePosition(place, doc)?.index ?? 0)
  );
  const saveCursors = () => editor.getSelections().map((selection) => (
    [toPlace(selection.getSelectionStart()), toPlace(selection.getPosition())]
  ));
  const restoreCursors = (cursors) => editor.setSelections(cursors.map(([start, end]) => (
    monaco.Selection.fromPositions(toPosition(start), toPosition(end))
  )));

  let cursorsBefore = [];
  const beforeChange = () => { cursorsBefore = saveCursors(); };
  const afterChange = (_, transaction) => {
    if (transaction.origin !== binding) restoreCursors(cursorsBefore);
  };
  doc.on('beforeAllTransactions', beforeChange);
  text.observe(afterChange);

  const history = new Y.UndoManager(text, { trackedOrigins: new Set([binding]) });
  history.on('stack-item-added', ({ stackItem }) => {
    if (!stackItem.meta.has('cursors')) stackItem.meta.set('cursors', saveCursors());
  });
  history.on('stack-item-popped', ({ stackItem }) => {
    restoreCursors(stackItem.meta.get('cursors'));
    editor.revealPositionInCenterIfOutsideViewport(editor.getPosition());
  });
  // The keyboard shortcuts, the command palette and touch keyboards all use these.
  model.undo = () => { history.undo(); };
  model.redo = () => { history.redo(); };

  model.onWillDispose(() => {
    doc.off('beforeAllTransactions', beforeChange);
    text.unobserve(afterChange);
    history.destroy();
  });
}
