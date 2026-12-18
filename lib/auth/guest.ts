import "server-only";
import crypto from "node:crypto";
import type { SupabaseClient, User } from "@supabase/supabase-js";
import { STORAGE_BUCKET } from "@/lib/constants";
import { pickUniqueTitle } from "@/lib/resumes/grounding";
import { ensureUserRecords } from "@/lib/supabase/bootstrap";

export const GUEST_EMAIL_DOMAIN = "@guest.candidateai.local";
export const GUEST_UPGRADE_COOKIE = "ca_guest_upgrade";

export function isGuestUser(
  user: Pick<User, "email" | "user_metadata"> | null | undefined
): boolean {
  if (!user) return false;
  if (user.user_metadata && user.user_metadata.is_guest === true) {
    return true;
  }
  return Boolean(user.email && user.email.endsWith(GUEST_EMAIL_DOMAIN));
}

function getUpgradeSigningSecret(): string {
  const secret =
    process.env.SUPABASE_SERVICE_ROLE_KEY ||
    process.env.GEMINI_API_KEY ||
    "";
  if (!secret) {
    throw new Error("Server signing secret is not configured.");
  }
  return crypto.createHash("sha256").update(`guest-upgrade:${secret}`).digest("hex");
}

export function createGuestUpgradeToken(
  guestUserId: string,
  ttlMs = 30 * 60 * 1000
): string {
  const payload = Buffer.from(
    JSON.stringify({ gid: guestUserId, exp: Date.now() + ttlMs }),
    "utf8"
  ).toString("base64url");
  const sig = crypto
    .createHmac("sha256", getUpgradeSigningSecret())
    .update(payload)
    .digest("base64url");
  return `${payload}.${sig}`;
}

export function verifyGuestUpgradeToken(token: string | undefined | null): string | null {
  if (!token || !token.includes(".")) return null;
  const [payload, sig] = token.split(".", 2);
  if (!payload || !sig) return null;

  const expectedSig = crypto
    .createHmac("sha256", getUpgradeSigningSecret())
    .update(payload)
    .digest("base64url");

  const sigBuf = Buffer.from(sig);
  const expectedBuf = Buffer.from(expectedSig);
  if (sigBuf.length !== expectedBuf.length) return null;
  if (!crypto.timingSafeEqual(sigBuf, expectedBuf)) return null;

  try {
    const decoded = JSON.parse(
      Buffer.from(payload, "base64url").toString("utf8")
    ) as { gid?: string; exp?: number };
    if (
      typeof decoded.gid !== "string" ||
      typeof decoded.exp !== "number" ||
      decoded.exp < Date.now()
    ) {
      return null;
    }
    return decoded.gid;
  } catch {
    return null;
  }
}

export interface GuestMigrationStats {
  migrated: boolean;
  conversationsMoved: number;
  resumesMoved: number;
  skillsMerged: number;
}

/**
 * Safely migrates eligible Guest Mode data (conversations, proposals, resumes,
 * storage objects, and non-duplicate profile details) to a verified email/phone user,
 * then deletes the temporary guest auth account.
 */
export async function migrateGuestDataToTargetUser(
  admin: SupabaseClient,
  guestUserId: string,
  targetUser: User
): Promise<GuestMigrationStats> {
  if (!guestUserId || guestUserId === targetUser.id) {
    return {
      migrated: false,
      conversationsMoved: 0,
      resumesMoved: 0,
      skillsMerged: 0,
    };
  }

  // CRITICAL SECURITY CHECK: Only allow migration FROM a genuine temporary Guest user.
  const { data: guestUserRes, error: guestLookupErr } =
    await admin.auth.admin.getUserById(guestUserId);
  if (guestLookupErr || !guestUserRes?.user || !isGuestUser(guestUserRes.user)) {
    return {
      migrated: false,
      conversationsMoved: 0,
      resumesMoved: 0,
      skillsMerged: 0,
    };
  }

  await ensureUserRecords(admin, targetUser);

  // 1. Move conversations, messages, proposals, feedback, and coaching modules
  const convRes = await admin
    .from("chat_conversations")
    .update({ user_id: targetUser.id })
    .eq("user_id", guestUserId)
    .select("id");
  const conversationsMoved = convRes.data?.length ?? 0;

  await admin
    .from("chat_messages")
    .update({ user_id: targetUser.id })
    .eq("user_id", guestUserId);

  await admin
    .from("profile_change_proposals")
    .update({ user_id: targetUser.id })
    .eq("user_id", guestUserId);

  await admin
    .from("chat_message_feedback")
    .update({ user_id: targetUser.id })
    .eq("user_id", guestUserId);

  const secondaryTables = [
    "career_roadmaps",
    "interview_sessions",
    "interview_turns",
    "communication_sessions",
    "skill_assessments",
    "experience_projects",
    "job_applications",
    "ai_usage_logs",
  ] as const;

  for (const table of secondaryTables) {
    await admin
      .from(table)
      .update({ user_id: targetUser.id })
      .eq("user_id", guestUserId);
  }

  // 2. Migrate resumes with unique title deduplication & non-destructive master preservation
  let resumesMoved = 0;
  const [{ data: targetResumes }, { data: guestResumes }] = await Promise.all([
    admin.from("resumes").select("title, is_master").eq("user_id", targetUser.id),
    admin.from("resumes").select("*").eq("user_id", guestUserId),
  ]);

  const targetTitles = ((targetResumes ?? []) as Array<{ title: string | null }>)
    .map((r) => r.title ?? "")
    .filter(Boolean);
  let targetHasMaster = ((targetResumes ?? []) as Array<{ is_master: boolean | null }>).some(
    (r) => Boolean(r.is_master)
  );

  for (const resume of (guestResumes ?? []) as Array<{
    id: string;
    title: string;
    is_master: boolean;
    source_file_path?: string | null;
    source_file_name?: string | null;
  }>) {
    const uniqueTitle = pickUniqueTitle(resume.title, targetTitles);
    targetTitles.push(uniqueTitle);

    const shouldBeMaster = Boolean(resume.is_master) && !targetHasMaster;
    if (shouldBeMaster) targetHasMaster = true;

    let newStoragePath = resume.source_file_path ?? null;
    if (resume.source_file_path) {
      const filePart =
        resume.source_file_name ||
        resume.source_file_path.split("/").pop() ||
        `${Date.now()}-resume`;
      const destPath = `${targetUser.id}/resumes/${Date.now()}-${filePart}`;
      const copyRes = await admin.storage
        .from(STORAGE_BUCKET)
        .copy(resume.source_file_path, destPath);
      if (!copyRes.error) {
        newStoragePath = destPath;
        await admin.storage.from(STORAGE_BUCKET).remove([resume.source_file_path]);
      }
    }

    const { error: moveErr } = await admin
      .from("resumes")
      .update({
        user_id: targetUser.id,
        title: uniqueTitle,
        is_master: shouldBeMaster,
        ...(newStoragePath ? { source_file_path: newStoragePath } : {}),
      })
      .eq("id", resume.id)
      .eq("user_id", guestUserId);

    if (!moveErr) {
      resumesMoved += 1;
    }
  }

  // 3. Merge candidate_profiles into empty target fields only (never overwrite existing email profile)
  const [{ data: guestProfile }, { data: targetProfile }] = await Promise.all([
    admin.from("candidate_profiles").select("*").eq("user_id", guestUserId).maybeSingle(),
    admin.from("candidate_profiles").select("*").eq("user_id", targetUser.id).maybeSingle(),
  ]);

  if (guestProfile && targetProfile) {
    const patch: Record<string, unknown> = {};
    const scalarFields = [
      "full_name",
      "phone",
      "city",
      "state",
      "headline",
      "summary",
      "career_goals",
      "experience_level",
    ] as const;
    for (const f of scalarFields) {
      if (!targetProfile[f] && guestProfile[f]) {
        patch[f] = guestProfile[f];
      }
    }
    for (const arrField of [
      "target_roles",
      "preferred_locations",
      "qualifications",
      "languages_known",
    ] as const) {
      const targetArr = Array.isArray(targetProfile[arrField])
        ? targetProfile[arrField]
        : [];
      const guestArr = Array.isArray(guestProfile[arrField])
        ? guestProfile[arrField]
        : [];
      if (targetArr.length === 0 && guestArr.length > 0) {
        patch[arrField] = guestArr;
      }
    }
    if (Object.keys(patch).length > 0) {
      await admin
        .from("candidate_profiles")
        .update(patch)
        .eq("user_id", targetUser.id);
    }
  }

  // Merge skills without duplicates
  let skillsMerged = 0;
  const [{ data: guestSkills }, { data: targetSkills }] = await Promise.all([
    admin.from("candidate_skills").select("*").eq("user_id", guestUserId),
    admin.from("candidate_skills").select("name").eq("user_id", targetUser.id),
  ]);
  const existingSkillNames = new Set(
    ((targetSkills ?? []) as Array<{ name: string }>).map((s) =>
      s.name.trim().toLowerCase()
    )
  );
  for (const sk of (guestSkills ?? []) as Array<{
    name: string;
    category?: string;
    proficiency?: string;
  }>) {
    if (!existingSkillNames.has(sk.name.trim().toLowerCase())) {
      await admin.from("candidate_skills").insert({
        user_id: targetUser.id,
        name: sk.name,
        category: sk.category ?? "technical",
        proficiency: sk.proficiency ?? "beginner",
      });
      existingSkillNames.add(sk.name.trim().toLowerCase());
      skillsMerged += 1;
    }
  }

  // Merge education, experiences, and projects without duplicates
  const [{ data: gEdu }, { data: tEdu }] = await Promise.all([
    admin.from("candidate_education").select("*").eq("user_id", guestUserId),
    admin.from("candidate_education").select("degree, institution").eq("user_id", targetUser.id),
  ]);
  const existingEduKeys = new Set(
    ((tEdu ?? []) as Array<{ degree: string; institution: string }>).map(
      (e) => `${e.degree.toLowerCase()}::${e.institution.toLowerCase()}`
    )
  );
  for (const edu of (gEdu ?? []) as Array<Record<string, unknown>>) {
    const key = `${String(edu.degree ?? "").toLowerCase()}::${String(
      edu.institution ?? ""
    ).toLowerCase()}`;
    if (!existingEduKeys.has(key)) {
      const rest = { ...edu };
      delete rest.id;
      await admin
        .from("candidate_education")
        .insert({ ...rest, user_id: targetUser.id });
      existingEduKeys.add(key);
    }
  }

  const [{ data: gExp }, { data: tExp }] = await Promise.all([
    admin.from("candidate_experiences").select("*").eq("user_id", guestUserId),
    admin.from("candidate_experiences").select("title, organization").eq("user_id", targetUser.id),
  ]);
  const existingExpKeys = new Set(
    ((tExp ?? []) as Array<{ title: string; organization: string }>).map(
      (e) => `${e.title.toLowerCase()}::${e.organization.toLowerCase()}`
    )
  );
  for (const exp of (gExp ?? []) as Array<Record<string, unknown>>) {
    const key = `${String(exp.title ?? "").toLowerCase()}::${String(
      exp.organization ?? ""
    ).toLowerCase()}`;
    if (!existingExpKeys.has(key)) {
      const rest = { ...exp };
      delete rest.id;
      await admin
        .from("candidate_experiences")
        .insert({ ...rest, user_id: targetUser.id });
      existingExpKeys.add(key);
    }
  }

  const [{ data: gProj }, { data: tProj }] = await Promise.all([
    admin.from("candidate_projects").select("*").eq("user_id", guestUserId),
    admin.from("candidate_projects").select("title").eq("user_id", targetUser.id),
  ]);
  const existingProjKeys = new Set(
    ((tProj ?? []) as Array<{ title: string }>).map((p) => p.title.toLowerCase())
  );
  for (const proj of (gProj ?? []) as Array<Record<string, unknown>>) {
    const key = String(proj.title ?? "").toLowerCase();
    if (!existingProjKeys.has(key)) {
      const rest = { ...proj };
      delete rest.id;
      await admin
        .from("candidate_projects")
        .insert({ ...rest, user_id: targetUser.id });
      existingProjKeys.add(key);
    }
  }

  // Copy language preference if guest picked a non-default language and target is default
  const [{ data: gSettings }, { data: tSettings }] = await Promise.all([
    admin.from("user_settings").select("*").eq("user_id", guestUserId).maybeSingle(),
    admin.from("user_settings").select("*").eq("user_id", targetUser.id).maybeSingle(),
  ]);
  if (gSettings && tSettings) {
    await admin
      .from("user_settings")
      .update({
        dpdp_consent_accepted: true,
        dpdp_consent_accepted_at:
          tSettings.dpdp_consent_accepted_at ?? new Date().toISOString(),
        ...(tSettings.preferred_language === "en" && gSettings.preferred_language !== "en"
          ? { preferred_language: gSettings.preferred_language }
          : {}),
      })
      .eq("user_id", targetUser.id);
  }

  // 4. Clean up remaining guest profile rows & temporary guest auth user
  await admin.auth.admin.deleteUser(guestUserId);

  return {
    migrated: true,
    conversationsMoved,
    resumesMoved,
    skillsMerged,
  };
}
