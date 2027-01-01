// The public website serves assets; the hosted service owns all API behavior.
// Forward the original Request unchanged so same-origin, method, body,
// platform IP and versioned protocol headers remain available to that service.
const unavailable = () => new Response(null, {status:503,headers:{
  "Cache-Control":"no-store","X-Content-Type-Options":"nosniff",
}});
export default {
  async fetch(request, env) {
    const path = new URL(request.url).pathname;
    if (path === "/api" || path.startsWith("/api/")) {
      if (!env.GUJI_API) return unavailable();
      try { return await env.GUJI_API.fetch(request); }
      catch { return unavailable(); }
    }
    return env.ASSETS ? env.ASSETS.fetch(request) : unavailable();
  },
};
