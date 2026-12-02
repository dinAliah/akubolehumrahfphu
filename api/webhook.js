// Retired: the Stripe webhook was replaced by /api/onpay-webhook. This stub can be deleted.
export default function handler(req, res) {
  res.statusCode = 410;
  res.setHeader('Content-Type', 'application/json');
  res.end(JSON.stringify({ error: 'Gone. Use /api/onpay-webhook.' }));
}
