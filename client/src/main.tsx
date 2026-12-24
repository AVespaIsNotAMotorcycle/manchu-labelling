import "@fontsource/gentium-plus/400.css";
import "@fontsource/gentium-plus/700.css";
import "@fontsource/noto-sans-mongolian";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";

import { App } from "./App.tsx";
import "./styles.css";

createRoot(document.getElementById("root") as HTMLElement).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
