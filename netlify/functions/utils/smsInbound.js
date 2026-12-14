/**
 * Reads SMS sent to Penny's forwarding link by an SMS-forwarder app.
 *
 * Forwarder apps differ in what they send, so this accepts:
 * - JSON:   { "from": "...", "text": "...", "receivedStamp": 1734150000000 }
 *           (also sender / address / phone / number and message / body / msg /
 *           content / sms, and timestamp / time / date / sentStamp), a list of
 *           those, or { "messages": [ ... ] }
 * - form data with the same field names
 * - plain text: the message itself, optionally with "From: <sender>" on a line
 * - the sender can also be given in the link itself: ...?from=MBL
 */

const SENDER_KEYS = ['from', 'sender', 'address', 'phone', 'number', 'originatingaddress', 'source', 'title'];
const TEXT_KEYS = ['text', 'message', 'body', 'msg', 'content', 'sms', 'smstext', 'messagebody'];
const TIME_KEYS = ['receivedstamp', 'timestamp', 'time', 'date', 'sentstamp', 'received', 'receivedat', 'sentat'];

function pick(obj, keys) {
  const lower = Object.fromEntries(Object.entries(obj || {}).map(([k, v]) => [k.toLowerCase().replace(/[_-]/g, ''), v]));
  for (const k of keys) {
    const v = lower[k];
    if (v !== undefined && v !== null && String(v).trim() !== '') return v;
  }
  return undefined;
}

function toTimestamp(v) {
  if (v === undefined || v === null || v === '') return null;
  if (typeof v === 'number' || /^\d{10,13}$/.test(String(v).trim())) {
    const n = Number(v);
    return n < 1e12 ? n * 1000 : n; // seconds or milliseconds
  }
  const d = new Date(String(v));
  return isNaN(d.getTime()) ? null : d.getTime();
}

function fromObject(obj, fallbackSender) {
  const text = pick(obj, TEXT_KEYS);
  if (!text) return null;
  return {
    sender: String(pick(obj, SENDER_KEYS) || fallbackSender || '').trim().slice(0, 60),
    body: String(text).slice(0, 2000),
    date: toTimestamp(pick(obj, TIME_KEYS)) || Date.now()
  };
}

function fromPlainText(raw, fallbackSender) {
  let text = String(raw || '').trim();
  if (!text) return null;
  let sender = fallbackSender || '';
  // "From: MBL_ALERT" / "Sender: eSewa" on its own line
  const m = text.match(/^(?:from|sender)\s*[:\-]\s*(.+)$/im);
  if (m) {
    sender = sender || m[1].trim();
    text = text.replace(m[0], '').trim();
  }
  // Strip common labels some apps add
  text = text.replace(/^(?:message|text|sms|body)\s*[:\-]\s*/i, '').trim();
  return text ? { sender: sender.slice(0, 60), body: text.slice(0, 2000), date: Date.now() } : null;
}

/**
 * @param {string|null} rawBody   request body as received
 * @param {string} contentType    Content-Type header
 * @param {Object} query          query string parameters
 * @returns {Array<{sender, body, date}>}
 */
export function parseInboundPayload(rawBody, contentType = '', query = {}) {
  const fallbackSender = pick(query, SENDER_KEYS);
  const out = [];
  const add = (item) => { if (item) out.push(item); };

  // GET-style: everything in the query string
  if (!rawBody && pick(query, TEXT_KEYS)) {
    add(fromObject(query, fallbackSender));
    return out;
  }
  if (!rawBody) return out;

  const ct = String(contentType || '').toLowerCase();
  const trimmed = String(rawBody).trim();

  // JSON (by header, or because it looks like JSON)
  if (ct.includes('json') || /^[[{]/.test(trimmed)) {
    try {
      const data = JSON.parse(trimmed);
      const list = Array.isArray(data) ? data : Array.isArray(data?.messages) ? data.messages : [data];
      for (const item of list.slice(0, 50)) {
        if (typeof item === 'string') add(fromPlainText(item, fallbackSender));
        else add(fromObject(item, fallbackSender));
      }
      return out;
    } catch {
      // not valid JSON: fall through to the other formats
    }
  }

  if (ct.includes('x-www-form-urlencoded') || (/^[\w.-]+=/.test(trimmed) && trimmed.includes('='))) {
    const params = Object.fromEntries(new URLSearchParams(trimmed));
    const item = fromObject(params, fallbackSender);
    if (item) { add(item); return out; }
  }

  add(fromPlainText(trimmed, fallbackSender));
  return out;
}

/** YYYY-MM-DD for a timestamp in the given IANA timezone (defaults to Asia/Kathmandu). */
export function localDateIn(ts, timeZone) {
  const d = new Date(ts || Date.now());
  for (const tz of [timeZone, 'Asia/Kathmandu']) {
    try {
      if (!tz) continue;
      return new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit' }).format(d);
    } catch {
      // invalid timezone: try the next one
    }
  }
  return d.toISOString().split('T')[0];
}
