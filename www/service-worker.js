/* Root entry for the MAWRID service worker (scope "/").
 * All logic lives in /pwa/service-worker.js. Keep this file at the web root permanently:
 * it lets the worker control the whole site without special server headers,
 * and it stays the same registration when the real app replaces the waiting page. */
importScripts('/pwa/service-worker.js');
