import { NextResponse } from "next/server";
import { createServerSupabaseClient } from "@/lib/supabase/server";

const PRO_PLAN_PRICE_INR = 199;

export async function POST() {
  try {
    const supabase = await createServerSupabaseClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user) {
      return NextResponse.json({ error: "Please sign in first." }, { status: 401 });
    }

    const keyId = process.env.RAZORPAY_KEY_ID?.trim() ?? "";
    const keySecret = process.env.RAZORPAY_KEY_SECRET?.trim() ?? "";

    if (!keyId || !keySecret) {
      return NextResponse.json(
        {
          configured: false,
          error:
            "Razorpay keys (RAZORPAY_KEY_ID / RAZORPAY_KEY_SECRET) are not configured on the server yet. Use Test Mode upgrade below to test Pro features.",
        },
        { status: 503 }
      );
    }

    const authHeader = Buffer.from(`${keyId}:${keySecret}`).toString("base64");
    const receipt = `cand_${user.id.slice(0, 8)}_${Date.now()}`;

    const rzpRes = await fetch("https://api.razorpay.com/v1/orders", {
      method: "POST",
      headers: {
        Authorization: `Basic ${authHeader}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        amount: PRO_PLAN_PRICE_INR * 100, // paise
        currency: "INR",
        receipt,
        notes: {
          user_id: user.id,
          plan_tier: "pro",
        },
      }),
    });

    const orderJson = await rzpRes.json().catch(() => null);
    if (!rzpRes.ok || !orderJson?.id) {
      return NextResponse.json(
        { error: "Could not create Razorpay payment order. Please try again." },
        { status: 502 }
      );
    }

    await supabase.from("payment_orders").insert({
      user_id: user.id,
      provider: "razorpay",
      order_id: orderJson.id,
      amount_inr: PRO_PLAN_PRICE_INR,
      plan_tier: "pro",
      status: "created",
    });

    return NextResponse.json({
      configured: true,
      keyId,
      orderId: orderJson.id,
      amountPaise: orderJson.amount,
      currency: orderJson.currency,
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to initialize payment." },
      { status: 500 }
    );
  }
}
