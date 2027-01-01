// The first import of the page: a fault while the rest of it starts is heard too.
import { accountLink } from "./accountLink.ts";
import { startFaultReports } from "./faultReports.ts";

if (!accountLink) startFaultReports();
