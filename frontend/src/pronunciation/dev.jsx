import { createRoot } from "react-dom/client";
import SpeechPage from "../speech/SpeechPage";
import "../index.css";
import "./pronunciation.css";

createRoot(
    document.getElementById("root")
).render(<SpeechPage pronunciation />);