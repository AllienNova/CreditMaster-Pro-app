import { Check, Minus } from "lucide-react";

const ROWS: Array<{
	capability: string;
	fynvita: boolean;
	creditApps: boolean;
	budgetApps: boolean;
	tradingApps: boolean;
}> = [
	{
		capability: "3-Bureau Credit Monitoring & FCRA Dispute Drafts",
		fynvita: true,
		creditApps: true,
		budgetApps: false,
		tradingApps: false,
	},
	{
		capability: "Plaid Cash Flow, Budgets & Debt Payoff Plans",
		fynvita: true,
		creditApps: false,
		budgetApps: true,
		tradingApps: false,
	},
	{
		capability: "Portfolio Analytics, Paper & Live Brokerage Trading",
		fynvita: true,
		creditApps: false,
		budgetApps: false,
		tradingApps: true,
	},
	{
		capability: "Student Loan IDR/PSLF & Tax Scenario Tools",
		fynvita: true,
		creditApps: false,
		budgetApps: false,
		tradingApps: false,
	},
	{
		capability: "Shared Family Goals with Private Member Dashboards",
		fynvita: true,
		creditApps: false,
		budgetApps: true,
		tradingApps: false,
	},
];

function Cell({ included, highlight }: { included: boolean; highlight?: boolean }) {
	if (included) {
		return (
			<>
				<span
					aria-hidden="true"
					className={`inline-flex items-center justify-center w-6 h-6 rounded-full ${
						highlight
							? "bg-emerald-700 text-white"
							: "bg-gray-200 dark:bg-slate-700 text-gray-800 dark:text-slate-100"
					}`}
				>
					<Check className="w-3.5 h-3.5" />
				</span>
				<span className="sr-only">Included</span>
			</>
		);
	}
	return (
		<>
			<span
				aria-hidden="true"
				className="inline-flex items-center justify-center w-6 h-6 text-gray-500 dark:text-slate-400"
			>
				<Minus className="w-4 h-4" />
			</span>
			<span className="sr-only">Not typically included</span>
		</>
	);
}

export default function CompetitorComparison() {
	return (
		<div
			tabIndex={0}
			role="region"
			aria-label="Platform capability comparison table"
			className="relative overflow-x-auto rounded-2xl border border-gray-200 dark:border-slate-700 bg-white dark:bg-slate-900 focus-visible:outline focus-visible:outline-2 focus-visible:outline-emerald-700"
		>
			<table className="w-full min-w-[640px] text-left border-collapse">
				<thead>
					<tr className="border-b border-gray-200 dark:border-slate-700 bg-gray-50 dark:bg-slate-800/70">
						<th className="py-4 px-5 text-sm font-semibold text-gray-900 dark:text-white">
							Capability
						</th>
						<th className="py-4 px-4 text-center text-sm font-bold text-emerald-700 dark:text-emerald-400">
							Fynvita
						</th>
						<th className="py-4 px-4 text-center text-sm font-semibold text-gray-700 dark:text-slate-300">
							Credit-Only Apps
						</th>
						<th className="py-4 px-4 text-center text-sm font-semibold text-gray-700 dark:text-slate-300">
							Budgeting Apps
						</th>
						<th className="py-4 px-4 text-center text-sm font-semibold text-gray-700 dark:text-slate-300">
							Brokerage Apps
						</th>
					</tr>
				</thead>
				<tbody className="divide-y divide-gray-200 dark:divide-slate-700">
					{ROWS.map((row) => (
						<tr key={row.capability}>
							<td className="py-3.5 px-5 text-sm font-medium text-gray-900 dark:text-slate-100">
								{row.capability}
							</td>
							<td className="py-3.5 px-4 text-center bg-emerald-50/40 dark:bg-emerald-950/20">
								<Cell included={row.fynvita} highlight />
							</td>
							<td className="py-3.5 px-4 text-center">
								<Cell included={row.creditApps} />
							</td>
							<td className="py-3.5 px-4 text-center">
								<Cell included={row.budgetApps} />
							</td>
							<td className="py-3.5 px-4 text-center">
								<Cell included={row.tradingApps} />
							</td>
						</tr>
					))}
				</tbody>
			</table>
		</div>
	);
}
