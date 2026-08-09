import { BrowserRouter, Routes, Route } from 'react-router-dom';
import Home from './Home';
import EditorRoom from './EditorRoom';

function App() {
  return (
    <BrowserRouter>
      <Routes>
        <Route path="/" element={<Home />} />
        <Route path="/:roomId" element={<EditorRoom />} />
      </Routes>
    </BrowserRouter>
  );
}

export default App;
