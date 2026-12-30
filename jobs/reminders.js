/**
 * WhatsApp reminder jobs.
 *
 * node-cron schedules (Asia/Kolkata timezone) fire at configurable times
 * (default 11:30 lunch, 18:30 dinner). For each active template scheduled
 * at that time, every opted-in customer gets the rendered template body,
 * and each attempt is logged to whatsapp_logs.
 */

const cron = require('node-cron');
const { mGet, mAll, mRun } = require('../middleware/db');
const { sendWhatsAppMessage, renderTemplate } = require('../utils/whatsapp');

const TIMEZONE = process.env.REMINDER_TIMEZONE || 'Asia/Kolkata';
const LUNCH_TIME = process.env.LUNCH_REMINDER_TIME || '11:30';
const DINNER_TIME = process.env.DINNER_REMINDER_TIME || '18:30';

function cronExpr(hhmm) {
  const [h, m] = String(hhmm).split(':').map((v) => parseInt(v, 10));
  if (Number.isNaN(h) || Number.isNaN(m)) return null;
  return `${m} ${h} * * *`;
}

/** Normalize phone to international format for WhatsApp Cloud API. */
function normalizePhone(phone) {
  if (!phone) return null;
  const digits = String(phone).replace(/\D/g, '');
  if (digits.length === 10) return `91${digits}`; // assume India
  if (digits.length === 12 && digits.startsWith('91')) return digits;
  return digits.length >= 10 ? digits : null;
}

/**
 * Send a template to every opted-in, active customer.
 * Called by cron jobs; each attempt writes a whatsapp_logs row.
 */
async function runTemplateCampaign(templateId) {
  const template = await mGet(`SELECT * FROM whatsapp_templates WHERE id = ? AND is_active = 1`, [templateId]);
  if (!template) return { sent: 0, failed: 0, dry: 0 };

  const customers = await mAll(
    `SELECT id, name, phone FROM customers WHERE whatsapp_opt_in = 1 AND is_active = 1 AND phone IS NOT NULL`
  );

  const tally = { sent: 0, failed: 0, dry: 0 };

  for (const customer of customers) {
    const to = normalizePhone(customer.phone);
    if (!to) {
      await mRun(
        `INSERT INTO whatsapp_logs (customer_id, template_id, payload, status, error_message) VALUES (?, ?, ?, 'failed', 'invalid phone')`,
        [customer.id, template.id, JSON.stringify({ phone: customer.phone })]
      );
      tally.failed++;
      continue;
    }

    const message = renderTemplate(template.body, {
      customer_name: customer.name,
      restaurant_name: 'FoodOTG',
      order_link: `${process.env.FRONTEND_URL || 'http://localhost:3001'}/customer`,
    });

    const result = await sendWhatsAppMessage(to, message, {
      customerId: customer.id,
      templateId: template.id,
    });

    await mRun(
      `INSERT INTO whatsapp_logs (customer_id, template_id, payload, status, error_message) VALUES (?, ?, ?, ?, ?)`,
      [customer.id, template.id, JSON.stringify(result.payload), result.status, result.error || null]
    );

    tally[result.status === 'sent' ? 'sent' : result.status === 'failed' ? 'failed' : 'dry']++;
  }

  console.log(
    `[REMINDER] template "${template.name}": ${tally.sent} sent, ${tally.failed} failed, ${tally.dry} dry-run`
  );
  return tally;
}

/**
 * Register cron schedules. One job per trigger_time found in active
 * templates, plus the two defaults. Re-registering after template edits
 * requires a restart (documented behavior).
 */
function registerReminderJobs() {
  const times = new Set([LUNCH_TIME, DINNER_TIME]);

  // Add any custom template trigger times
  mAll(`SELECT DISTINCT trigger_time FROM whatsapp_templates WHERE is_active = 1 AND trigger_time IS NOT NULL`)
    .then((rows) => {
      rows.forEach((r) => {
        if (r.trigger_time) times.add(r.trigger_time);
      });
    })
    .catch((err) => console.error('[REMINDER] failed to load trigger times:', err.message));

  times.forEach((time) => {
    const expr = cronExpr(time);
    if (!expr) {
      console.warn(`[REMINDER] invalid trigger time skipped: ${time}`);
      return;
    }

    cron.schedule(
      expr,
      async () => {
        try {
          const templates = await mAll(
            `SELECT id, name FROM whatsapp_templates WHERE is_active = 1 AND (trigger_time = ? OR trigger_time IS NULL)`,
            [time]
          );
          // Templates with an explicit matching trigger_time fire; templates with
          // no trigger_time fire at both default windows.
          const explicit = templates.filter((t) => t.name);
          for (const t of templates) {
            await runTemplateCampaign(t.id);
          }
        } catch (err) {
          console.error('[REMINDER] campaign error:', err.message);
        }
      },
      { timezone: TIMEZONE }
    );

    console.log(`[REMINDER] scheduled: ${time} (${TIMEZONE}) -> cron "${expr}"`);
  });

  console.log(`[REMINDER] WhatsApp reminder jobs registered (lunch ${LUNCH_TIME}, dinner ${DINNER_TIME}, tz ${TIMEZONE})`);
}

module.exports = { registerReminderJobs, runTemplateCampaign };
