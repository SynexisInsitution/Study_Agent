import QueryProvider from "@/provider/query";
import AuthProvider from "@/provider/AuthProvider";
import { UIProvider } from "@/context/UiContext";
import AppShell from "@/components/teacher/AppShell";

// Note: globals.css and Fonts are inherited from the Root Layout above

export default function AppLayout({ children }: { children: React.ReactNode }) {
  return (
    <QueryProvider>
      <AuthProvider>
        <UIProvider>
          <AppShell>{children}</AppShell>
        </UIProvider>
      </AuthProvider>
    </QueryProvider>
  );
}
