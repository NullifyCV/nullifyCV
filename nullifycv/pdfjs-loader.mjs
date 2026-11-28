import * as pdfjsLib from './vendor/pdfjs-6.5.438/pdf.min.mjs';

// Keep the existing application entry points compatible with the module build.
window.pdfjsLib = pdfjsLib;
pdfjsLib.GlobalWorkerOptions.workerSrc = '/vendor/pdfjs-6.5.438/pdf.worker.min.mjs';
