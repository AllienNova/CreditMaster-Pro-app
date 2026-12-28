/**
 * This screen answered a confirmed order with "Order Placed" and sent nothing.
 * Orders are placed from the trading chart, through the order sheet.
 */

import { Redirect } from "expo-router";

export default function InvestmentsTradingRedirect() {
  return <Redirect href="/trading/chart" />;
}
