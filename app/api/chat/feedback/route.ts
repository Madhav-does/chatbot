import { NextResponse } from "next/server";
import { z } from "zod";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { enforceRateLimit, RateLimitError } from "@/lib/security/rate-limit";
import { extractClientIp } from "@/lib/security/sanitize";

const FeedbackSchema = z.object({
  messageId: z.string().uuid(),
  rating: z.enum(["up", "down"]),
});

const DeleteFeedbackSchema = z.object({
  messageId: z.string().uuid(),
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

    await enforceRateLimit(user.id, extractClientIp(request.headers));

    const body = await request.json().catch(() => null);
    const parsed = FeedbackSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Invalid feedback payload." },
        { status: 400 }
      );
    }

    const { data: msg } = await supabase
      .from("chat_messages")
      .select("id")
      .eq("id", parsed.data.messageId)
      .eq("user_id", user.id)
      .maybeSingle();

    if (!msg) {
      return NextResponse.json({ error: "Message not found." }, { status: 404 });
    }

    const { data, error } = await supabase
      .from("chat_message_feedback")
      .upsert(
        {
          user_id: user.id,
          message_id: parsed.data.messageId,
          rating: parsed.data.rating,
        },
        { onConflict: "user_id,message_id" }
      )
      .select("message_id, rating")
      .single();

    if (error || !data) {
      return NextResponse.json(
        { error: "Could not save feedback right now." },
        { status: 500 }
      );
    }

    return NextResponse.json({ feedback: data });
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
      { error: "Failed to record feedback." },
      { status: 500 }
    );
  }
}

export async function DELETE(request: Request) {
  try {
    const supabase = await createServerSupabaseClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user) {
      return NextResponse.json({ error: "Please sign in first." }, { status: 401 });
    }

    const body = await request.json().catch(() => null);
    const parsed = DeleteFeedbackSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Invalid message ID." },
        { status: 400 }
      );
    }

    await supabase
      .from("chat_message_feedback")
      .delete()
      .eq("user_id", user.id)
      .eq("message_id", parsed.data.messageId);

    return NextResponse.json({ deleted: true });
  } catch {
    return NextResponse.json(
      { error: "Failed to remove feedback." },
      { status: 500 }
    );
  }
}
