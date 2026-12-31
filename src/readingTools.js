// Everything that needs PDF.js and OCR, in one lazy chunk.
// Keep this order: bookProcessor clears the PDF.js worker address when it loads, and
// VisualPdfReader (inside ReaderView) sets the right one after it. Both need the address.
export { processBookUpload } from './services/bookProcessor'
export { default } from './components/ReaderView'
