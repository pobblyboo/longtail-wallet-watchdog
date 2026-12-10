import { NextResponse } from "next/server";
import { loadAllBriefs } from "@/lib/store";

/**
 * GET /api/briefs — list the latest stored brief per wallet (the brief
 * archive shown on the dashboard). Returns { briefs: { address: [brief, ...] } }.
 */
export async function GET() {
  const briefs = await loadAllBriefs();
  return NextResponse.json({ briefs });
}
