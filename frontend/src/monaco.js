import { loader } from '@monaco-editor/react';
import * as monaco from 'monaco-editor';
import EditorWorker from 'monaco-editor/editor/editor.worker?worker';
import TypeScriptWorker from 'monaco-editor/language/typescript/ts.worker?worker';

window.MonacoEnvironment = {
  getWorker: (_, label) => (
    label === 'javascript' || label === 'typescript' ? new TypeScriptWorker() : new EditorWorker()
  ),
};

// Matches the colours in index.css.
monaco.editor.defineTheme('scriptorium', {
  base: 'vs-dark',
  inherit: true,
  rules: [
    { token: '', foreground: 'f3ebdf' },
    { token: 'comment', foreground: '978979' },
    { token: 'keyword', foreground: 'f0a35e' },
    { token: 'string', foreground: 'a9c98f' },
    { token: 'number', foreground: 'd9b3e0' },
    { token: 'type', foreground: '8fc7c0' },
    { token: 'delimiter', foreground: 'cfc2b2' },
  ],
  colors: {
    'editor.background': '#15110f',
    'editor.foreground': '#f3ebdf',
    'editorLineNumber.foreground': '#7d7064',
    'editorLineNumber.activeForeground': '#d8cab9',
    'editorCursor.foreground': '#e3953a',
    'editor.selectionBackground': '#e3953a44',
    'editor.inactiveSelectionBackground': '#e3953a22',
    'editor.lineHighlightBackground': '#1e1916',
    'editor.lineHighlightBorder': '#00000000',
    'editorIndentGuide.background1': '#2c2520',
    'editorIndentGuide.activeBackground1': '#4b4037',
    'editorBracketHighlight.foreground1': '#e8cf9a',
    'editorBracketHighlight.foreground2': '#d9b3e0',
    'editorBracketHighlight.foreground3': '#8fc7c0',
    'editorBracketHighlight.unexpectedBracket.foreground': '#f2a093',
    'editorWidget.background': '#1f1a17',
    'editorWidget.border': '#4b4037',
    'editorSuggestWidget.selectedBackground': '#4a3420',
    'editorSuggestWidget.highlightForeground': '#f2ab57',
    'editorSuggestWidget.focusHighlightForeground': '#f2ab57',
    'editor.placeholder.foreground': '#8d8073',
    'editorOverviewRuler.border': '#00000000',
    'scrollbarSlider.background': '#4b403788',
    'scrollbarSlider.hoverBackground': '#4b4037cc',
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
