// רשימת המורשים להתחברות ליוטיוב (YT_ALLOWED_EMAILS) וחילוץ אימייל מ-id_token.
// רשימה ריקה = אין אישור לאף אחד. ההשוואה לא תלוית רישיות.
function parseAllowed(raw) {
  return String(raw == null ? '' : raw)
    .split(/[,;\n]+/)
    .map(function (s) { return s.trim().toLowerCase(); })
    .filter(Boolean);
}
function isAllowed(email, raw) {
  const list = Array.isArray(raw) ? raw.map(function (s) { return String(s).trim().toLowerCase(); }).filter(Boolean) : parseAllowed(raw);
  if (!list.length) return false;
  const e = String(email || '').trim().toLowerCase();
  return !!e && list.indexOf(e) !== -1;
}
function emailFromIdToken(token) {
  try {
    const parts = String(token || '').split('.');
    if (parts.length < 2) return '';
    const json = Buffer.from(parts[1], 'base64url').toString('utf8');
    const p = JSON.parse(json);
    const email = String(p.email || '').trim();
    if (!email || email.indexOf('@') < 1) return '';
    if (p.email_verified === false || p.email_verified === 'false') return '';
    return email;
  } catch (e) { return ''; }
}
module.exports = { parseAllowed, isAllowed, emailFromIdToken };
