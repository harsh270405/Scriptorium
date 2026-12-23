import { loader } from '@monaco-editor/react';
import * as monaco from 'monaco-editor';
import EditorWorker from 'monaco-editor/editor/editor.worker?worker';
import TypeScriptWorker from 'monaco-editor/language/typescript/ts.worker?worker';

window.MonacoEnvironment = {
  getWorker: (_, label) => (
    label === 'javascript' || label === 'typescript' ? new TypeScriptWorker() : new EditorWorker()
  ),
};

// Use the installed Monaco instead of downloading another copy from a CDN.
loader.config({ monaco });

export default monaco;
