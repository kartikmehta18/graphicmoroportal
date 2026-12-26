import type { z } from "zod";
import { ApiError } from "./errors";

/** Runs a route and turns failures into { error } with a sentence the app can show. */
export async function respond(work: () => Promise<unknown>): Promise<Response> {
  try {
    return Response.json(await work());
  } catch (e) {
    if (e instanceof ApiError) {
      return Response.json({ error: e.message }, { status: e.status, headers: e.retryAfter ? { "Retry-After": String(e.retryAfter) } : undefined });
    }
    console.error("[api]", e);
    return Response.json({ error: "Something went wrong on the server. Try again in a moment." }, { status: 500 });
  }
}
export async function readBody<T>(req: Request, schema: z.ZodType<T>): Promise<T> {
  const parsed = schema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) throw new ApiError(400, "The request was incomplete. Reload the page and try again.");
  return parsed.data;
}
