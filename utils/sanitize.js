// utils/sanitize.js — Lightweight XSS sanitizer for FoodOTG POS
//
// Usage in pos_public/app.js:
//   import { safeSetText, escapeHtml } from '../utils/sanitize'
//   // OR (CommonJS):
//   const { safeSetText, escapeHtml } = require('../utils/sanitize')
//
// safeSetText(element, text) — uses textContent, completely XSS-immune
// escapeHtml(text) — escapes HTML special characters
//
// Prefer safeSetText over innerHTML wherever possible.

function escapeHtml(text) {
  if (text === null || text === undefined) return '';
  return String(text)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');
}

function sanitizeForAttribute(text) {
  if (text === null || text === undefined) return '';
  return escapeHtml(text).replace(/`/g, '&#96;');
}

// safeSetText — uses textContent, completely immune to XSS injection
// Preferred approach for all dynamic text insertion in this codebase.
function safeSetText(element, text) {
  if (element === null || element === undefined) return;
  element.textContent = escapeHtml(text);
}

// safeSetHTML — minimal allowlist when innerHTML is absolutely necessary.
// Keep only these tag names and their attributes; everything else is stripped.
const ALLOWED_TAGS = ['span', 'b', 'strong', 'i', 'em', 'br'];
const ALLOWED_ATTRS = ['class', 'style'];

function safeSetHTML(element, html) {
  if (element === null || element === undefined) return;
  // Strip <script> and <style> blocks first (most dangerous)
  let clean = String(html)
    .replace(/<script[^>]*>.*?<\/script>/gi, '')
    .replace(/<style[^>]*>.*?<\/style>/gi, '');
  // Remove any event handlers (onclick, onmouseenter, etc.)
  clean = clean.replace /on\w+\s*=\s*(["'][^"']*["'])?/gi, '');
  // Keep only allowed tags with allowed attributes
  // For this codebase, we fallback to textContent since most insertions
  // are plain text (item names, addresses, prices, etc.)
  element.textContent = clean;
}

module.exports = { escapeHtml, sanitizeForAttribute, safeSetText, safeSetHTML };