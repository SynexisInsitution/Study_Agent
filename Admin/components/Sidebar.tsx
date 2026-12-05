"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  LayoutDashboard, GraduationCap, Users, Layers, ShieldCheck, Palette, Mail, Plug, MessageSquare, LogOut,
} from "lucide-react";
import { useAdmin, type Permission } from "@/lib/admin";
import { TOKEN_KEY } from "@/lib/api";

const NAV: { href: string; label: string; icon: typeof Users; perm: Permission }[] = [
  { href: "/", label: "Dashboard", icon: LayoutDashboard, perm: "dashboard.view" },
  { href: "/students", label: "Students", icon: GraduationCap, perm: "students.view" },
  { href: "/teachers", label: "Teachers", icon: Users, perm: "teachers.view" },
  { href: "/batches", label: "Batches", icon: Layers, perm: "batches.view" },
  { href: "/roles", label: "Roles & access", icon: ShieldCheck, perm: "roles.manage" },
  { href: "/branding", label: "White label", icon: Palette, perm: "branding.manage" },
  { href: "/email", label: "Email", icon: Mail, perm: "email.manage" },
  { href: "/integrations", label: "Integrations", icon: Plug, perm: "integrations.manage" },
  { href: "/chat", label: "Chat", icon: MessageSquare, perm: "chat.use" },
];

export default function Sidebar() {
  const { me, can } = useAdmin();
  const path = usePathname();
  const router = useRouter();
  const b = me.branding;

  const logout = () => {
    localStorage.removeItem(TOKEN_KEY);
    router.replace("/login");
  };

  return (
    <aside className="w-60 shrink-0 border-r border-line bg-paper-2 h-screen sticky top-0 flex flex-col">
      <div className="px-4 py-5 border-b border-line flex items-center gap-2.5">
        {b?.logoUrl ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={b.logoUrl} alt="" className="size-8 rounded-md object-contain" />
        ) : (
          <div className="size-8 rounded-md bg-brand text-white grid place-items-center font-bold text-sm">
            {(b?.appName || "S")[0]}
          </div>
        )}
        <div className="min-w-0">
          <p className="text-sm font-semibold truncate">{me.institution.name}</p>
          <p className="text-xs text-stone truncate">{b?.appName || "Study Agent"} · Admin</p>
        </div>
      </div>

      <nav className="flex-1 overflow-auto p-2 space-y-0.5">
        {NAV.filter((n) => can(n.perm)).map(({ href, label, icon: Icon }) => {
          const active = href === "/" ? path === "/" : path.startsWith(href);
          return (
            <Link
              key={href}
              href={href}
              className={`flex items-center gap-2.5 rounded-lg px-3 py-2 text-sm transition ${
                active ? "bg-brand/10 text-brand font-medium" : "text-stone hover:bg-paper hover:text-char"
              }`}
            >
              <Icon className="size-4" />
              {label}
            </Link>
          );
        })}
      </nav>

      <div className="p-3 border-t border-line">
        <div className="flex items-center gap-2.5 px-1 mb-2">
          {me.user.profilePicture ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={me.user.profilePicture} alt="" className="size-8 rounded-full" />
          ) : (
            <div className="size-8 rounded-full bg-line" />
          )}
          <div className="min-w-0">
            <p className="text-sm font-medium truncate">{me.user.name}</p>
            <p className="text-xs text-stone truncate">{me.role.name}</p>
          </div>
        </div>
        <button onClick={logout} className="w-full flex items-center gap-2 rounded-lg px-3 py-2 text-sm text-stone hover:bg-paper">
          <LogOut className="size-4" /> Sign out
        </button>
      </div>
    </aside>
  );
}
