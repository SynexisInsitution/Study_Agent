"use client";

import { useEffect } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  LayoutDashboard, GraduationCap, UsersRound, Users, Layers, ShieldCheck, Palette, Mail, Plug, MessageSquare, LogOut,
  ChevronLeft, X,
} from "lucide-react";
import { useAdmin, type Permission } from "@/lib/admin";
import { TOKEN_KEY } from "@/lib/api";
import { LogoMark } from "@/components/brand/Logo";

const NAV: { href: string; label: string; icon: typeof Users; perm: Permission }[] = [
  { href: "/dashboard", label: "Dashboard", icon: LayoutDashboard, perm: "dashboard.view" },
  { href: "/students", label: "Students", icon: GraduationCap, perm: "students.view" },
  { href: "/groups", label: "Groups", icon: UsersRound, perm: "students.view" },
  { href: "/batches", label: "Batches", icon: Layers, perm: "batches.view" },
  { href: "/teachers", label: "Teachers", icon: Users, perm: "teachers.view" },
  { href: "/roles", label: "Roles & access", icon: ShieldCheck, perm: "roles.manage" },
  { href: "/branding", label: "White label", icon: Palette, perm: "branding.manage" },
  { href: "/email", label: "Email", icon: Mail, perm: "email.manage" },
  { href: "/integrations", label: "Integrations", icon: Plug, perm: "integrations.manage" },
  { href: "/chat", label: "Chat", icon: MessageSquare, perm: "chat.use" },
];

type Props = { expanded: boolean; setExpanded: (v: boolean) => void; mobileOpen: boolean; setMobileOpen: (v: boolean) => void };

export default function Sidebar({ expanded, setExpanded, mobileOpen, setMobileOpen }: Props) {
  const { me, can } = useAdmin();
  const path = usePathname();
  const router = useRouter();
  const b = me.branding;
  const appName = b?.appName || "Synexis";

  useEffect(() => { setMobileOpen(false); }, [path, setMobileOpen]);

  const logout = () => {
    localStorage.removeItem(TOKEN_KEY);
    router.replace("/login");
  };

  // On mobile the drawer is always full width
  const wide = expanded || mobileOpen;

  return (
    <>
      {mobileOpen && <div className="fixed inset-0 z-40 bg-black/40 md:hidden" onClick={() => setMobileOpen(false)} />}

      <aside
        className={`fixed md:sticky top-0 left-0 z-50 h-[100dvh] shrink-0 border-r border-line bg-paper-2 flex flex-col
          transition-[width,transform] duration-300
          ${wide ? "w-64" : "w-[72px]"}
          ${mobileOpen ? "translate-x-0" : "-translate-x-full md:translate-x-0"}`}
      >
        {/* Desktop collapse toggle */}
        <button
          onClick={() => setExpanded(!expanded)}
          aria-label={expanded ? "Collapse sidebar" : "Expand sidebar"}
          className="hidden md:grid absolute -right-3 top-8 size-6 place-items-center rounded-full border border-line bg-paper-2 text-stone hover:text-char shadow-sm"
        >
          <ChevronLeft className={`size-3.5 transition-transform duration-300 ${expanded ? "" : "rotate-180"}`} />
        </button>

        <div className={`h-[72px] border-b border-line flex items-center gap-2.5 ${wide ? "px-4" : "justify-center"}`}>
          {b?.logoUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={b.logoUrl} alt="" className="size-8 shrink-0 object-contain" />
          ) : (
            <LogoMark size={30} className="shrink-0 text-char" />
          )}
          {wide && (
            <div className="min-w-0 flex-1">
              <p className="text-sm font-semibold truncate" title={me.institution.name}>{me.institution.name}</p>
              <p className="text-xs text-stone truncate">{appName} · Admin</p>
            </div>
          )}
          <button onClick={() => setMobileOpen(false)} className="md:hidden text-stone hover:text-char" aria-label="Close menu">
            <X className="size-4" />
          </button>
        </div>

        <nav className="flex-1 overflow-y-auto overflow-x-hidden p-2 space-y-0.5">
          {NAV.filter((n) => can(n.perm)).map(({ href, label, icon: Icon }) => {
            const active = path.startsWith(href);
            return (
              <Link
                key={href}
                href={href}
                title={wide ? undefined : label}
                className={`flex items-center gap-3 px-3 py-2 text-sm transition ${wide ? "" : "justify-center"} ${
                  active ? "bg-brand/10 text-brand font-medium" : "text-stone hover:bg-paper hover:text-char"
                }`}
              >
                <Icon className="size-[18px] shrink-0" />
                {wide && <span className="truncate">{label}</span>}
              </Link>
            );
          })}
        </nav>

        <div className="p-2 border-t border-line">
          <div className={`flex items-center gap-2.5 px-2 py-2 ${wide ? "" : "justify-center"}`}>
            {me.user.profilePicture ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={me.user.profilePicture} alt="" className="size-8 rounded-full shrink-0" />
            ) : (
              <div className="size-8 rounded-full bg-line shrink-0" />
            )}
            {wide && (
              <div className="min-w-0">
                <p className="text-sm font-medium truncate">{me.user.name}</p>
                <p className="text-xs text-stone truncate">{me.role.name}</p>
              </div>
            )}
          </div>
          <button onClick={logout} title={wide ? undefined : "Sign out"}
            className={`w-full flex items-center gap-3 px-3 py-2 text-sm text-stone hover:bg-paper hover:text-char ${wide ? "" : "justify-center"}`}>
            <LogOut className="size-[18px] shrink-0" /> {wide && "Sign out"}
          </button>
        </div>
      </aside>
    </>
  );
}
