import { verifiedUser, consumeLimit } from "../_shared/security.ts";
import {
  CORS_HEADERS,
  getSupabaseAdmin,
  jsonResponse,
} from "../_shared/location.ts";

type ReservePayload = {
  eventId?: string;
  tierId?: string;
  quantity?: number;
  buyerName?: string;
};

Deno.serve(async (req) => {
  if (req.method === "OPTIONS")
    return new Response(null, { status: 204, headers: CORS_HEADERS });
  if (req.method !== "POST")
    return jsonResponse({ error: "Method not allowed" }, 405);

  const supabase = getSupabaseAdmin();

  try {
    const user = await verifiedUser(req, supabase);
    if (!user) return jsonResponse({ error: "Sign in with a verified account." }, 401);
    if (!await consumeLimit(supabase, 'ticket-reserve:' + user.id, 10, 60)) {
      return jsonResponse({ error: "Please wait before reserving again." }, 429);
    }
    const body = (await req.json().catch(() => ({}))) as ReservePayload;
    const quantity = body.quantity ?? 1;
    if (!body.eventId || !body.tierId || !Number.isInteger(quantity) || quantity < 1 || quantity > 10)
      return jsonResponse({ error: "Select a valid event, tier and quantity." }, 422);

    const { data, error } = await supabase.rpc("reserve_member_ticket_order", {
      p_user_id: user.id,
      p_event_id: body.eventId,
      p_tier_id: body.tierId,
      p_quantity: quantity,
      p_buyer_name: body.buyerName || null,
    });
    if (error) throw error;
    const order = data.order;
    return jsonResponse({
      ...data,
      paymentGateway: {
        provider: "manual",
        status: Number(order.total_cents) === 0 ? "paid" : "not_configured",
        checkoutUrl: null,
        providerReference: null,
        message:
          Number(order.total_cents) === 0
            ? "Free RSVP confirmed."
            : "Payment provider is not connected yet. Owner/admin can manually confirm this order.",
      },
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : JSON.stringify(err);
    return jsonResponse({ error: message }, 500);
  }
});
