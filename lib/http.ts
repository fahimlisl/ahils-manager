import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";

export class HttpError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
  }
}
export function ok<T>(data: T, status = 200) {
  return NextResponse.json({ data }, { status, headers: { "Cache-Control": "no-store" } });
}
export async function route(fn: () => Promise<Response>) {
  try {
    return await fn();
  } catch (error) {
    const duplicate =
      typeof error === "object" && error !== null && "code" in error && error.code === 11000;
    const validation = error instanceof z.ZodError;
    const status =
      error instanceof HttpError ? error.status : duplicate ? 409 : validation ? 400 : 503;
    const message =
      error instanceof HttpError
        ? error.message
        : duplicate
          ? "A record with that phone number already exists."
          : validation
            ? (error.issues[0]?.message ?? "Invalid input.")
            : "The service is temporarily unavailable. Please try again.";
    if (status === 503 && !(error instanceof HttpError))
      console.error(
        "Ahil's manager API error:",
        error instanceof Error ? error.name : "Unknown error",
      );
    return NextResponse.json(
      { error: { message } },
      {
        status,
        headers: {
          "Cache-Control": "no-store",
          ...(status === 429 ? { "Retry-After": "900" } : {}),
        },
      },
    );
  }
}
export function assertSameOrigin(req: NextRequest) {
  const origin = req.headers.get("origin");
  const configured = [
    process.env.APP_ORIGIN,
    process.env.VERCEL_URL && `https://${process.env.VERCEL_URL}`,
    process.env.VERCEL_BRANCH_URL && `https://${process.env.VERCEL_BRANCH_URL}`,
  ].filter(Boolean);
  const exact = origin && configured.includes(origin);
  const local =
    process.env.NODE_ENV !== "production" &&
    origin &&
    (origin === req.nextUrl.origin ||
      origin === `https://${req.headers.get("host")}` ||
      origin === `https://${req.headers.get("x-forwarded-host")}`);
  if (req.headers.get("sec-fetch-site") && req.headers.get("sec-fetch-site") !== "same-origin")
    throw new HttpError(403, "This request must come from Ahil's manager.");
  if (!exact && !local) throw new HttpError(403, "This request must come from Ahil's manager.");
}
export async function json<T>(req: NextRequest, schema: z.ZodType<T>, max = 32_768): Promise<T> {
  if (req.headers.get("content-type")?.split(";")[0].trim().toLowerCase() !== "application/json")
    throw new HttpError(415, "Send JSON data.");
  if (Number(req.headers.get("content-length")) > max)
    throw new HttpError(413, "Request is too large.");
  const reader = req.body?.getReader();
  if (!reader) throw new HttpError(400, "Missing request body.");
  let length = 0;
  const decoder = new TextDecoder("utf-8", { fatal: true });
  let text = "";
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      length += value.byteLength;
      if (length > max) {
        await reader.cancel();
        throw new HttpError(413, "Request is too large.");
      }
      text += decoder.decode(value, { stream: true });
    }
    text += decoder.decode();
  } catch (error) {
    if (error instanceof HttpError) throw error;
    throw new HttpError(400, "Invalid request body.");
  }
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch {
    throw new HttpError(400, "Invalid JSON.");
  }
  return schema.parse(value);
}
