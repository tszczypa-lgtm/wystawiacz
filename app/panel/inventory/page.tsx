import { AccountShell } from "../account-shell";
import { CombinedInventoryPanel } from "./combined-panel";

export default async function InventoryPage({ searchParams }: { searchParams: Promise<{ query?: string | string[] }> }) {
  const { query } = await searchParams;
  const initialQuery = typeof query === "string" ? query.slice(0, 100) : "";
  return <AccountShell active="/panel/inventory"><CombinedInventoryPanel key={initialQuery} initialQuery={initialQuery} /></AccountShell>;
}
