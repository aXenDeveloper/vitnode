import { CompassIcon } from "@phosphor-icons/react/ssr";
import { createFileRoute } from "@tanstack/react-router";
import { FeatureHighlights, Hero, HomeLayout, HomeSections, Visit } from "@vitnode/core/tanstack/home";
import { pageHead } from "@vitnode/core/tanstack/metadata";

import { home } from "@/home";

export const Route = createFileRoute("/_main/")({
  head: () => pageHead({ home: true, robots: "index, follow" }),
  component: HomePage,
});

// The texts are in src/home.ts. Add your own sections anywhere in here.
function HomePage() {
  return (
    <HomeLayout>
      <Hero
        {...home}
        links={[{ href: "/discover", icon: CompassIcon, label: "See what’s new" }]}
      />
      <FeatureHighlights />
      <HomeSections sections={home.sections} />
      <Visit {...home.visit} />
    </HomeLayout>
  );
}
