import { redirect } from "next/navigation";
import { getSession } from "@/lib/session";
import { AccountSettings } from "@/components/account-settings";

export default async function AccountPage() {
  const session = await getSession();
  if (!session) redirect("/login");

  return <AccountSettings locale={session.user.locale} />;
}
