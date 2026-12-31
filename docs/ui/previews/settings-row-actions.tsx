import {
  GithubLogoIcon,
  GoogleLogoIcon,
  LinkBreakIcon,
  LinkIcon,
} from "@phosphor-icons/react/ssr";
import {
  ActionSwapIcon,
  ActionSwapText,
} from "@vitnode/core/components/ui/action-swap";
import { Button } from "@vitnode/core/components/ui/button";
import {
  Card,
  CardFooter,
  CardHeader,
  CardPanel,
  CardTitle,
} from "@vitnode/core/components/ui/card";
import { SettingsRow } from "@vitnode/core/components/ui/settings-row";
import React from "react";

const PROVIDERS = [
  { account: "mayachen", icon: GithubLogoIcon, name: "GitHub" },
  { account: "maya@example.com", icon: GoogleLogoIcon, name: "Google" },
];

const SettingsRowActionsPreview = () => {
  const [linked, setLinked] = React.useState(["GitHub"]);

  return (
    <Card className="not-prose w-full" variant="secondary">
      <CardHeader>
        <CardTitle render={<h3 />}>Sign-in methods</CardTitle>
      </CardHeader>
      <CardPanel className="px-4" render={<ul />}>
        {PROVIDERS.map(provider => {
          const isLinked = linked.includes(provider.name);

          return (
            <SettingsRow
              description={
                isLinked ? `Linked as ${provider.account}` : "Not linked"
              }
              key={provider.name}
              label={provider.name}
              media={
                <span className="bg-background grid size-8 place-items-center rounded-lg border">
                  <provider.icon
                    aria-hidden
                    className="size-4"
                    weight="duotone"
                  />
                </span>
              }
            >
              <Button
                aria-label={`${isLinked ? "Unlink" : "Link"} ${provider.name}`}
                onClick={() =>
                  setLinked(current =>
                    isLinked
                      ? current.filter(name => name !== provider.name)
                      : [...current, provider.name],
                  )
                }
                size="sm"
                variant="outline"
              >
                <ActionSwapIcon value={isLinked ? "unlink" : "link"}>
                  {isLinked ? (
                    <LinkBreakIcon aria-hidden weight="duotone" />
                  ) : (
                    <LinkIcon aria-hidden weight="duotone" />
                  )}
                </ActionSwapIcon>
                <ActionSwapText value={isLinked ? "unlink" : "link"}>
                  {isLinked ? "Unlink" : "Link"}
                </ActionSwapText>
              </Button>
            </SettingsRow>
          );
        })}
      </CardPanel>
      <CardFooter>Changes apply only to this preview.</CardFooter>
    </Card>
  );
};

export default SettingsRowActionsPreview;
