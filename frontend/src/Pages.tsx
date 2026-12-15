import { ArrowLeft, Construction } from "lucide-react";
import { Link } from "react-router";

import { PageHeader } from "./components/patterns";
import { Badge, Button, Card, EmptyState } from "./components/ui";
import type { Destination } from "./navigation";

export function Placeholder({ page }: { page: Destination }) {
  return (
    <>
      <PageHeader
        title={page.title}
        actions={<Badge tone="teal">Demo workspace</Badge>}
      />
      <Card className="py-10">
        <EmptyState
          icon={page.icon}
          title={page.title + " preview"}
          description={page.description}
        >
          <div className="my-2 flex items-center gap-2 text-sm text-muted">
            <Construction size={17} />
            This module is still in development.
          </div>
          <Button asChild variant="outline">
            <Link to="/dashboard">
              <ArrowLeft size={16} />
              Back to dashboard
            </Link>
          </Button>
        </EmptyState>
      </Card>
    </>
  );
}
