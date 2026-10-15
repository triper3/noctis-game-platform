import React, { lazy, Suspense, useEffect, useState } from "react";
import ReactDOM from "react-dom/client";
import App from "./App";
import "./styles.css";

const TempleGame = lazy(() => import("./temple/TempleGame"));
const ForestLanding = lazy(() => import("./forest/ForestLanding"));
const FrontierLanding = lazy(() => import("./frontier/FrontierLanding"));
function Root() {
  const [hash, setHash] = useState(window.location.hash);
  useEffect(() => {
    const update = () => setHash(window.location.hash);
    window.addEventListener("hashchange", update);
    return () => window.removeEventListener("hashchange", update);
  }, []);
  if (hash === "#/games/forest-letters") return <Suspense fallback={<div className="game-loading" role="status">正在展开林间来信…</div>}><ForestLanding /></Suspense>;
  if (hash === "#/games/frontier-era") return <Suspense fallback={<div className="game-loading" role="status">正在展开边境纪元…</div>}><FrontierLanding /></Suspense>;
  return hash === "#/play/stellar-echo" ? (
    <Suspense
      fallback={
        <div className="game-loading" role="status">
          正在唤醒古庙…
        </div>
      }
    >
      <TempleGame />
    </Suspense>
  ) : (
    <App />
  );
}

ReactDOM.createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <Root />
  </React.StrictMode>,
);
