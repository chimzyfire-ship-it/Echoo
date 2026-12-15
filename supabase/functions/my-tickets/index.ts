import { verifiedUser } from "../_shared/security.ts";
import {
  CORS_HEADERS,
  getSupabaseAdmin,
  jsonResponse,
} from "../_shared/location.ts";

Deno.serve(async (req) => {
  if (req.method === "OPTIONS")
    return new Response(null, { status: 204, headers: CORS_HEADERS });
  if (req.method !== "GET")
    return jsonResponse({ error: "Method not allowed" }, 405);

  const supabase = getSupabaseAdmin();

  try {
    const user = await verifiedUser(req, supabase);
    if (!user) return jsonResponse({ error: "Sign in with a verified account." }, 401);
    const { data: orders, error: ordersError } = await supabase
      .from("ticket_orders")
      .select("id")
      .eq("user_id", user.id)
      .eq("status", "confirmed")
      .order("created_at", { ascending: false })
      .limit(100);
    if (ordersError) throw ordersError;
    const orderIds = (orders || []).map((order) => order.id);
    if (!orderIds.length) return jsonResponse({ tickets: [] });

    const { data, error } = await supabase
      .from("ticket_items")
      .select(
        `
        *,
        ticket_orders(id,buyer_name,buyer_email,session_id,quantity,total_cents,currency,status),
        ticketed_events(id,title,venue_name,city,province,starts_at,image_url),
        ticket_tiers(id,name,price_cents,currency)
      `,
      )
      .in("order_id", orderIds)
      .order("created_at", { ascending: false })
      .limit(100);
    if (error) throw error;

    return jsonResponse({ tickets: data || [] });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Unknown ticket lookup error";
    return jsonResponse({ error: message }, 500);
  }
});
