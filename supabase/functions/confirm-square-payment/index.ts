import { createClient } from "https://esm.sh/@supabase/supabase-js@2.49.1";
import { sendPaymentNotifications } from "../_shared/notification-send.ts";
import {
  computeBookingTotal,
  getPricingConfig,
  resolveMinimumForService,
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

function isPaidSquareStatus(status?: string | null) {
  const normalized = String(status || "").toUpperCase();
  return normalized === "COMPLETED" || normalized === "APPROVED";
}

async function squareFetch(
  token: string,
  environment: string,
  path: string,
  method = "GET",
  body?: unknown
) {
  const response = await fetch(`${squareBaseUrl(environment)}${path}`, {
    method,
    headers: {
      "Square-Version": "2024-11-20",
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
    },
    body: body ? JSON.stringify(body) : undefined,
  });

  const payload = await response.json().catch(() => ({}));
  if (!response.ok) {
    const detail =
      payload?.errors?.[0]?.detail ||
      payload?.errors?.[0]?.code ||
      `Square API error (${response.status})`;
    throw new Error(String(detail));
  }
  return payload;
}

async function verifySquarePaymentForBooking(
  bookingId: string,
  squareOrderId: string | null | undefined,
  expectedAmountCents: number,
  token: string,
  environment: string
) {
  if (squareOrderId) {
    const orderPayload = await squareFetch(token, environment, `/orders/${squareOrderId}`);
    const order = orderPayload?.order;
    if (!order) throw new Error("Square order not found");

    const orderState = String(order.state || "").toUpperCase();
    if (orderState === "COMPLETED") {
      const paidCents = Number(order.total_money?.amount || 0);
      if (paidCents >= expectedAmountCents) {
        return {
          paymentId: order.tenders?.[0]?.payment_id ? String(order.tenders[0].payment_id) : null,
          orderId: squareOrderId,
        };
      }
      throw new Error("Payment amount does not match booking total");
    }
    if (orderState === "CANCELED") throw new Error("Square order was canceled");
  }

  const searchPayload = await squareFetch(token, environment, "/payments/search", "POST", {
    query: {
      filter: {
        note: { exact: bookingNote(bookingId) },
      },
    },
    sort: {
      sort_field: "CREATED_AT",
      sort_order: "DESC",
    },
  });

  const payments = searchPayload?.payments || [];
  const paid = payments.find((payment: Record<string, unknown>) =>
    isPaidSquareStatus(String(payment.status || ""))
  );

  if (!paid) {
    throw new Error("No completed Square payment found for this booking yet");
  }

  const paidCents = Number(paid.amount_money?.amount || 0);
  if (paidCents < expectedAmountCents) {
    throw new Error("Payment amount does not match booking total");
  }

  return {
    paidCents,
    paymentId: paid.id ? String(paid.id) : null,
    orderId: paid.order_id ? String(paid.order_id) : squareOrderId || null,
  };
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
    const { booking_id: bookingId } = await req.json();
    if (!bookingId || typeof bookingId !== "string") {
      throw new Error("booking_id is required");
    }

    const squareToken = Deno.env.get("SQUARE_ACCESS_TOKEN");
    const squareEnvironment = Deno.env.get("SQUARE_ENVIRONMENT") || "sandbox";
    if (!squareToken) {
      throw new Error("Square is not configured on the server yet");
    }

    const supabase = createClient(
      Deno.env.get("SUPABASE_URL") ?? "",
      Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? ""
    );

    const { data: booking, error: bookingError } = await supabase
      .from("bookings")
      .select(
        "id, source, full_name, email, phone, service_type, preferred_date, address, estimated_total, tip_amount, payment_method, payment_status, square_order_id, bedrooms, bathrooms, square_feet, add_ons, frequency, service_area_name, travel_fee"
      )
      .eq("id", bookingId)
      .single();

    if (bookingError || !booking) {
      throw new Error(bookingError?.message || "Booking not found");
    }

    if (booking.payment_method !== "pay_online") {
      throw new Error("This booking is not an online payment booking");
    }

    if (booking.payment_status === "paid") {
      return new Response(JSON.stringify({ ok: true, booking_id: bookingId, payment_status: "paid" }), {
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }
    const isOpenPayment = String(booking.source || "") === "open_payment";

    if (!isOpenPayment && !String(booking.service_area_name || "").trim()) {
      throw new Error("Service area must be confirmed before payment confirmation");
    }

    let expectedAmountCents: number;
    if (isOpenPayment) {
      const openTotal = Number(booking.estimated_total);
      if (!Number.isFinite(openTotal) || openTotal < 1) {
        throw new Error("Could not determine payment amount");
      }
      expectedAmountCents = Math.round(openTotal * 100);
    } else {
      const storedTotal = Number(booking.estimated_total);
      const tipAmount = Math.max(0, Number(booking.tip_amount) || 0);
      const isInvoice = booking.source === "admin";
      const computedTotal = isInvoice ? storedTotal : computeBookingTotal(booking).total;
      let total = computedTotal;
      if (Number.isFinite(storedTotal) && storedTotal > total) {
        total = Math.round(storedTotal * 100) / 100;
      }
      expectedAmountCents = Math.round((total + tipAmount) * 100);
      const minCents = Math.round(
        resolveMinimumForService(String(booking.service_type || "").trim(), getPricingConfig()) * 100
      );
      const floorCents = isInvoice ? 12500 : minCents;
      if (!Number.isFinite(expectedAmountCents) || expectedAmountCents < floorCents) {
        throw new Error("Could not determine a valid booking total");
      }
    }

    const verification = await verifySquarePaymentForBooking(
      bookingId,
      booking.square_order_id,
      expectedAmountCents,
      squareToken,
      squareEnvironment
    );

    const updatePayload: Record<string, string | number> = { payment_status: "paid" };
    const paidTip = isOpenPayment
      ? 0
      : Math.max(0, Math.round(verification.paidCents - Number(booking.estimated_total) * 100) / 100);
    if (!isOpenPayment) updatePayload.tip_amount = paidTip;
    if (verification.paymentId) updatePayload.square_payment_id = verification.paymentId;
    if (verification.orderId) updatePayload.square_order_id = verification.orderId;

    const { error: updateError } = await supabase
      .from("bookings")
      .update(updatePayload)
      .eq("id", bookingId);

    if (updateError) {
      throw new Error(updateError.message);
    }

    try {
      await sendPaymentNotifications({ ...booking, tip_amount: paidTip });
    } catch (notifyError) {
      console.error(
        "confirm-square-payment: payment notification failed",
        notifyError instanceof Error ? notifyError.message : notifyError
      );
    }

    return new Response(
      JSON.stringify({
        ok: true,
        booking_id: bookingId,
        payment_status: "paid",
      }),
      { headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  } catch (error) {
    const message = error instanceof Error ? error.message : "Could not confirm payment";
    return new Response(JSON.stringify({ error: message }), {
      status: 400,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }
});
