import { requireAgency } from "@/lib/auth/guards";
import { PageHeader } from "@/components/PageHeader";
import { OnboardForm } from "./OnboardForm";

export default async function NewClientPage() {
  await requireAgency();

  return (
    <div className="mx-auto max-w-2xl">
      <PageHeader
        title="Add a client"
        description="Creates the business, the owner's account and all nine workflows, switched off."
        breadcrumb={[{ label: "Every client", href: "/agency" }]}
      />
      <OnboardForm />
    </div>
  );
}
