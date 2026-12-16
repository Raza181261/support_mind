import type { RateLimitRule } from "./rateLimiter";

export const RULES = {
  login: { name: "login", windowSeconds: 15 * 60, max: 10 },
  register: { name: "register", windowSeconds: 60 * 60, max: 10 },
  widgetSession: { name: "widget-session", windowSeconds: 60 * 60, max: 30 },
  message: { name: "message", windowSeconds: 10, max: 20 },
  upload: { name: "upload", windowSeconds: 60 * 60, max: 30 },
  knowledgeSearch: { name: "knowledge-search", windowSeconds: 60, max: 30 },
  aiReply: { name: "ai-reply", windowSeconds: 60, max: 8 },

  oauthStart: { name: "oauth-start", windowSeconds: 10 * 60, max: 20 },
  oauthCallback: { name: "oauth-callback", windowSeconds: 10 * 60, max: 30 },
} satisfies Record<string, RateLimitRule>;
