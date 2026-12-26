import { redirect } from "next/navigation";

export default async function Page({ params }: PageProps<"/w/[wid]">) {
  redirect(`/w/${(await params).wid}/today`);
}
