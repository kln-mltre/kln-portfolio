// The function written for Vercel, unchanged, with Cloudflare's cache where Vercel had its CDN:
// each answer is kept for the s-maxage it carries. The cache only works on an attached domain, not
// on workers.dev, where the copy the function keeps in memory is all there is.

import activeUsers from '../api/active-users.mjs';

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    if (url.pathname !== '/api/active-users') return new Response('Not found', { status: 404 });

    // Only the one question is looked up: the function refuses the others with no-store.
    const cacheable = request.method === 'GET' && url.search === '';
    const hit = cacheable && await caches.default.match(request);
    if (hit) return hit;

    const reply = await activeUsers.fetch(request);
    if (cacheable) ctx.waitUntil(caches.default.put(request, reply.clone()));
    return reply;
  },
};
