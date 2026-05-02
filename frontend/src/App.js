import { useCallback, useEffect } from "react";
import "@/App.css";
import { BrowserRouter, Routes, Route } from "react-router-dom";
import axios from "axios";

const BACKEND_URL = process.env.REACT_APP_BACKEND_URL;
const API = `${BACKEND_URL}/api`;
const isDev = process.env.NODE_ENV !== "production";

const Home = () => {
  const helloWorldApi = useCallback(async () => {
    try {
      const response = await axios.get(`${API}/`);
      if (isDev) {
        // eslint-disable-next-line no-console
        console.log(response.data.message);
      }
    } catch (e) {
      if (isDev) {
        // eslint-disable-next-line no-console
        console.error(e, `errored out requesting / api`);
      }
    }
  }, []);

  useEffect(() => {
    helloWorldApi();
  }, [helloWorldApi]);

  return (
    <div>
      <header className="App-header">
        <a
          className="App-link"
          href="https://emergent.sh"
          target="_blank"
          rel="noopener noreferrer"
        >
          <img alt="emergent" src="https://avatars.githubusercontent.com/in/1201222?s=120&u=2686cf91179bbafbc7a71bfbc43004cf9ae1acea&v=4" />
        </a>
        <p className="mt-5">Building something incredible ~!</p>
      </header>
    </div>
  );
};

function App() {
  return (
    <div className="App">
      <BrowserRouter>
        <Routes>
          <Route path="/" element={<Home />}>
            <Route index element={<Home />} />
          </Route>
        </Routes>
      </BrowserRouter>
    </div>
  );
}

export default App;
