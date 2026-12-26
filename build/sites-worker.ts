import handler from "vinext/server/fetch-handler";
import { handleAllegroApi } from "../lib/allegro-api";
import { handleWorkspaceApi } from "../lib/workspace-api";
import { handleTpayApi, type TpayEnv } from "../lib/tpay-api";
import { handleAccountApi, protectAllegroRequest, type AccountEnv } from "../lib/account-api";
import { runWithConnectorBinding } from "../lib/connector-context";
import type { ConnectorBinding } from "../lib/connector-contract.mjs";
import { deliverOrderMail, type OrderMailEnv } from "../lib/order-mail";
import { handleBetaApi, type BetaEnv } from "../lib/beta-api";
import { handleCaptureApi } from "../lib/mobile-capture-api";
import { handleOvokoApi } from "../lib/ovoko-api";
import { runSalesSync } from "../lib/sales-sync";
import type { SalesSyncEnv } from "../lib/sales-sync-connections";
import { runReverseSalesSync } from "../lib/reverse-sales-sync";
import {runAutoresponder} from "../lib/allegro-autoresponder";
import {handleAutoresponderApi} from "../lib/allegro-autoresponder-api";
import type {AutoEnv} from "../lib/allegro-autoresponder-connection";
import {handleLocalPhotoAI, cleanupLocalPhotoAI, type LocalPhotoEnv} from "../lib/local-photo-ai";

export default {
  async scheduled(_event: ScheduledController, env: Cloudflare.Env, ctx: ExecutionContext) {
    ctx.waitUntil(cleanupLocalPhotoAI(env as LocalPhotoEnv));
    ctx.waitUntil(runAutoresponder(env as AutoEnv));
    ctx.waitUntil(deliverOrderMail(env as OrderMailEnv));
    ctx.waitUntil((async () => {
      // Alternate active directions, keeping the provider/DB budget bounded per invocation.
      const reverseFirst = Math.floor(_event.scheduledTime / 60000) % 2 === 1;
      const first = reverseFirst ? runReverseSalesSync : runSalesSync;
      const second = reverseFirst ? runSalesSync : runReverseSalesSync;
      if (!await first(env as SalesSyncEnv)) await second(env as SalesSyncEnv);
    })());
  },
  async fetch(request: Request, env: Cloudflare.Env, ctx: ExecutionContext<{ CONNECTORS?: ConnectorBinding }>) {
    if (new URL(request.url).pathname.startsWith('/api/local-photo-ai/')) return handleLocalPhotoAI(request, env as LocalPhotoEnv);
    if(new URL(request.url).pathname==="/api/autoresponder")return handleAutoresponderApi(request,env as AutoEnv);
    if (new URL(request.url).pathname.startsWith("/api/capture/")) return handleCaptureApi(request, env as AccountEnv);
    if (new URL(request.url).pathname.startsWith("/api/ovoko/")) return handleOvokoApi(request, env as AccountEnv);
    if (new URL(request.url).pathname.startsWith("/api/beta/") || new URL(request.url).pathname.startsWith("/api/listing-tools/")) return handleBetaApi(request, env as BetaEnv);
    if (new URL(request.url).pathname.startsWith("/api/account/tpay/")) {
      const response = await handleTpayApi(request, env as TpayEnv);
      if (new URL(request.url).pathname.endsWith("/webhook") && request.method === "POST" && response.ok) ctx.waitUntil(deliverOrderMail(env as OrderMailEnv));
      return response;
    }
    if (new URL(request.url).pathname.startsWith("/api/workspace/")) return handleWorkspaceApi(request, env as AccountEnv);
    if (new URL(request.url).pathname.startsWith("/api/account/")) return handleAccountApi(request, env as AccountEnv);
    if (new URL(request.url).pathname.startsWith("/api/allegro/")) {
      return protectAllegroRequest(request, env as AccountEnv, () => handleAllegroApi(request, env as Cloudflare.Env & Parameters<typeof handleAllegroApi>[1]));
    }
    let binding = ctx.props?.CONNECTORS;
    // Local preview emulates the same request-scoped capability. This branch and
    // the auxiliary service binding are absent from production builds.
    if (import.meta.env.DEV && !binding && env.CONNECTORS) {
      const preview = env.CONNECTORS;
      const expiresAt = Date.now() + 60_000;
      binding = {
        async getContext() {
          if (Date.now() >= expiresAt) return { status: "request_context_expired" };
          return preview.getContext?.() ?? { status: "binding_unavailable" };
        },
        async invoke(connectorId, actionName, args) {
          if (Date.now() >= expiresAt) {
            return { status: "request_context_expired", message: "This request has expired. Please try again." };
          }
          return preview.invoke(connectorId, actionName, args);
        },
      };
    }
    const response = await runWithConnectorBinding(binding, () => handler.fetch(request, env, ctx));
    const secured = new Response(response.body, response);
    secured.headers.set("X-Content-Type-Options", "nosniff");
    secured.headers.set("X-Frame-Options", "SAMEORIGIN");
    secured.headers.set("Referrer-Policy", "strict-origin-when-cross-origin");
    secured.headers.set("Content-Security-Policy", "frame-ancestors 'self'; object-src 'none'; base-uri 'self'");
    return secured;
  },
};
