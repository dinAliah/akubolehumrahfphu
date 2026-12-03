// Loads an agent's PUBLISHED storefront. Used by /api/shop (public) and /api/checkout (price lookup).
import { rest, q } from './supabase.js';
import { SLUG_RE } from './pagecontent.js';

export async function loadStore(slug) {
  if (typeof slug !== 'string' || !SLUG_RE.test(slug)) return null;
  const [agent] = await rest(`agents?select=id,slug,status&slug=eq.${q(slug)}&limit=1`);
  if (!agent || agent.status !== 'active') return null;
  const [page] = await rest(`agent_pages?select=published&agent_id=eq.${q(agent.id)}&limit=1`);
  if (!page?.published) return null;
  return { agent, page: page.published };
}
