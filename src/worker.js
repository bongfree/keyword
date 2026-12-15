import { onRequest as handleApi } from "../functions/api.js";

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    if (url.pathname === "/api") {
      return handleApi({ request, env, ctx });
    }
    return env.ASSETS.fetch(request);
  }
};
