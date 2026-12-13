import { AppShell } from "@/components/layout/AppShell";
import { CatatinProvider } from "@/lib/store/CatatinContext";

export default function AuthenticatedAppLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <CatatinProvider>
      <AppShell>{children}</AppShell>
    </CatatinProvider>
  );
}
