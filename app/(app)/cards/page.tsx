import { getUser } from "@/lib/db";
import { MyCards } from "../my-cards";

export default async function Cards() {
  const user = await getUser();
  return (
    <div className="mx-auto flex w-full max-w-6xl flex-col gap-6 px-4 py-7 md:px-12">
      <h1 className="text-2xl leading-10 font-bold text-balance">Your cards</h1>
      <MyCards user={user} />
    </div>
  );
}
