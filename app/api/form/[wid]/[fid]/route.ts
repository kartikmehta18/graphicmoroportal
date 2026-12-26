import { readForm, submitForm } from "@/lib/server/forms";
import { respond } from "@/lib/server/http";

interface Context { params: Promise<{ wid: string; fid: string }> }
/** Open to people without an account. See lib/server/forms.ts for what they can reach. */
const sealed = async (work: () => Promise<unknown>) => {
  const res = await respond(work);
  res.headers.set("Cache-Control", "no-store");
  res.headers.set("X-Robots-Tag", "noindex");
  return res;
};

export const GET = async (_req: Request, { params }: Context) => {
  const { wid, fid } = await params;
  return sealed(() => readForm(wid, fid));
};
export const POST = async (req: Request, { params }: Context) => {
  const { wid, fid } = await params;
  return sealed(() => submitForm(wid, fid, req));
};
