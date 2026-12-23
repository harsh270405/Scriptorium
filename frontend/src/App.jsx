import { lazy, Suspense } from 'react';
import { BrowserRouter, Routes, Route } from 'react-router-dom';
import Home from './Home';

// The code editor is large, so the home page does not wait for it.
const loadEditorRoom = () => import('./EditorRoom');
const EditorRoom = lazy(loadEditorRoom);

function App() {
  return (
    <BrowserRouter>
      <Suspense fallback={<main className="room-message"><p>Opening room...</p></main>}>
        <Routes>
          <Route path="/" element={<Home loadRoom={loadEditorRoom} />} />
          <Route path="*" element={<EditorRoom />} />
        </Routes>
      </Suspense>
    </BrowserRouter>
  );
}

export default App;
