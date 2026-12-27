"use client";

import { useState } from "react";
import Link from "next/link";
import { pricingTiers, COMING_SOON_PLANS } from "@/lib/pricing";
import { CREDIT_COSTS } from "@/lib/credits/credit-costs";

type Audience = "individual" | "family";

const mappedTiers = pricingTiers.map((tier) => ({
	id: tier.id,
	name: tier.name,
	price: tier.priceNumber === 0 ? "$0" : `$${tier.price}`,
	description: tier.description,
	isFamily: tier.limits.users > 1,
	features: [
		`${tier.creditsPerMonth.toLocaleString("en-US")} AI credits/mo`,
		...(COMING_SOON_PLANS.has(tier.id)
			? [`Up to ${tier.limits.users} members — coming soon`]
			: tier.limits.users > 1
				? [`Up to ${tier.limits.users} members`, "Family dashboard & shared goals"]
				: tier.id === "free"
					? ["Every tool included", "No card required"]
					: [
							`≈ ${Math.floor(tier.creditsPerMonth / 50).toLocaleString("en-US")} dispute letters or ${Math.floor(tier.creditsPerMonth / 15).toLocaleString("en-US")} coach messages`,
						]),
	],
	cta:
		tier.id === "free"
			? "Get Started"
			: COMING_SOON_PLANS.has(tier.id)
				? "Join the waitlist"
				: `Choose ${tier.name}`,
	featured: Boolean(tier.popular),
	badge: tier.badge,
	href:
		tier.id === "free" || COMING_SOON_PLANS.has(tier.id)
			? "/auth/signup"
			: `/auth/signup?plan=${tier.id}`,
}));

export default function PricingSection() {
	const [audience, setAudience] = useState<Audience>("individual");
	const visiblePlans = mappedTiers.filter((p) =>
		audience === "family" ? p.isFamily : !p.isFamily,
	);

	return (
		<div>
			<div className="flex justify-center mb-10">
				<div
					role="tablist"
					aria-label="Plan category"
					className="inline-flex rounded-xl border border-gray-200 dark:border-slate-700 bg-white dark:bg-slate-800 p-1 shadow-sm"
				>
					<button
						role="tab"
						aria-selected={audience === "individual"}
						type="button"
						onClick={() => setAudience("individual")}
						className={`rounded-lg px-5 py-2 text-sm font-semibold transition-colors ${
							audience === "individual"
								? "bg-emerald-700 text-white"
								: "text-gray-700 dark:text-slate-200 hover:bg-gray-100 dark:hover:bg-slate-700"
						}`}
					>
						Individual Plans
					</button>
					<button
						role="tab"
						aria-selected={audience === "family"}
						type="button"
						onClick={() => setAudience("family")}
						className={`rounded-lg px-5 py-2 text-sm font-semibold transition-colors ${
							audience === "family"
								? "bg-emerald-700 text-white"
								: "text-gray-700 dark:text-slate-200 hover:bg-gray-100 dark:hover:bg-slate-700"
						}`}
					>
						Family Plans
					</button>
				</div>
			</div>

			<div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-6">
				{visiblePlans.map((plan) => (
					<div
						key={plan.name}
						className={`rounded-xl p-6 flex flex-col ${
							plan.featured
								? "bg-gray-900 text-white ring-2 ring-emerald-500 shadow-xl"
								: "bg-white dark:bg-slate-800 border border-gray-200 dark:border-slate-700 shadow-sm"
						}`}
					>
						{plan.featured && (
							<span className="inline-block self-start bg-emerald-700 text-white text-xs font-bold px-3 py-1 rounded-full mb-3">
								Recommended
							</span>
						)}
						{plan.badge && !plan.featured && (
							<span className="inline-block self-start bg-amber-100 text-amber-900 text-xs font-bold px-3 py-1 rounded-full mb-3">
								{plan.badge}
							</span>
						)}
						<h3
							className={`text-lg font-bold ${plan.featured ? "text-white" : "text-gray-900 dark:text-white"}`}
						>
							{plan.name}
						</h3>
						<div className="mt-3">
							<span
								className={`text-3xl font-bold tabular-nums ${plan.featured ? "text-white" : "text-gray-900 dark:text-white"}`}
							>
								{plan.price}
							</span>
							{plan.price !== "$0" && (
								<span
									className={`text-sm ${plan.featured ? "text-gray-300" : "text-gray-600 dark:text-slate-300"}`}
								>
									/mo
								</span>
							)}
						</div>
						<p
							className={`mt-2 text-sm ${plan.featured ? "text-gray-200" : "text-gray-600 dark:text-slate-300"}`}
						>
							{plan.description}
						</p>

						<ul className="mt-6 space-y-2.5 flex-grow">
							{plan.features.map((feature) => (
								<li
									key={feature}
									className={`flex items-start gap-2 text-sm ${
										plan.featured
											? "text-gray-200"
											: "text-gray-700 dark:text-slate-300"
									}`}
								>
									<svg
										className={`w-4 h-4 mt-0.5 flex-shrink-0 ${plan.featured ? "text-emerald-400" : "text-emerald-700 dark:text-emerald-400"}`}
										fill="currentColor"
										viewBox="0 0 20 20"
									>
										<path
											fillRule="evenodd"
											d="M16.707 5.293a1 1 0 010 1.414l-8 8a1 1 0 01-1.414 0l-4-4a1 1 0 011.414-1.414L8 12.586l7.293-7.293a1 1 0 011.414 0z"
											clipRule="evenodd"
										/>
									</svg>
									{feature}
								</li>
							))}
						</ul>

						<Link
							href={plan.href}
							className={`mt-6 block w-full py-3 text-center text-sm font-semibold rounded-lg transition-colors ${
								plan.featured
									? "bg-white text-gray-900 hover:bg-gray-100"
									: plan.name === "Free"
										? "bg-gray-100 text-gray-900 dark:text-white hover:bg-gray-200 dark:bg-slate-700 dark:hover:bg-slate-600"
										: "bg-emerald-700 text-white hover:bg-emerald-800"
							}`}
						>
							{plan.cta}
						</Link>
					</div>
				))}
			</div>

			<div className="mt-10 grid gap-6 rounded-2xl border border-gray-200 bg-white p-6 sm:grid-cols-[minmax(0,1fr)_minmax(0,2fr)] dark:border-slate-700 dark:bg-slate-800">
				<div>
					<h3 className="text-md font-bold text-gray-900 dark:text-white">
						What do credits buy?
					</h3>
					<p className="mt-1 text-sm text-gray-600 dark:text-slate-300">
						Every plan includes every tool. Credits are only used by AI features
						and reset monthly.
					</p>
				</div>
				<dl className="grid grid-cols-2 gap-4 sm:grid-cols-3">
					<div>
						<dt className="text-sm text-gray-600 dark:text-slate-400">
							Coach message
						</dt>
						<dd className="text-md font-bold tabular-nums text-gray-900 dark:text-white">
							{CREDIT_COSTS.chat_message} credits
						</dd>
					</div>
					<div>
						<dt className="text-sm text-gray-600 dark:text-slate-400">
							Dispute letter
						</dt>
						<dd className="text-md font-bold tabular-nums text-gray-900 dark:text-white">
							{CREDIT_COSTS.dispute_letter_single} credits
						</dd>
					</div>
					<div>
						<dt className="text-sm text-gray-600 dark:text-slate-400">
							Free plan, monthly
						</dt>
						<dd className="text-md font-bold tabular-nums text-gray-900 dark:text-white">
							≈ {Math.floor(500 / CREDIT_COSTS.chat_message)} messages
						</dd>
					</div>
				</dl>
			</div>
			<p className="mt-6 text-center text-sm">
				<Link
					href="/pricing"
					className="font-semibold text-emerald-700 underline underline-offset-4 dark:text-emerald-400"
				>
					Compare every plan and add-on
				</Link>
			</p>
		</div>
	);
}
