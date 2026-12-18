import { NextResponse } from "next/server";
import { z } from "zod";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import {
  applyApprovedProfileChanges,
  sanitizeProposedProfileChanges,
} from "@/lib/profile/service";
import { sanitizeUserFacingError } from "@/lib/ai/guard";

const ActionSchema = z.object({
  action: z.enum(["approve", "reject"]),
  edited_changes: z.record(z.string(), z.unknown()).optional(),
});

const IdSchema = z.string().uuid();

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    if (!IdSchema.safeParse(id).success) {
      return NextResponse.json({ error: "Invalid proposal ID." }, { status: 400 });
    }

    const supabase = await createServerSupabaseClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user) {
      return NextResponse.json({ error: "Please sign in first." }, { status: 401 });
    }

    const body = await request.json().catch(() => null);
    const parsed = ActionSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: "Invalid action." }, { status: 400 });
    }

    const { data: proposal, error: fetchErr } = await supabase
      .from("profile_change_proposals")
      .select("*")
      .eq("id", id)
      .eq("user_id", user.id)
      .maybeSingle();

    if (fetchErr || !proposal) {
      return NextResponse.json({ error: "Proposal not found." }, { status: 404 });
    }

    if (proposal.status !== "pending") {
      return NextResponse.json({
        proposal,
        alreadyResolved: true,
      });
    }

    if (parsed.data.action === "approve") {
      const changesToApply = parsed.data.edited_changes
        ? sanitizeProposedProfileChanges(parsed.data.edited_changes)
        : sanitizeProposedProfileChanges(proposal.proposed_changes);

      if (parsed.data.edited_changes) {
        await supabase
          .from("profile_change_proposals")
          .update({ proposed_changes: changesToApply })
          .eq("id", id)
          .eq("user_id", user.id);
      }

      await applyApprovedProfileChanges(supabase, user.id, changesToApply);
    }

    const newStatus = parsed.data.action === "approve" ? "approved" : "rejected";
    const { data: updated, error: updateErr } = await supabase
      .from("profile_change_proposals")
      .update({
        status: newStatus,
        resolved_at: new Date().toISOString(),
      })
      .eq("id", id)
      .eq("user_id", user.id)
      .select("*")
      .single();

    if (updateErr) {
      return NextResponse.json(
        { error: "Could not update proposal status." },
        { status: 500 }
      );
    }

    return NextResponse.json({ proposal: updated });
  } catch (err) {
    return NextResponse.json(
      {
        error: sanitizeUserFacingError(
          err,
          "Could not save your profile update. Please review the fields and try again."
        ),
      },
      { status: 500 }
    );
  }
}
