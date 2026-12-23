import { loader } from '@monaco-editor/react';
import * as monaco from 'monaco-editor';
import EditorWorker from 'monaco-editor/editor/editor.worker?worker';
import TypeScriptWorker from 'monaco-editor/language/typescript/ts.worker?worker';

window.MonacoEnvironment = {
  getWorker: (_, label) => (
    label === 'javascript' || label === 'typescript' ? new TypeScriptWorker() : new EditorWorker()
  ),
};

// Matches the room colours in index.css.
monaco.editor.defineTheme('scriptorium', {
  base: 'vs-dark',
  inherit: true,
  rules: [
    { token: '', foreground: 'ededed' },
    { token: 'comment', foreground: '949494' },
    { token: 'keyword', foreground: 'f0a35e' },
    { token: 'string', foreground: 'a9c98f' },
    { token: 'number', foreground: 'd9b3e0' },
    { token: 'type', foreground: '8fc7c0' },
    { token: 'delimiter', foreground: 'c4c4c4' },
  ],
  colors: {
    'editor.background': '#181818',
    'editor.foreground': '#ededed',
    'editorLineNumber.foreground': '#7a7a7a',
    'editorLineNumber.activeForeground': '#d4d4d4',
    'editorCursor.foreground': '#e3953a',
    'editor.selectionBackground': '#e3953a44',
    'editor.inactiveSelectionBackground': '#e3953a22',
    'editor.lineHighlightBackground': '#202020',
    'editor.lineHighlightBorder': '#00000000',
    'editorIndentGuide.background1': '#2a2a2a',
    'editorIndentGuide.activeBackground1': '#4a4a4a',
    'editorBracketHighlight.foreground1': '#e8cf9a',
    'editorBracketHighlight.foreground2': '#d9b3e0',
    'editorBracketHighlight.foreground3': '#8fc7c0',
    'editorBracketHighlight.unexpectedBracket.foreground': '#f2a093',
    'editorWidget.background': '#202020',
    'editorWidget.border': '#454545',
    'editorSuggestWidget.selectedBackground': '#3d2f20',
    'editorSuggestWidget.highlightForeground': '#f2ab57',
    'editorSuggestWidget.focusHighlightForeground': '#f2ab57',
    'editor.placeholder.foreground': '#8f8f8f',
    'editorOverviewRuler.border': '#00000000',
    'scrollbarSlider.background': '#4a4a4a88',
    'scrollbarSlider.hoverBackground': '#4a4a4acc',
    'scrollbar.shadow': '#00000000',
    focusBorder: '#e3953a',
  },
});

// The editor doesn't know Node's types, so it would flag valid code such as
// require(). Type errors are reported when the program is run instead.
for (const defaults of [monaco.typescript.javascriptDefaults, monaco.typescript.typescriptDefaults]) {
  defaults.setDiagnosticsOptions({ noSemanticValidation: true, noSyntaxValidation: false });
}

// Monaco measures characters once, so measure again when the code font arrives.
document.fonts.load("14px 'JetBrains Mono'").then(() => monaco.editor.remeasureFonts());

// Use the installed Monaco instead of downloading another copy from a CDN.
loader.config({ monaco });

export default monaco;
