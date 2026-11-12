import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { App } from "./App.tsx";
import { ConsoleRoot } from "./console/Console.tsx";
import "./styles.css";

createRoot(document.getElementById("root")!).render(<StrictMode><ConsoleRoot><App /></ConsoleRoot></StrictMode>);
