import { NextResponse } from "next/server";
import { LlmServiceError, resolveProviderConfig } from "@/lib/llm/providers";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const config = resolveProviderConfig();
    return NextResponse.json(
      {
        ok: true,
        providerConfigured: config !== null,
        provider: config?.provider ?? null,
      },
      { status: 200, headers: { "Cache-Control": "no-store" } },
    );
  } catch (error) {
    if (error instanceof LlmServiceError) {
      return NextResponse.json(
        {
          ok: false,
          providerConfigured: false,
          provider: null,
          errorCode: error.code,
        },
        { status: 503, headers: { "Cache-Control": "no-store" } },
      );
    }
    return NextResponse.json(
      { ok: false, providerConfigured: false, provider: null },
      { status: 500, headers: { "Cache-Control": "no-store" } },
    );
  }
}
