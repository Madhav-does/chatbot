import { NextResponse } from "next/server";
import { z } from "zod";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { enforceRateLimit, RateLimitError } from "@/lib/security/rate-limit";
import { extractClientIp } from "@/lib/security/sanitize";

const PRO_PLAN_PRICE_INR = 199;
const CreateOrderSchema = z.object({}).strict().optional().default({});

export async function POST(request: Request) {
  try {
    const supabase = await createServerSupabaseClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user) {
      return NextResponse.json({ error: "Please sign in first." }, { status: 401 });
    }

    await enforceRateLimit(user.id, extractClientIp(request.headers));

    const rawText = await request.text();
    if (rawText.trim().length > 0) {
      let parsedJson: unknown;
      try {
        parsedJson = JSON.parse(rawText);
      } catch {
        return NextResponse.json({ error: "Invalid request payload." }, { status: 400 });
      }
      if (!CreateOrderSchema.safeParse(parsedJson).success) {
        return NextResponse.json({ error: "Invalid order parameters." }, { status: 400 });
      }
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
    if (err instanceof RateLimitError) {
      return NextResponse.json(
        { error: err.message },
        {
          status: 429,
          headers: { "Retry-After": String(err.retryAfterSeconds) },
        }
      );
    }
    return NextResponse.json(
      { error: "Failed to initialize payment." },
      { status: 500 }
    );
  }
}
