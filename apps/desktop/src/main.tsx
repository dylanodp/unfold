import "./setup";

import { StrictMode } from "react";
import { createRoot } from "react-dom/client";

import { App } from "@unfold/app";
import "@unfold/app/index.css";

import { connectDesktop } from "./wiring";

connectDesktop();

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
