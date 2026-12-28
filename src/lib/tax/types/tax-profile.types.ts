/**
 * Tax Profile Types
 *
 * Defines the user's tax situation including income, filing status,
 * dependents, and tax-advantaged accounts.
 */

// ============================================================================
// ENUMS
// ============================================================================

export enum FilingStatus {
  SINGLE = "single",
  MARRIED_FILING_JOINTLY = "married_filing_jointly",
  MARRIED_FILING_SEPARATELY = "married_filing_separately",
  HEAD_OF_HOUSEHOLD = "head_of_household",
  QUALIFYING_SURVIVING_SPOUSE = "qualifying_surviving_spouse",
}

export enum BusinessType {
  NONE = "none",
  SOLE_PROPRIETORSHIP = "sole_proprietorship",
  LLC_SINGLE_MEMBER = "llc_single_member",
  LLC_MULTI_MEMBER = "llc_multi_member",
  S_CORPORATION = "s_corporation",
  C_CORPORATION = "c_corporation",
  PARTNERSHIP = "partnership",
}

export enum TaxAccountType {
  TRADITIONAL_401K = "traditional_401k",
  ROTH_401K = "roth_401k",
  TRADITIONAL_IRA = "traditional_ira",
  ROTH_IRA = "roth_ira",
  SEP_IRA = "sep_ira",
  SIMPLE_IRA = "simple_ira",
  HSA = "hsa",
  FSA = "fsa",
  DCFSA = "dcfsa",
  PLAN_529 = "529",
  TAXABLE_BROKERAGE = "taxable_brokerage",
  ESPP = "espp",
}

export enum OptimizationGoal {
  MINIMIZE_CURRENT_YEAR = "minimize_current_year",
  MINIMIZE_LIFETIME = "minimize_lifetime",
  BALANCED = "balanced",
  MAXIMIZE_RETIREMENT = "maximize_retirement",
}

// ============================================================================
// INTERFACES
// ============================================================================

export interface Dependent {
  id: string;
  name: string;
  relationship: "child" | "parent" | "other";
  dateOfBirth: Date;
  isStudent: boolean;
  livesWithUser: boolean;
  hasDisability: boolean;
}

export interface IncomeSource {
  id: string;
  type:
    | "w2"
    | "self_employment"
    | "investment"
    | "rental"
    | "retirement"
    | "other";
  name: string;
  annualAmount: number;
  isRecurring: boolean;
  taxWithheld?: number;
}

export interface TaxAccount {
  id: string;
  userId: string;
  accountType: TaxAccountType;
  institutionName: string;
  accountName: string;
  currentBalance: number;
  ytdContribution: number;
  contributionLimit: number;
  employerMatch?: number;
  employerMatchPercent?: number;
  vestingPercent?: number;
  isLinked: boolean;
  plaidAccountId?: string;
  createdAt: Date;
  updatedAt: Date;
}

export interface TaxProfile {
  id: string;
  userId: string;
  taxYear: number;

  // Filing Information
  filingStatus: FilingStatus;
  stateOfResidence: string; // 2-letter state code
  cityOfResidence?: string; // For city taxes (NYC, etc.)

  // Income Information
  grossIncome: number;
  w2Income: number;
  selfEmploymentIncome: number;
  investmentIncome: number;
  dividendIncome: number;
  interestIncome: number;
  capitalGainsShortTerm: number;
  capitalGainsLongTerm: number;
  rentalIncome: number;
  retirementIncome: number;
  otherIncome: number;

  // Tax Withholding
  federalWithheld: number;
  stateWithheld: number;
  estimatedPayments: number;

  // Dependents
  dependents: Dependent[];

  // Employment & Business
  isEmployed: boolean;
  isSelfEmployed: boolean;
  businessType: BusinessType;
  homeOfficeSqft?: number;
  totalHomeSqft?: number;

  // Deductions
  mortgageInterest: number;
  propertyTaxes: number;
  stateTaxesPaid: number;
  charitableDonations: number;
  medicalExpenses: number;
  studentLoanInterest: number;
  educatorExpenses: number;

  // Health Insurance
  hasHdhp: boolean; // High Deductible Health Plan (for HSA eligibility)
  healthInsuranceType:
    | "employer"
    | "marketplace"
    | "private"
    | "medicare"
    | "medicaid"
    | "none";

  // Retirement Accounts.
  // NOTE: no account-level linkage table exists in the schema yet (no
  // institution, balance, employer-match, vesting, or Plaid data source) —
  // this is always [] today. That is a structural gap, not a per-user empty
  // state; see ACCOUNT_LEVEL_DATA_AVAILABLE in the tax API routes that build
  // TaxProfile from the database.
  accounts: TaxAccount[];

  // Current Year Contributions
  ytd401kContribution: number;
  ytdIraContribution: number;
  ytdRothIraContribution: number;
  ytdHsaContribution: number;
  ytdCharitableGiving: number;

  // Age & Retirement
  age?: number; // Current age (for catch-up contribution eligibility)
  targetRetirementAge?: number; // Target retirement age (default: 65)
  expectedAnnualReturnRate?: number; // Expected annual investment return (default: 0.07)

  // Preferences
  optimizationGoal: OptimizationGoal;
  riskTolerance: "conservative" | "moderate" | "aggressive";

  // Metadata
  createdAt: Date;
  updatedAt: Date;
  lastAnalyzedAt?: Date;
}

export interface CreateTaxProfileInput {
  taxYear?: number;
  filingStatus: FilingStatus;
  stateOfResidence: string;
  grossIncome: number;
  w2Income?: number;
  selfEmploymentIncome?: number;
  investmentIncome?: number;
  dependents?: Dependent[];
  isSelfEmployed?: boolean;
  businessType?: BusinessType;
  hasHdhp?: boolean;
  optimizationGoal?: OptimizationGoal;
}

export type UpdateTaxProfileInput = Partial<
  Omit<TaxProfile, "id" | "userId" | "createdAt" | "updatedAt">
>;

// Contribution limits, standard deductions and income thresholds are per year:
// see getFederalTaxFigures in ../federal-tax-figures.
