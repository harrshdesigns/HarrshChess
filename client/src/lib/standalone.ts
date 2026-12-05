/** True in the website build: there is no LAN server behind the page, only static files. */
export const STANDALONE = import.meta.env?.VITE_STANDALONE === '1';
