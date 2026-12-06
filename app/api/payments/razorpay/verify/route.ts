import crypto from "node:crypto";
import { NextResponse } from "next/server";
import { z } from "zod";
import { createServerSupabaseClient } from "@/lib/supabase/server";

const VerifySchema = z.object({
  razorpay_order_id: z.string().min(1),
  razorpay_payment_id: z.string().min(1),
  razorpay_signature: z.string().min(1),
});

export async function POST(request: Request) {
  try {
    const supabase = await createServerSupabaseClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user) {
      return NextResponse.json({ error: "Please sign in first." }, { status: 401 });
    }

    const keySecret = process.env.RAZORPAY_KEY_SECRET?.trim() ?? "";
    if (!keySecret) {
      return NextResponse.json(
        { error: "Razorpay secret is not configured on the server." },
        { status: 503 }
      );
    }

    const body = await request.json().catch(() => null);
    const parsed = VerifySchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Invalid payment verification payload." },
        { status: 400 }
      );
    }

    const expectedSignature = crypto
      .createHmac("sha256", keySecret)
      .update(`${parsed.data.razorpay_order_id}|${parsed.data.razorpay_payment_id}`)
      .digest("hex");

    const sigBuf = Buffer.from(parsed.data.razorpay_signature, "utf8");
    const expectedBuf = Buffer.from(expectedSignature, "utf8");

    if (
      sigBuf.length !== expectedBuf.length ||
      !crypto.timingSafeEqual(sigBuf, expectedBuf)
    ) {
      return NextResponse.json(
        { error: "Payment signature verification failed." },
        { status: 400 }
      );
    }

    await supabase
      .from("payment_orders")
      .update({
        payment_id: parsed.data.razorpay_payment_id,
        status: "paid",
      })
      .eq("order_id", parsed.data.razorpay_order_id)
      .eq("user_id", user.id);

    const { data: settings, error } = await supabase
      .from("user_settings")
      .update({
        plan_tier: "pro",
        payment_provider: "razorpay",
        last_payment_id: parsed.data.razorpay_payment_id,
        plan_updated_at: new Date().toISOString(),
      })
      .eq("user_id", user.id)
      .select("*")
      .single();

    if (error) {
      return NextResponse.json(
        { error: "Payment verified, but could not activate Pro plan." },
        { status: 500 }
      );
    }

    return NextResponse.json({ verified: true, settings });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Payment verification failed." },
      { status: 500 }
    );
  }
}
