import { NextResponse } from "next/server";

export const runtime = "nodejs";

export async function GET() {
  return NextResponse.json({
    status: "ok",
    service: "AegisPR Multi-Agent Security Auditor",
    serverKeyConfigured: Boolean(process.env.GEMINI_API_KEY?.trim()),
    primaryModel: process.env.GEMINI_PRIMARY_MODEL || "gemini-3.5-flash-lite",
    fallbackModel: process.env.GEMINI_FALLBACK_MODEL || "gemini-3.1-flash-lite",
    rateLimitPerHour: Number(process.env.RATE_LIMIT_MAX_PER_HOUR || 15),
    timestamp: new Date().toISOString(),
  });
}
