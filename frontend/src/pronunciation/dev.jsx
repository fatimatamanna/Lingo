import React from "react";
import { createRoot } from "react-dom/client";
import PronunciationPractice from "./PronunciationPractice";
import "../index.css";
import "./pronunciation.css";

createRoot(
    document.getElementById("root")
).render(<PronunciationPractice />);