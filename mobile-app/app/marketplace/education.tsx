/** Courses sold by listed companies, from GET /api/marketplace/products. */
import React from "react";
import { ScreenHeader } from "../../src/components/ScreenHeader";
import { ProductList } from "../../src/components/marketplace/ProductList";
import { Body, Page, Panel } from "../../src/components/marketplace/ui";

export default function EducationScreen() {
  return (
    <Page header={<ScreenHeader title="Credit Education" />}>
      <Body>Credit and money courses sold by outside providers.</Body>
      <ProductList
        category="education"
        loadingLabel="Loading courses"
        errorMessage="We could not load the courses, so we cannot say what is on offer."
        empty={
          <Panel title="No courses are listed yet">
            <Body>When a provider lists a course, it appears here.</Body>
          </Panel>
        }
      />
      <Panel title="Fynvita guides">
        <Body>Fynvita has not published its own guides yet.</Body>
      </Panel>
    </Page>
  );
}
