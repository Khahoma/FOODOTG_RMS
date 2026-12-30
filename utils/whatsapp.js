/**
 * WhatsApp Business Cloud API adapter.
 *
 * Behavior:
 *  - If WHATSAPP_ACCESS_TOKEN and WHATSAPP_PHONE_NUMBER_ID are set in env,
 *    sends real messages via the WhatsApp Business Cloud API (Graph API).
 *  - Otherwise runs in dry-run mode: logs the payload to console and
 *    returns status 'dry_run' so callers can log it to whatsapp_logs.
 *
 * Also exports a template-rendering helper for {{placeholder}} substitution.
 */

const https = require('https');

const WA_API_VERSION = process.env.WHATSAPP_API_VERSION || 'v18.0';
const WA_PHONE_NUMBER_ID = process.env.WHATSAPP_PHONE_NUMBER_ID || '';
const WA_ACCESS_TOKEN = process.env.WHATSAPP_ACCESS_TOKEN || '';
const WA_API_BASE =
  process.env.WHATSAPP_API_BASE ||
  `https://graph.facebook.com/${WA_API_VERSION}/${WA_PHONE_NUMBER_ID}/messages`;

function isWhatsAppConfigured() {
  return Boolean(WA_PHONE_NUMBER_ID && WA_ACCESS_TOKEN);
}

/**
 * Render a template body with placeholders.
 * Placeholders use double curly braces, e.g. {{customer_name}}.
 * Unknown placeholders are left as-is so issues are visible.
 * @param {string} body - Template body with {{placeholders}}
 * @param {Object} vars - Key/value pairs to substitute
 * @returns {string}
 */
function renderTemplate(body, vars = {}) {
  if (!body) return '';
  return String(body).replace(/\{\{\s*([a-zA-Z0-9_]+)\s*\}\}/g, (match, key) => {
    return Object.prototype.hasOwnProperty.call(vars, key) && vars[key] != null
      ? String(vars[key])
      : match;
  });
}

/**
 * Send a WhatsApp text message.
 * @param {string} to - Recipient phone in international format, e.g. '919876543210'
 * @param {string} message - Rendered message body
 * @param {Object} [meta] - Extra context for logging (customerId, templateId)
 * @returns {Promise<{status: 'sent'|'failed'|'dry_run', payload: Object, error?: string}>}
 */
function sendWhatsAppMessage(to, message, meta = {}) {
  const payload = {
    to,
    message,
    meta,
    timestamp: new Date().toISOString(),
  };

  // Dry-run mode: keys not configured
  if (!isWhatsAppConfigured()) {
    console.log(
      `[WHATSAPP DRY-RUN] to=${to} | customer=${meta.customerId || '-'} | template=${meta.templateId || '-'}\n` +
        `  message: ${message}`
    );
    return Promise.resolve({ status: 'dry_run', payload });
  }

  return new Promise((resolve) => {
    const body = JSON.stringify({
      messaging_product: 'whatsapp',
      to,
      type: 'text',
      text: { preview_url: true, body: message },
    });

    const url = new URL(WA_API_BASE);
    const options = {
      hostname: url.hostname,
      path: url.pathname + url.search,
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${WA_ACCESS_TOKEN}`,
        'Content-Length': Buffer.byteLength(body),
      },
    };

    const req = https.request(options, (res) => {
      let data = '';
      res.on('data', (chunk) => (data += chunk));
      res.on('end', () => {
        if (res.statusCode >= 200 && res.statusCode < 300) {
          resolve({ status: 'sent', payload: { ...payload, response: safeParse(data) } });
        } else {
          resolve({
            status: 'failed',
            payload,
            error: `HTTP ${res.statusCode}: ${data.substring(0, 500)}`,
          });
        }
      });
    });

    req.on('error', (err) => {
      resolve({ status: 'failed', payload, error: err.message });
    });

    req.setTimeout(15000, () => {
      req.destroy(new Error('Request timeout'));
    });

    req.write(body);
    req.end();
  });
}

function safeParse(str) {
  try {
    return JSON.parse(str);
  } catch (e) {
    return str;
  }
}

module.exports = {
  isWhatsAppConfigured,
  renderTemplate,
  sendWhatsAppMessage,
};
