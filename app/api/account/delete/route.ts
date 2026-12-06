import { NextResponse } from "next/server";
import { z } from "zod";
import { STORAGE_BUCKET } from "@/lib/constants";
import { getAdminSupabaseClient } from "@/lib/supabase/admin";
import { createServerSupabaseClient } from "@/lib/supabase/server";

const DeleteConfirmationSchema = z.object({
  confirm: z.literal("DELETE"),
});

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
    const parsed = DeleteConfirmationSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: 'Please type "DELETE" to permanently delete your account and data.' },
        { status: 400 }
      );
    }

    const admin = getAdminSupabaseClient();
    if (!admin) {
      return NextResponse.json(
        {
          error:
            "Server admin key (SUPABASE_SERVICE_ROLE_KEY) is not configured, so full account deletion cannot complete. Please contact the administrator or add SUPABASE_SERVICE_ROLE_KEY in .env.local.",
        },
        { status: 503 }
      );
    }

    // 1. Delete any stored files in private bucket under <userId>/
    const { data: files } = await admin.storage
      .from(STORAGE_BUCKET)
      .list(user.id, { limit: 1000 });

    if (files && files.length > 0) {
      const paths = files.map((f) => `${user.id}/${f.name}`);
      await admin.storage.from(STORAGE_BUCKET).remove(paths);
    }

    // 2. Delete user auth record (cascades through all user_id FK tables)
    const { error: deleteErr } = await admin.auth.admin.deleteUser(user.id);
    if (deleteErr) {
      return NextResponse.json(
        { error: "Could not complete account deletion. Please try again." },
        { status: 500 }
      );
    }

    // 3. Sign out current session cookie
    await supabase.auth.signOut();

    return NextResponse.json({ deleted: true });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to delete account." },
      { status: 500 }
    );
  }
}
