import React from "react";
import ReactDOM from "react-dom/client";
// S0: the spike harness replaces the welcome screen. Restore App after M0.
import SpikeApp from "./s0/SpikeApp";

ReactDOM.createRoot(document.getElementById("root") as HTMLElement).render(
  <React.StrictMode>
    <SpikeApp />
  </React.StrictMode>,
);
