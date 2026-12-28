/**
 * Marketplace: the tools and the outside-provider lists.
 *
 * It asks for nothing. The counts it used to show came from a route that sends
 * plain category names, so they could never appear.
 */
import React from "react";
import { ScreenHeader } from "../../src/components/ScreenHeader";
import { Body, Heading, LinkRow, Page } from "../../src/components/marketplace/ui";

export default function MarketplaceScreen() {
  return (
    <Page header={<ScreenHeader title="Marketplace" />}>
      <Body>
        Work out the cost of a loan or card, and see outside providers when they
        are listed.
      </Body>

      <Heading>Tools and comparisons</Heading>
      <LinkRow
        icon="calculator"
        title="Calculators"
        subtitle="Loan, card, mortgage and savings sums"
        href="/marketplace/calculators"
      />
      <LinkRow
        icon="card"
        title="Secured Cards"
        subtitle="What to check before you open one"
        href="/marketplace/secured-cards"
      />
      <LinkRow
        icon="git-merge"
        title="Debt Consolidation"
        subtitle="When one loan costs less, and when it does not"
        href="/marketplace/consolidation"
      />
      <LinkRow
        icon="document-text"
        title="Credit Analysis"
        subtitle="How to read your own report"
        href="/marketplace/analysis"
      />
      <LinkRow
        icon="people"
        title="Community"
        subtitle="Challenges to take on with other members"
        href="/marketplace/community"
      />

      <Heading>Outside providers</Heading>
      <Body>
        Fynvita does not check or endorse the companies listed here. Some
        sections have no listings yet.
      </Body>
      <LinkRow
        icon="eye"
        title="Monitoring Services"
        subtitle="Products that watch your credit reports"
        href="/marketplace/monitoring-services"
      />
      <LinkRow
        icon="school"
        title="Credit Education"
        subtitle="Credit and money courses"
        href="/marketplace/education"
      />
      <LinkRow
        icon="briefcase"
        title="Credit Attorneys"
        subtitle="Consumer-law firms"
        href="/marketplace/attorneys"
      />
      <LinkRow
        icon="construct"
        title="Credit Services"
        subtitle="Companies that offer to dispute errors for you"
        href="/marketplace/services"
      />
      <LinkRow
        icon="person"
        title="Credit Coaching"
        subtitle="Coaching with a person"
        href="/marketplace/coaching"
      />
      <LinkRow
        icon="swap-horizontal"
        title="Tradelines"
        subtitle="Paid places on someone else's card"
        href="/marketplace/tradelines"
      />
    </Page>
  );
}
