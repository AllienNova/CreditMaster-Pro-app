"use client";

import { useState } from "react";
import Link from "next/link";
import { FileSearch, Globe, Mic } from "lucide-react";

type ShowcaseTab = "voice" | "scanner" | "research";

const TABS: Array<{
	id: ShowcaseTab;
	label: string;
	model: string;
	headline: string;
	summary: string;
}> = [
	{
		id: "voice",
		label: "Live Voice Coach",
		model: "Gemini 4 Live",
		headline: "Talk through trade-offs hands-free.",
		summary:
			"Bidirectional voice coaching with background reasoning and instant interruption support — connected over short-lived ephemeral tokens.",
	},
	{
		id: "scanner",
		label: "Document Scan & Triage",
		model: "Gemini 4 + Decision 1",
		headline: "Scan a bill or letter, get calibrated routing.",
		summary:
			"Extracts dates, amounts, and account suffixes, then runs calibrated yes/no and urgency scoring so dispute or tax candidates surface clearly.",
	},
	{
		id: "research",
		label: "Grounded Research",
		model: "Gemini 4 + Google Search",
		headline: "Current rules with source links, not stale guesses.",
		summary:
			"Checks current IRS thresholds, federal student-loan deadlines, and savings rates with linked citations you can inspect.",
	},
];

export default function GeminiShowcase() {
	const [active, setActive] = useState<ShowcaseTab>("voice");
	const current = TABS.find((t) => t.id === active) ?? TABS[0];

	return (
		<div className="rounded-2xl border border-gray-200 dark:border-slate-700 bg-white dark:bg-slate-900 overflow-hidden shadow-sm">
			<div className="flex flex-wrap items-center justify-between gap-4 border-b border-gray-200 dark:border-slate-700 px-6 py-4 bg-gray-50 dark:bg-slate-800/70">
				<div
					role="tablist"
					aria-label="Gemini 4 capabilities preview"
					className="flex flex-wrap gap-2"
				>
					{TABS.map((tab) => {
						const isSelected = tab.id === active;
						return (
							<button
								key={tab.id}
								role="tab"
								aria-selected={isSelected}
								type="button"
								onClick={() => setActive(tab.id)}
								className={`inline-flex items-center gap-2 rounded-lg px-4 py-2 text-sm font-semibold transition-colors ${
									isSelected
										? "bg-emerald-700 text-white"
										: "bg-white dark:bg-slate-800 text-gray-800 dark:text-slate-200 border border-gray-200 dark:border-slate-600 hover:border-emerald-700"
								}`}
							>
								{tab.id === "voice" && <Mic className="w-4 h-4" />}
								{tab.id === "scanner" && <FileSearch className="w-4 h-4" />}
								{tab.id === "research" && <Globe className="w-4 h-4" />}
								<span>{tab.label}</span>
							</button>
						);
					})}
				</div>
				<span className="text-xs font-semibold uppercase tracking-wider text-gray-600 dark:text-slate-300">
					Illustrative example · {current.model}
				</span>
			</div>

			<div className="grid gap-8 p-6 sm:p-8 lg:grid-cols-12 items-start">
				<div className="lg:col-span-5 space-y-4">
					<h3 className="text-lg font-bold text-gray-900 dark:text-white">
						{current.headline}
					</h3>
					<p className="text-base text-gray-600 dark:text-slate-300 leading-relaxed">
						{current.summary}
					</p>
					<div className="pt-2">
						<Link
							href="/auth/signup"
							className="inline-flex items-center justify-center rounded-lg bg-emerald-700 hover:bg-emerald-800 px-5 py-2.5 text-sm font-semibold text-white transition-colors"
						>
							Try it in Fynvita
						</Link>
					</div>
				</div>

				<div className="lg:col-span-7 rounded-xl border border-gray-200 dark:border-slate-700 bg-gray-50 dark:bg-slate-800/60 p-5">
					{active === "voice" && (
						<div className="space-y-4">
							<div className="flex items-center justify-between text-xs text-gray-600 dark:text-slate-300">
								<span className="font-semibold text-gray-900 dark:text-white">
									Live session · Voice: Kore
								</span>
								<span className="rounded-full bg-emerald-100 dark:bg-emerald-900/50 text-emerald-800 dark:text-emerald-200 px-2.5 py-0.5 font-semibold">
									Connected
								</span>
							</div>
							<div className="ml-auto max-w-[85%] rounded-xl bg-gray-900 dark:bg-slate-700 px-4 py-3 text-sm text-white">
								“Should I pay off this $420 collection notice or put it toward
								my 24% APR card?”
							</div>
							<div className="max-w-[92%] rounded-xl border border-gray-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-4 py-3 text-sm text-gray-800 dark:text-slate-100 leading-relaxed">
								<p>
									Before paying the collection, check whether the billing dates
									match your records — you can draft a validation letter in
									Disputes first while keeping your checking buffer above $900.
								</p>
								<p className="mt-2 text-xs text-gray-600 dark:text-slate-400">
									Sample grounding: Checking ••4417 · Card ••8812 · Emergency
									target
								</p>
							</div>
						</div>
					)}

					{active === "scanner" && (
						<div className="space-y-4">
							<div className="flex items-center justify-between text-xs text-gray-600 dark:text-slate-300">
								<span className="font-semibold text-gray-900 dark:text-white">
									sample-collection-notice.pdf
								</span>
								<span>Extracted + Scored</span>
							</div>
							<dl className="grid grid-cols-3 gap-3 text-xs">
								<div className="rounded-lg bg-white dark:bg-slate-900 p-3 border border-gray-200 dark:border-slate-700">
									<dt className="text-gray-600 dark:text-slate-400">Amount</dt>
									<dd className="mt-1 font-bold text-gray-900 dark:text-white tabular-nums">
										$420.00
									</dd>
								</div>
								<div className="rounded-lg bg-white dark:bg-slate-900 p-3 border border-gray-200 dark:border-slate-700">
									<dt className="text-gray-600 dark:text-slate-400">
										FCRA Dispute Signal
									</dt>
									<dd className="mt-1 font-bold text-emerald-700 dark:text-emerald-400 tabular-nums">
										High · Draft ready
									</dd>
								</div>
								<div className="rounded-lg bg-white dark:bg-slate-900 p-3 border border-gray-200 dark:border-slate-700">
									<dt className="text-gray-600 dark:text-slate-400">
										Tax Deductible
									</dt>
									<dd className="mt-1 font-bold text-gray-900 dark:text-white">
										Low signal
									</dd>
								</div>
							</dl>
							<p className="text-xs text-gray-600 dark:text-slate-300">
								Routes directly to Dispute Composer or Tax Deductions — nothing
								is sent until you review and approve.
							</p>
						</div>
					)}

					{active === "research" && (
						<div className="space-y-4">
							<p className="text-sm font-semibold text-gray-900 dark:text-white">
								“What should I verify before PSLF recertification?”
							</p>
							<p className="text-sm text-gray-700 dark:text-slate-200 leading-relaxed">
								Confirm qualifying employment certification (ECF), check your
								IDR income-recertification date, and verify whether consolidating
								resets payment counts under current Department of Education
								rules.
							</p>
							<div className="flex flex-wrap gap-2 text-xs">
								<span className="rounded-full border border-gray-200 dark:border-slate-600 bg-white dark:bg-slate-900 px-3 py-1 font-medium text-blue-700 dark:text-blue-300">
									Source: studentaid.gov (sample citation)
								</span>
								<span className="rounded-full border border-gray-200 dark:border-slate-600 bg-white dark:bg-slate-900 px-3 py-1 font-medium text-blue-700 dark:text-blue-300">
									Source: irs.gov (sample citation)
								</span>
							</div>
						</div>
					)}
				</div>
			</div>
		</div>
	);
}
