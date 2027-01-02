import { createClient } from "https://esm.sh/@supabase/supabase-js@2.49.1";
import {
  computeBookingTotal,
  getPricingConfig,
  resolveMinimumForService,
  resolveTravelFee,
} from "../_shared/booking-pricing.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

function squareBaseUrl(environment: string) {
  return environment === "production"
    ? "https://connect.squareup.com/v2"
    : "https://connect.squareupsandbox.com/v2";
}

function bookingNote(bookingId: string) {
  return `booking:${bookingId}`;
}

const SERVICE_AREA_ZIPS: Record<string, string[]> = {
  "Charles County": ["20601", "20602", "20603", "20637", "20646", "20664", "20677", "20695"],
  "St. Mary's County": ["20609", "20619", "20622", "20636", "20650", "20653", "20659"],
  "Calvert County": ["20639", "20657", "20678", "20688", "20714", "20732", "20754"],
  "Prince George's County": ["20608", "20613", "20715", "20716", "20720", "20721", "20769", "20772", "20774"],
  "Anne Arundel County": ["20711", "20733", "20751", "20758", "20764", "20778", "20779", "21035", "21037", "21054", "21060", "21061", "21108", "21113", "21114", "21122", "21144", "21146", "21401", "21403", "21409"],
  "Washington, DC": ["20001", "20002", "20003", "20004", "20005", "20006", "20007", "20008", "20009", "20010", "20011", "20012", "20015", "20016", "20017", "20018", "20019", "20020", "20024", "20032", "20036", "20037"],
};

const SERVICE_AREA_KEYWORDS: Record<string, string[]> = {
  "Charles County": ["charles county", "charles co", "waldorf", "la plata", "hughesville", "white plains", "newburg", "port tobacco"],
  "St. Mary's County": ["st. mary's county", "st marys county", "mechanicsville", "leonardtown", "lexington park", "charlotte hall", "hollywood", "california", "avenue"],
  "Calvert County": ["calvert county", "dunkirk", "huntingtown", "prince frederick", "chesapeake beach", "north beach", "solomons", "lusby"],
  "Prince George's County": ["prince george's county", "prince georges county", "pg county", "bowie", "upper marlboro", "brandywine", "aquasco", "mitchellville", "woodmore", "glenn dale"],
  "Anne Arundel County": ["anne arundel county", "anne arundel", "annapolis", "edgewater", "lothian", "deale", "davidsonville", "crofton", "odenton"],
  "Washington, DC": ["washington, dc", "washington dc", "district of columbia", "capitol hill", "navy yard", "georgetown", "dupont circle", "adams morgan"],
};

function inferServiceAreaFromAddress(raw: string): string {
  const text = String(raw || "").trim().toLowerCase();
  if (!text) return "";

  const zipMatch = text.match(/\b(\d{5})(?:-\d{4})?\b/);
  if (zipMatch) {
    const zip = zipMatch[1];
    for (const [name, zips] of Object.entries(SERVICE_AREA_ZIPS)) {
      if (zips.includes(zip)) return name;
    }
  }

  for (const [name, keywords] of Object.entries(SERVICE_AREA_KEYWORDS)) {
    if (keywords.some((keyword) => text.includes(keyword))) return name;
  }

  return "";
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }

  if (req.method !== "POST") {
    return new Response(JSON.stringify({ error: "Method not allowed" }), {
      status: 405,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }

  try {
    const reqBody = await req.json();
    const bookingId = reqBody?.booking_id;
    const rawTipPercent = Number(reqBody?.tip_percent);
    const rawTipAmount = Number(reqBody?.tip_amount);
    if (!bookingId || typeof bookingId !== "string") {
      throw new Error("booking_id is required");
    }

    const squareToken = Deno.env.get("SQUARE_ACCESS_TOKEN");
    const squareLocationId = Deno.env.get("SQUARE_LOCATION_ID");
    const squareEnvironment = Deno.env.get("SQUARE_ENVIRONMENT") || "sandbox";
    const siteUrl = (Deno.env.get("SITE_URL") || "").replace(/\/$/, "");

    if (!squareToken || !squareLocationId) {
      throw new Error("Square is not configured on the server yet");
    }
    if (!siteUrl) {
      throw new Error("SITE_URL is not configured on the server yet");
    }

    const supabase = createClient(
      Deno.env.get("SUPABASE_URL") ?? "",
      Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? ""
    );

    const { data: booking, error: bookingError } = await supabase
      .from("bookings")
      .select(
        "id, source, address, estimated_total, pricing_locked, service_type, full_name, payment_method, payment_status, bedrooms, bathrooms, square_feet, add_ons, frequency, service_area_name, travel_fee"
      )
      .eq("id", bookingId)
      .single();

    if (bookingError || !booking) {
      throw new Error("Booking not found");
    }

    if (booking.payment_method !== "pay_online") {
      throw new Error("This booking is not set up for online payment");
    }

    if (booking.payment_status === "paid") {
      throw new Error("This booking is already paid");
    }
    let serviceAreaName = String(booking.service_area_name || "").trim();
    if (!serviceAreaName && booking.address) {
      serviceAreaName = inferServiceAreaFromAddress(String(booking.address));
      if (serviceAreaName) {
        await supabase
          .from("bookings")
          .update({ service_area_name: serviceAreaName })
          .eq("id", bookingId);
      }
    }
    if (!serviceAreaName) {
      serviceAreaName = "Extended travel zone";
      await supabase
        .from("bookings")
        .update({
          service_area_name: serviceAreaName,
          travel_fee: resolveTravelFee(serviceAreaName, booking.travel_fee),
        })
        .eq("id", bookingId);
    }

    // Admin invoices are charged exactly as invoiced; website bookings are re-priced.
    const isInvoice = booking.source === "admin";
    const storedTotal = Number(booking.estimated_total);
    const computedTotal = isInvoice ? storedTotal : computeBookingTotal(booking).total;
    let baseTotal = computedTotal;
    if (Number.isFinite(storedTotal) && storedTotal > baseTotal) {
      baseTotal = Math.round(storedTotal * 100) / 100;
    }

    let tipPercent: number | null = null;
    let tipAmount = 0;
    if (Number.isFinite(rawTipPercent) && (rawTipPercent === 15 || rawTipPercent === 20)) {
      tipPercent = rawTipPercent;
      tipAmount = Math.round(baseTotal * (tipPercent / 100) * 100) / 100;
    } else if (Number.isFinite(rawTipAmount) && rawTipAmount > 0) {
      tipAmount = Math.round(Math.min(5000, rawTipAmount) * 100) / 100;
    }

    const total = Math.round((baseTotal + tipAmount) * 100) / 100;
    const amountCents = Math.round(total * 100);
    const tipCents = Math.round(tipAmount * 100);
    const serviceType = String(booking.service_type || "").trim();
    const minCents = isInvoice ? 12500 : Math.round(resolveMinimumForService(serviceType, getPricingConfig()) * 100);
    if (!Number.isFinite(amountCents) || amountCents < minCents) {
      throw new Error("Could not calculate a valid checkout total for this booking");
    }

    const serviceLabel = String(booking.service_type || "Cleaning service").slice(0, 180);
    const checkoutName = (
      tipAmount > 0
        ? `RS Cleaning — ${serviceLabel} (incl. $${tipAmount.toFixed(2)} tip)`
        : `RS Cleaning — ${serviceLabel}`
    ).slice(0, 255);

    const idempotencyKey = tipCents > 0 ? `${bookingId}-tip-${tipCents}` : bookingId;

    const squareResponse = await fetch(`${squareBaseUrl(squareEnvironment)}/online-checkout/payment-links`, {
      method: "POST",
      headers: {
        "Square-Version": "2024-11-20",
        Authorization: `Bearer ${squareToken}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        idempotency_key: idempotencyKey,
        description: `Booking ${bookingId}`,
        quick_pay: {
          name: checkoutName,
          price_money: {
            amount: amountCents,
            currency: "USD",
          },
          location_id: squareLocationId,
        },
        checkout_options: {
          redirect_url: `${siteUrl}/payment-complete.html?booking=${encodeURIComponent(bookingId)}`,
        },
        payment_note: bookingNote(bookingId),
      }),
    });

    const squareBody = await squareResponse.json();
    if (!squareResponse.ok) {
      const detail = squareBody?.errors?.[0]?.detail || squareBody?.errors?.[0]?.code || "Square checkout failed";
      throw new Error(detail);
    }

    const checkoutUrl =
      squareBody?.payment_link?.url ||
      squareBody?.payment_link?.long_url ||
      squareBody?.related_resources?.orders?.[0]?.checkout_url;

    if (!checkoutUrl) {
      throw new Error("Square did not return a checkout URL");
    }

    const orderId = squareBody?.payment_link?.order_id || squareBody?.related_resources?.orders?.[0]?.id || null;

    const updatePayload: Record<string, string | number | null> = {
      payment_status: "pending_payment",
      estimated_total: baseTotal,
      tip_amount: tipAmount,
      tip_percent: tipPercent,
    };
    if (orderId) updatePayload.square_order_id = orderId;
    if (checkoutUrl) updatePayload.square_checkout_url = checkoutUrl;

    const { error: updateError } = await supabase
      .from("bookings")
      .update(updatePayload)
      .eq("id", bookingId);

    if (updateError) {
      await supabase
        .from("bookings")
        .update({ payment_status: "pending_payment", estimated_total: baseTotal })
        .eq("id", bookingId);
    }

    return new Response(
      JSON.stringify({ checkout_url: checkoutUrl, booking_id: bookingId, subtotal: baseTotal, tip_amount: tipAmount, total }),
      { headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  } catch (error) {
    const message = error instanceof Error ? error.message : "Could not create checkout";
    return new Response(JSON.stringify({ error: message }), {
      status: 400,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }
});
