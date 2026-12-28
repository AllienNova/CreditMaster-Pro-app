import { TourStep } from "../OnboardingTour";

export const dashboardTourSteps: TourStep[] = [
  {
    target: '[data-tour="welcome"]',
    title: "Welcome to Fynvita",
    content: "A short tour of the main screens. You can close it at any time.",
    placement: "bottom",
  },
  {
    target: '[data-tour="credit-score"]',
    title: "Your Credit Dashboard",
    content:
      "Your credit overview. Fynvita cannot get a score from the credit bureaus yet, so this stays empty until one is on file.",
    placement: "bottom",
  },
  {
    target: '[data-tour="ai-tools"]',
    title: "Tools",
    content:
      "Draft a dispute letter, compare student loan options, or ask the assistant a question.",
    placement: "bottom",
  },
  {
    target: '[data-tour="disputes"]',
    title: "Dispute Tracking",
    content:
      "The disputes you have recorded, with the status of each. You mail the letters yourself.",
    placement: "bottom",
  },
  {
    target: '[data-tour="strategies"]',
    title: "Strategies",
    content:
      "Ideas based on what you have entered. They are suggestions, not a promise of a result.",
    placement: "bottom",
  },
  {
    target: '[data-tour="quick-actions"]',
    title: "Quick Actions",
    content: "Shortcuts to common tasks.",
    placement: "top",
  },
  {
    target: '[data-tour="student-loan"]',
    title: "Student loans",
    content:
      "Compare repayment options using the loan details you enter. Your loan servicer decides what you qualify for.",
    placement: "top",
  },
  {
    target: '[data-tour="get-started"]',
    title: "Start here",
    content: "Pick one thing to work on first.",
    placement: "left",
  },
];

export const aiToolsTourSteps: TourStep[] = [
  {
    target: '[data-tour="ai-chat"]',
    title: "Assistant",
    content:
      "Ask a question about credit, budgeting or your rights. Check important answers against an official source.",
    placement: "bottom",
  },
  {
    target: '[data-tour="dispute-generator"]',
    title: "Dispute Letter Generator",
    content:
      "Draft a letter about an item you believe is wrong. Read it, correct it and mail it yourself.",
    placement: "bottom",
  },
  {
    target: '[data-tour="credit-analyzer"]',
    title: "Credit Report Analyzer",
    content:
      "Look through the report details you provide for items worth checking.",
    placement: "bottom",
  },
  {
    target: '[data-tour="loan-calculator"]',
    title: "Student Loan Strategy Calculator",
    content:
      "Enter your loan details to compare repayment options. The results are estimates.",
    placement: "bottom",
  },
];

export const creditRepairTourSteps: TourStep[] = [
  {
    target: '[data-tour="disputes-list"]',
    title: "Your Disputes",
    content:
      "All your credit disputes are listed here. You can filter by status, bureau, and date to track your progress.",
    placement: "bottom",
  },
  {
    target: '[data-tour="create-dispute"]',
    title: "Create New Dispute",
    content: "Record a new dispute and draft a letter for it.",
    placement: "left",
  },
  {
    target: '[data-tour="dispute-status"]',
    title: "Dispute Status",
    content:
      "Each dispute shows its current status: Draft, Sent, Under Review, Resolved, or Rejected. Click on any dispute to see details.",
    placement: "right",
  },
  {
    target: '[data-tour="success-rate"]',
    title: "Dispute outcomes",
    content: "Track how your disputes are resolving, as each bureau responds.",
    placement: "top",
  },
];

export const firstDisputeTourSteps: TourStep[] = [
  {
    target: '[data-tour="dispute-form"]',
    title: "Dispute Information",
    content:
      "Fill in the details about the item you want to dispute. Be as specific as possible so the bureau can tell which item you mean.",
    placement: "right",
  },
  {
    target: '[data-tour="bureau-select"]',
    title: "Select Bureau",
    content:
      "Choose which credit bureau to dispute with: Experian, Equifax, or TransUnion. You can dispute the same item with multiple bureaus.",
    placement: "bottom",
  },
  {
    target: '[data-tour="item-type"]',
    title: "Item Type",
    content:
      "Select the type of item: Account, Inquiry, Public Record, or Collection. This shapes the wording of the letter.",
    placement: "bottom",
  },
  {
    target: '[data-tour="dispute-reason"]',
    title: "Dispute Reason",
    content:
      "Choose your reason for disputing: Not Mine, Incorrect Information, Paid/Closed, or Other. Choose the one that is true.",
    placement: "bottom",
  },
  {
    target: '[data-tour="generate-button"]',
    title: "Draft the letter",
    content: "Create a draft. Read it before you use it.",
    placement: "top",
  },
];
