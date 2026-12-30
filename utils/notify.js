/**
 * OTP and notification adapters.
 *
 * SMS:  mock logger by default; MSG91 / Twilio adapters activate when env keys set.
 * Email: mock logger by default; Nodemailer SMTP adapter activates when env keys set.
 *
 * All adapters share the same async interface so swapping providers is
 * a configuration change, not a code change.
 */

const https = require('https');
const http = require('http');

// ---------------------------------------------------------------------------
// SMS
// ---------------------------------------------------------------------------

function isSMSConfigured() {
  const provider = (process.env.SMS_PROVIDER || 'mock').toLowerCase();
  if (provider === 'msg91') return Boolean(process.env.MSG91_AUTH_KEY);
  if (provider === 'twilio') {
    return Boolean(process.env.TWILIO_ACCOUNT_SID && process.env.TWILIO_AUTH_TOKEN);
  }
  return false;
}

/** Generate a 6-digit numeric OTP. */
function generateOTP() {
  return String(Math.floor(100000 + Math.random() * 900000));
}

/**
 * Send an OTP over SMS.
 * @param {string} phone - recipient phone number
 * @param {string} otp - the OTP code
 * @returns {Promise<{status: 'sent'|'failed'|'mock', provider: string, detail?: string}>}
 */
async function sendSMS(phone, message) {
  const provider = (process.env.SMS_PROVIDER || 'mock').toLowerCase();

  if (!isSMSConfigured() || provider === 'mock') {
    console.log(`[SMS MOCK] to=${phone}: ${message}`);
    return { status: 'mock', provider: 'mock' };
  }

  if (provider === 'msg91') {
    return sendViaMSG91(phone, message);
  }
  if (provider === 'twilio') {
    return sendViaTwilio(phone, message);
  }
  return { status: 'failed', provider, detail: 'Unknown SMS provider' };
}

async function sendViaMSG91(phone, message) {
  const authKey = process.env.MSG91_AUTH_KEY;
  const payload = JSON.stringify({
    template_id: process.env.MSG91_TEMPLATE_ID || '',
    short_url: '0',
    recipients: [{ mobiles: `91${phone.replace(/^\+?91/, '')}`, MESSAGE: message }],
  });

  return new Promise((resolve) => {
    const options = {
      hostname: 'api.msg91.com',
      path: '/api/v5/flow/',
      method: 'POST',
      headers: {
        authkey: authKey,
        'Content-Type': 'application/json',
        'Content-Length': Buffer.byteLength(payload),
      },
    };
    const req = https.request(options, (res) => {
      let data = '';
      res.on('data', (c) => (data += c));
      res.on('end', () => {
        if (res.statusCode >= 200 && res.statusCode < 300) {
          resolve({ status: 'sent', provider: 'msg91' });
        } else {
          resolve({ status: 'failed', provider: 'msg91', detail: data.substring(0, 300) });
        }
      });
    });
    req.on('error', (e) => resolve({ status: 'failed', provider: 'msg91', detail: e.message }));
    req.write(payload);
    req.end();
  });
}

async function sendViaTwilio(phone, message) {
  const sid = process.env.TWILIO_ACCOUNT_SID;
  const token = process.env.TWILIO_AUTH_TOKEN;
  const from = process.env.TWILIO_FROM_NUMBER;
  const body = new URLSearchParams({ To: phone, From: from, Body: message }).toString();
  const auth = Buffer.from(`${sid}:${token}`).toString('base64');

  return new Promise((resolve) => {
    const options = {
      hostname: 'api.twilio.com',
      path: `/2010-04-01/Accounts/${sid}/Messages.json`,
      method: 'POST',
      headers: {
        Authorization: `Basic ${auth}`,
        'Content-Type': 'application/x-www-form-urlencoded',
        'Content-Length': Buffer.byteLength(body),
      },
    };
    const req = https.request(options, (res) => {
      let data = '';
      res.on('data', (c) => (data += c));
      res.on('end', () => {
        if (res.statusCode >= 200 && res.statusCode < 300) {
          resolve({ status: 'sent', provider: 'twilio' });
        } else {
          resolve({ status: 'failed', provider: 'twilio', detail: data.substring(0, 300) });
        }
      });
    });
    req.on('error', (e) => resolve({ status: 'failed', provider: 'twilio', detail: e.message }));
    req.write(body);
    req.end();
  });
}

// ---------------------------------------------------------------------------
// Email
// ---------------------------------------------------------------------------

function isEmailConfigured() {
  return Boolean(process.env.SMTP_HOST && process.env.SMTP_USER && process.env.SMTP_PASS);
}

/**
 * Send an email. Uses nodemailer when SMTP env is set; mock logger otherwise.
 * nodemailer is required lazily so dev machines without it still work.
 */
async function sendEmail(to, subject, html) {
  if (!isEmailConfigured()) {
    console.log(`[EMAIL MOCK] to=${to} | subject=${subject}\n  body: ${html ? html.substring(0, 200) : ''}`);
    return { status: 'mock', provider: 'mock' };
  }

  try {
    const nodemailer = require('nodemailer');
    const transport = nodemailer.createTransport({
      host: process.env.SMTP_HOST,
      port: parseInt(process.env.SMTP_PORT || '587', 10),
      secure: process.env.SMTP_SECURE === 'true',
      auth: { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS },
    });

    await transport.sendMail({
      from: process.env.EMAIL_FROM || process.env.SMTP_USER,
      to,
      subject,
      html,
    });
    return { status: 'sent', provider: 'smtp' };
  } catch (err) {
    console.error('[EMAIL ERROR]', err.message);
    return { status: 'failed', provider: 'smtp', detail: err.message };
  }
}

module.exports = {
  generateOTP,
  sendSMS,
  sendEmail,
  isSMSConfigured,
  isEmailConfigured,
};
