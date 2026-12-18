import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response(null, { headers: corsHeaders });
  }

  try {
    const authHeader = req.headers.get("Authorization");
    if (!authHeader) throw new Error("No authorization header");

    const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
    const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
    const anonKey = Deno.env.get("SUPABASE_ANON_KEY")!;

    // Verify user is admin
    const userClient = createClient(supabaseUrl, anonKey, {
      global: { headers: { Authorization: authHeader } },
    });
    const { data: { user }, error: userError } = await userClient.auth.getUser();
    if (userError || !user) throw new Error("Unauthorized");

    // Admin Premium only (20261218220000_admin_premium_is_the_owner.sql).
    const { data: isPremium } = await userClient.rpc("is_owner", { _uid: user.id });
    if (!isPremium) throw new Error("Admin Premium required");

    // Use service role to delete everything
    const adminClient = createClient(supabaseUrl, serviceRoleKey);

    const deleteAll = async (table: string) => {
      const { error } = await adminClient.from(table).delete().neq("id", "00000000-0000-0000-0000-000000000000");
      if (error) {
        return new Response(
          JSON.stringify({ error: `Failed to delete ${table}: ${error.message || error.details || JSON.stringify(error)}` }),
          { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } },
        );
      }
      return null;
    };

    // Delete in dependency order
    let deleteResult;
    deleteResult = await deleteAll("wo_messages"); if (deleteResult) return deleteResult;
    deleteResult = await deleteAll("wo_photos"); if (deleteResult) return deleteResult;
    deleteResult = await deleteAll("parts_used"); if (deleteResult) return deleteResult;
    deleteResult = await deleteAll("work_orders"); if (deleteResult) return deleteResult;
    deleteResult = await deleteAll("engineer_scores"); if (deleteResult) return deleteResult;

    return new Response(JSON.stringify({ success: true }), {
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    return new Response(JSON.stringify({ error: message }), {
      status: 400,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }
});
