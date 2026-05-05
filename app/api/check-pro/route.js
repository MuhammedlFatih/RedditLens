import { supabaseAdmin } from "@/lib/supabase";

export async function POST(req) {
  const { user_id } = await req.json();

  if (!user_id) {
    return Response.json({ is_pro: false });
  }

  const { data, error } = await supabaseAdmin
    .from("profiles")
    .select("is_pro, pro_expires_at")
    .eq("id", user_id)
    .single();

  if (error || !data) {
    return Response.json({ is_pro: false });
  }

  // Süre dolmuşsa pro değil
  if (data.pro_expires_at && new Date(data.pro_expires_at) < new Date()) {
    return Response.json({ is_pro: false });
  }

  return Response.json({ is_pro: data.is_pro });
}