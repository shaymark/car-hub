/* Car Hub – analytics configuration.
 * Both values are PUBLIC client-side identifiers (safe in a public repo). Leave empty = analytics fully off
 * (no notice, no network, no gtag). Never put a GA Measurement-Protocol api_secret here.
 */
window.CARHUB_ANALYTICS_CONFIG = {
  MP_TOKEN: "",          // Mixpanel project token
  MP_HOST: "https://api.mixpanel.com",   // or https://api-eu.mixpanel.com for an EU-residency project
  GA_ID: ""              // GA4 measurement id, e.g. "G-XXXXXXX"
};
