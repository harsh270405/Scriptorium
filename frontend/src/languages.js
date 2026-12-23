// Keep in step with collaboration/editor/rooms.py and execution/runner/languages.py.
// Each id is also Monaco's name for the language, and each file is a starter
// program in starters/.
export const LANGUAGES = {
  cpp: { name: 'C++', version: '23', file: 'main.cpp' },
  c: { name: 'C', version: '17', file: 'main.c' },
  java: { name: 'Java', version: '17', file: 'Main.java' },
  python: { name: 'Python', version: '3.11', file: 'script.py' },
  javascript: { name: 'JavaScript', version: 'Node 24', file: 'main.js' },
  typescript: { name: 'TypeScript', version: 'Node 24', file: 'main.ts' },
  go: { name: 'Go', version: '1.26', file: 'main.go' },
  rust: { name: 'Rust', version: '2021 edition', file: 'main.rs' },
  csharp: { name: 'C#', version: '.NET 10', file: 'main.cs' },
};
