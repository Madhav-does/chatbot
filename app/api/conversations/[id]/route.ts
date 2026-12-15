import { NextResponse } from "next/server";
import { z } from "zod";
import { createServerSupabaseClient } from "@/lib/supabase/server";

const IdSchema = z.string().uuid();

export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    if (!IdSchema.safeParse(id).success) {
      return NextResponse.json({ error: "Invalid conversation ID." }, { status: 400 });
    }

    const supabase = await createServerSupabaseClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user) {
      return NextResponse.json({ error: "Please sign in first." }, { status: 401 });
    }

    const [convRes, msgRes, propRes] = await Promise.all([
      supabase
        .from("chat_conversations")
        .select("*")
        .eq("id", id)
        .eq("user_id", user.id)
        .maybeSingle(),
      supabase
        .from("chat_messages")
        .select("*")
        .eq("conversation_id", id)
        .eq("user_id", user.id)
        .order("created_at", { ascending: true }),
      supabase
        .from("profile_change_proposals")
        .select("*")
        .eq("conversation_id", id)
        .eq("user_id", user.id)
        .order("created_at", { ascending: false }),
    ]);

    if (!convRes.data) {
      return NextResponse.json({ error: "Conversation not found." }, { status: 404 });
    }

    const rawMsgs = msgRes.data ?? [];
    const feedbackMap: Record<string, "up" | "down"> = {};
    if (rawMsgs.length > 0) {
      const { data: fbRows } = await supabase
        .from("chat_message_feedback")
        .select("message_id, rating")
        .eq("user_id", user.id)
        .in(
          "message_id",
          rawMsgs.map((m) => m.id)
        );
      for (const row of fbRows ?? []) {
        if (row.rating === "up" || row.rating === "down") {
          feedbackMap[row.message_id as string] = row.rating;
        }
      }
    }

    return NextResponse.json({
      conversation: convRes.data,
      messages: rawMsgs.map((m) => ({
        ...m,
        feedback: feedbackMap[m.id] ?? null,
      })),
      proposals: propRes.data ?? [],
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to load conversation." },
      { status: 500 }
    );
  }
}

export async function DELETE(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    if (!IdSchema.safeParse(id).success) {
      return NextResponse.json({ error: "Invalid conversation ID." }, { status: 400 });
    }

    const supabase = await createServerSupabaseClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user) {
      return NextResponse.json({ error: "Please sign in first." }, { status: 401 });
    }

    const { error } = await supabase
      .from("chat_conversations")
      .delete()
      .eq("id", id)
      .eq("user_id", user.id);

    if (error) {
      return NextResponse.json(
        { error: "Could not delete conversation." },
        { status: 500 }
      );
    }

    return NextResponse.json({ deleted: true });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to delete conversation." },
      { status: 500 }
    );
  }
}
