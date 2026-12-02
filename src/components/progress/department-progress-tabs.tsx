"use client";

import { Tabs } from "@base-ui/react/tabs";
import type { ReactNode } from "react";

export function DepartmentProgressTabs({
  panels,
}: {
  panels: Array<{ value: string; label: string; content: ReactNode }>;
}) {
  return (
    <Tabs.Root className="space-y-3" defaultValue={panels[0]?.value}>
      <Tabs.List
        activateOnFocus
        aria-label="Programme and study mode"
        className="grid grid-cols-2 gap-2 lg:grid-cols-4"
      >
        {panels.map(({ value, label }) => (
          <Tabs.Tab
            key={value}
            value={value}
            className="min-h-11 rounded-full border border-input bg-card px-3 py-2 text-sm font-semibold hover:bg-accent focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring aria-selected:border-primary aria-selected:bg-primary aria-selected:text-primary-foreground aria-selected:hover:bg-primary"
          >
            {label}
          </Tabs.Tab>
        ))}
      </Tabs.List>
      {panels.map(({ value, content }) => (
        <Tabs.Panel
          key={value}
          value={value}
          keepMounted
          className="rounded-xl focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
        >
          {content}
        </Tabs.Panel>
      ))}
    </Tabs.Root>
  );
}
