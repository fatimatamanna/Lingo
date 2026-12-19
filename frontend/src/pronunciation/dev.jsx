import { createRoot } from 'react-dom/client'
import App from '../App.jsx'
import SpeechPage from '../speech/SpeechPage.jsx'
import '../index.css'
import './pronunciation.css'

createRoot(document.getElementById('root')).render(<App><SpeechPage pronunciation /></App>)
