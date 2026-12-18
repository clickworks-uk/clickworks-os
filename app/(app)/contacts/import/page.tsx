import { requireTenant } from "@/lib/auth/guards";
import { PageHeader } from "@/components/PageHeader";
import { ImportForm } from "./ImportForm";

export default async function ImportPage() {
  await requireTenant();

  return (
    <div className="mx-auto max-w-3xl">
      <PageHeader
        title="Import contacts"
        description="Bring in an existing customer list. Nothing is messaged."
        breadcrumb={[{ label: "Contacts", href: "/contacts" }]}
      />
      <ImportForm />
    </div>
  );
}
