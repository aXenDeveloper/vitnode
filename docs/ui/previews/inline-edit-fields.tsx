import {
  Card,
  CardHeader,
  CardPanel,
  CardTitle,
} from "@vitnode/core/components/ui/card";
import { InlineEdit } from "@vitnode/core/components/ui/inline-edit";
import React from "react";

const ROW = "grid gap-2 px-4 py-3 sm:grid-cols-[6.5rem_minmax(0,1fr)] sm:gap-3";

const InlineEditFieldsPreview = () => {
  const [name, setName] = React.useState("Noah Patel");
  const [email, setEmail] = React.useState("noah@example.com");

  return (
    <Card className="not-prose w-full max-w-md" variant="secondary">
      <CardHeader>
        <CardTitle render={<h3 />}>Account details</CardTitle>
      </CardHeader>
      <CardPanel render={<dl />}>
        <div className={ROW}>
          <dt className="text-muted-foreground">Name</dt>
          <dd>
            <InlineEdit
              label="Edit name"
              minLength={3}
              name="name"
              onSave={next => {
                setName(next);
                return true;
              }}
              saveOnBlur={false}
              value={name}
            />
          </dd>
        </div>
        <div className={ROW}>
          <dt className="text-muted-foreground">Email</dt>
          <dd>
            <InlineEdit
              label="Edit email"
              name="email"
              onSave={next => {
                setEmail(next);
                return true;
              }}
              saveOnBlur={false}
              type="email"
              value={email}
            />
          </dd>
        </div>
        <div className={ROW}>
          <dt className="text-muted-foreground">Signs in with</dt>
          <dd>
            <InlineEdit
              label="Edit sign-in provider"
              onSave={() => false}
              readOnly
              value="GitHub"
            />
          </dd>
        </div>
      </CardPanel>
    </Card>
  );
};

export default InlineEditFieldsPreview;
