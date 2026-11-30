import QueryProvider from "@/provider/query";
import AuthProvider from "@/provider/AuthProvider";
import ReduxProvider from "@/provider/provider";
import { UIProvider } from "@/context/UiContext";
import AppShell from "@/components/teacher/AppShell";

// Note: globals.css and Fonts are inherited from the Root Layout above

export default function AppLayout({ children }: { children: React.ReactNode }) {
  return (
    <QueryProvider>
      <AuthProvider>
        <ReduxProvider>
          <UIProvider>
            <AppShell>{children}</AppShell>
          </UIProvider>
        </ReduxProvider>
      </AuthProvider>
    </QueryProvider>
  );
}
