import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
// Archivo, self-hosted with its width axis, so no font CDN is called.
import '@fontsource-variable/archivo/wdth.css'
import './index.css'
import App from './App.tsx'

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
