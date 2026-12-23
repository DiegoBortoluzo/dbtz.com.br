import { createRoot } from 'react-dom/client'
import App from './App.jsx'
import { iniciarOffline } from './comum/offline.js'
import './estilo.css'

iniciarOffline()
createRoot(document.getElementById('app')).render(<App />)
