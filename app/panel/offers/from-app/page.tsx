import { BetaWorkspace } from "../../beta/workspace";
import { OffersAccess } from "../offers-access";

export default function FromAppPage() {
  return <OffersAccess><BetaWorkspace entryMode="app" /></OffersAccess>;
}
