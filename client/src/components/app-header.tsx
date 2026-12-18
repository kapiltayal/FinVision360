import { useLocation, useSearch, Link } from "wouter";
import { useEffect, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import {
  LayoutDashboard,
  Target,
  ShieldCheck,
  Brain,
  Settings,
  LogOut,
  ChevronDown,
  ChevronRight,
  ArrowLeftRight,
  Landmark,
  ShieldAlert,
  Sparkles,
  Link2,
  ScrollText,
  Calculator,
  Droplets,
  type LucideIcon,
} from "lucide-react";
import logoPath from "@assets/FinVision360_Logo_H_(transparent)_1776714495394.png";
import { Button } from "@/components/ui/button";
import { apiRequest } from "@/lib/queryClient";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuTrigger,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuItem,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
} from "@/components/ui/dropdown-menu";
import { useAuth, useLogout } from "@/hooks/use-auth";
import { netWorthNavigationTabs } from "@/components/net-worth-tabs";

type NavigationTab = {
  title: string;
  url: string;
  matches?: string[];
  default?: boolean;
  testId?: string;
  dividerBefore?: boolean;
};

type NavigationItem = {
  title: string;
  url: string;
  icon: LucideIcon;
  matches?: string[];
  tabs: NavigationTab[];
};

const baseNavItems: NavigationItem[] = [
  { title: "Financial Snapshot", url: "/snapshot", icon: Sparkles, tabs: [] },
  {
    title: "Net Worth",
    url: "/",
    icon: LayoutDashboard,
    matches: netWorthNavigationTabs.map((tab) => tab.url),
    tabs: netWorthNavigationTabs.map(({ title, url }) => ({ title, url })),
  },
  {
    title: "Income & Expenses",
    url: "/income-expenses",
    icon: ArrowLeftRight,
    matches: ["/income-expenses", "/income-expenses/budgeting-plan", "/income-expenses/finance-tracker", "/income-expenses/benchmarking", "/finance-tracker"],
    tabs: [
      { title: "Monthly Averages", url: "/income-expenses" },
      { title: "Budgeting Plan", url: "/income-expenses/budgeting-plan" },
      { title: "Transactions", url: "/income-expenses/finance-tracker", matches: ["/finance-tracker"] },
      { title: "Benchmarking", url: "/income-expenses/benchmarking", dividerBefore: true },
    ],
  },
  {
    title: "Goals & Tracking",
    url: "/goals",
    icon: Target,
    tabs: [
      { title: "Goals", url: "/goals?tab=goals", default: true },
      { title: "Goals Allocation", url: "/goals?tab=allocation" },
    ],
  },
  {
    title: "Retirement",
    url: "/retirement",
    icon: Landmark,
    tabs: [
      { title: "Retirement Planner", url: "/retirement" },
      { title: "Social Security", url: "/retirement/social-security" },
      { title: "Pension", url: "/retirement/pension" },
    ],
  },
  {
    title: "Insurance",
    url: "/insurance",
    icon: ShieldCheck,
    tabs: [
      { title: "Auto", url: "/insurance?tab=auto", default: true },
      { title: "Home", url: "/insurance?tab=home" },
      { title: "Life", url: "/insurance?tab=life" },
      { title: "Health", url: "/insurance?tab=health" },
      { title: "Other", url: "/insurance?tab=other" },
      { title: "Annuities", url: "/insurance?tab=annuity" },
    ],
  },
  {
    title: "Estate & Legacy",
    url: "/estate-planning",
    icon: ScrollText,
    tabs: [
      { title: "Beneficiaries", url: "/estate-planning?tab=beneficiaries", default: true },
      { title: "Documents", url: "/estate-planning?tab=documents" },
      { title: "Contacts", url: "/estate-planning?tab=contacts" },
    ],
  },
  {
    title: "AI Lab",
    url: "/ai-advisor",
    icon: Brain,
    tabs: [
      { title: "Ask AI Advisor", url: "/ai-advisor?tab=scenario", default: true, testId: "ask-ai-advisor" },
      { title: "Debt Strategy", url: "/ai-advisor?tab=debt" },
      { title: "AI Archives", url: "/ai-advisor?tab=history" },
    ],
  },
  {
    title: "Calculators",
    url: "/calculators",
    icon: Calculator,
    tabs: [
      { title: "401(k) Calculator", url: "/calculators?tab=401k", default: true },
      { title: "Rent vs. Buy", url: "/calculators?tab=rent-vs-buy" },
      { title: "Home Affordability", url: "/calculators?tab=home-affordability" },
      { title: "Home Mortgage & Amortization", url: "/calculators?tab=mortgage-amortization" },
    ],
  },
  {
    title: "Liquid Ledger",
    url: "/liquid-ledger",
    icon: Droplets,
    tabs: [],
  },
];

const adminNavItems = [
  { title: "Bank Rates", url: "/bank-rates", icon: Landmark },
];

function firstTabUrl(item: NavigationItem): string {
  return item.tabs.find((tab) => tab.default)?.url ?? item.tabs[0]?.url ?? item.url;
}

export function AppHeader() {
  const [location, setLocation] = useLocation();
  const search = useSearch();
  const [navOpen, setNavOpen] = useState(false);
  const [openNavSubmenu, setOpenNavSubmenu] = useState<string | null>(null);
  const navHoverCloseTimer = useRef<number | null>(null);
  const isNavHoverActive = useRef(false);
  const [userOpen, setUserOpen] = useState(false);
  const { user } = useAuth();
  const logout = useLogout();
  const isAdmin = (user as any)?.isAdmin;
  const [avatarUrl, setAvatarUrl] = useState<string | null>(null);
  const { data: advisorSettings } = useQuery<{ aiAdvisorName?: string }>({
    queryKey: ["/api/recommendation-settings"],
    queryFn: () => apiRequest("GET", "/api/recommendation-settings").then((response) => response.json()),
    enabled: !!user?.id,
  });
  const savedAdvisorName = advisorSettings?.aiAdvisorName?.trim();
  const advisorName = savedAdvisorName || "Whizzy";
  const navItems = baseNavItems.map((item) =>
    item.title !== "AI Lab"
      ? item
      : {
          ...item,
          tabs: item.tabs.map((tab) =>
            tab.default ? { ...tab, title: `Ask ${advisorName}` } : tab,
          ),
        },
  );

  useEffect(() => {
    const syncAvatar = () => {
      setAvatarUrl(user?.id ? localStorage.getItem(`avatar-${user.id}`) : null);
    };

    syncAvatar();
    window.addEventListener("avatar-updated", syncAvatar);
    window.addEventListener("storage", syncAvatar);
    return () => {
      window.removeEventListener("avatar-updated", syncAvatar);
      window.removeEventListener("storage", syncAvatar);
    };
  }, [user?.id]);

  const isNavItemActive = (item: NavigationItem) =>
    item.matches?.includes(location) ||
    location === item.url ||
    (item.url !== "/" && location.startsWith(item.url));
  const isTabActive = (tab: NavigationTab) => {
    const [path, query = ""] = tab.url.split("?", 2);
    if (location !== path && !tab.matches?.includes(location)) return false;

    const targetTab = new URLSearchParams(query).get("tab");
    if (!targetTab) return true;
    const currentTab = new URLSearchParams(search).get("tab");
    return currentTab === targetTab || (!currentTab && tab.default === true);
  };
  const currentPage = baseNavItems.find(isNavItemActive);
  const currentAdminPage = adminNavItems.find(
    (item) => location === item.url || (item.url !== "/" && location.startsWith(item.url))
  );
  const clearNavHoverCloseTimer = () => {
    if (navHoverCloseTimer.current !== null) {
      window.clearTimeout(navHoverCloseTimer.current);
      navHoverCloseTimer.current = null;
    }
  };
  const startNavSubmenuHover = (title: string) => {
    clearNavHoverCloseTimer();
    isNavHoverActive.current = true;
    setOpenNavSubmenu(title);
  };
  const scheduleNavSubmenuClose = (title: string) => {
    clearNavHoverCloseTimer();
    navHoverCloseTimer.current = window.setTimeout(() => {
      navHoverCloseTimer.current = null;
      isNavHoverActive.current = false;
      setOpenNavSubmenu((current) => (current === title ? null : current));
    }, 250);
  };

  useEffect(() => () => clearNavHoverCloseTimer(), []);

  return (
    <header className="border-b bg-background/95 backdrop-blur sticky top-0 z-50">
      <div className="flex items-center justify-between h-14 px-4 gap-2">
        {/* Logo */}
        <Link href="/home" className="flex items-center gap-2 shrink-0 hover-elevate rounded px-1">
          <img src={logoPath} alt="FinVision360" className="h-11 w-auto" />
        </Link>

        {/* Navigation Dropdown */}
        <div className="flex-1" />
        <DropdownMenu
          open={navOpen}
          onOpenChange={(open) => {
            setNavOpen(open);
            if (!open) {
              clearNavHoverCloseTimer();
              isNavHoverActive.current = false;
              setOpenNavSubmenu(null);
            }
          }}
        >
          <DropdownMenuTrigger asChild>
            <Button
              variant="outline"
              size="sm"
              className="gap-2 text-white border-0 hover:text-white hover:opacity-90 transition-opacity"
              style={{ background: "linear-gradient(135deg, #1565a8 0%, #1c91d4 55%, #42b8ed 100%)" }}
              data-testid="button-nav-menu"
            >
              {currentPage ? (
                <>
                  <currentPage.icon className="h-4 w-4" />
                  <span className="hidden sm:inline">{currentPage.title}</span>
                </>
              ) : (
                "Menu"
              )}
              <ChevronDown className="h-4 w-4 opacity-70" />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-56">
            <div className="px-2 py-1.5 text-sm font-semibold">Navigation</div>
            <div className="h-px bg-border my-1" />
            {navItems.map((item) => {
              const testId = `nav-${item.title.toLowerCase().replace(/\s/g, "-")}`;
              const itemIsActive = isNavItemActive(item);

              if (item.tabs.length > 0) {
                return (
                  <DropdownMenuSub
                    key={item.title}
                    open={openNavSubmenu === item.title}
                    onOpenChange={(open) => {
                      if (open) {
                        setOpenNavSubmenu(item.title);
                      } else if (!isNavHoverActive.current) {
                        setOpenNavSubmenu(null);
                      }
                    }}
                  >
                    <div
                      role="none"
                      className="relative"
                      onPointerEnter={(event) => {
                        if (event.pointerType === "mouse") startNavSubmenuHover(item.title);
                      }}
                      onPointerLeave={(event) => {
                        if (event.pointerType === "mouse") scheduleNavSubmenuClose(item.title);
                      }}
                    >
                      <DropdownMenuSubTrigger asChild data-testid={testId}>
                        <Link
                          href={firstTabUrl(item)}
                          onClick={(event) => {
                            event.preventDefault();
                            const rect = event.currentTarget.getBoundingClientRect();
                            const clickedChevron = event.detail !== 0 && event.clientX >= rect.right - 32;
                            if (clickedChevron) {
                              setOpenNavSubmenu(item.title);
                              return;
                            }

                            clearNavHoverCloseTimer();
                            isNavHoverActive.current = false;
                            setOpenNavSubmenu(null);
                            setNavOpen(false);
                            setLocation(firstTabUrl(item));
                          }}
                          className="flex w-full items-center gap-2"
                        >
                          <item.icon className="h-4 w-4 shrink-0" />
                          <span className="flex-1">{item.title}</span>
                          {itemIsActive && <span className="text-primary">✓</span>}
                          <ChevronRight
                            className="h-4 w-4 shrink-0"
                            data-testid={`${testId}-submenu`}
                            aria-hidden="true"
                          />
                        </Link>
                      </DropdownMenuSubTrigger>
                    </div>
                    <DropdownMenuSubContent
                      className="max-h-[70vh] w-56 overflow-y-auto"
                      onPointerEnter={(event) => {
                        if (event.pointerType === "mouse") {
                          clearNavHoverCloseTimer();
                          isNavHoverActive.current = true;
                        }
                      }}
                      onPointerLeave={(event) => {
                        if (event.pointerType === "mouse") scheduleNavSubmenuClose(item.title);
                      }}
                      onFocusOutside={(event) => {
                        if (isNavHoverActive.current) event.preventDefault();
                      }}
                      onKeyDown={(event) => {
                        if (event.key === "ArrowLeft" || event.key === "Escape") {
                          isNavHoverActive.current = false;
                        }
                      }}
                    >
                      {item.tabs.map((tab) => (
                        <div key={tab.title} className="contents">
                        {tab.dividerBefore && <DropdownMenuSeparator data-testid="separator-nav-benchmarking" />}
                        {tab.url === "/liability-map" && (
                          <DropdownMenuSeparator data-testid="separator-nav-liabilities-liability-map" />
                        )}
                        <DropdownMenuItem
                          asChild
                          data-testid={`${testId}-${tab.testId ?? tab.title.toLowerCase().replace(/[^a-z0-9]+/g, "-")}`}
                        >
                          <Link
                            href={tab.url}
                            onClick={() => setNavOpen(false)}
                            className="flex items-center gap-2"
                          >
                            <span className="flex-1">{tab.title}</span>
                            {isTabActive(tab) && <span className="text-primary">✓</span>}
                          </Link>
                        </DropdownMenuItem>
                        </div>
                      ))}
                    </DropdownMenuSubContent>
                  </DropdownMenuSub>
                );
              }

              return (
                <Link
                  key={item.title}
                  href={item.url}
                  onClick={() => setNavOpen(false)}
                  onPointerEnter={(event) => {
                    if (event.pointerType === "mouse") {
                      clearNavHoverCloseTimer();
                      isNavHoverActive.current = false;
                      setOpenNavSubmenu(null);
                    }
                  }}
                  className="flex items-center gap-2 rounded px-2 py-2 text-sm hover:bg-accent"
                  data-testid={testId}
                >
                  <item.icon className="h-4 w-4 shrink-0" />
                  <span className="flex-1">{item.title}</span>
                  {itemIsActive && <span className="text-primary">✓</span>}
                </Link>
              );
            })}
          </DropdownMenuContent>
        </DropdownMenu>

        {/* Divider */}
        <div className="h-7 w-px bg-gradient-to-b from-transparent via-blue-400 dark:via-blue-500 to-transparent mx-2" aria-hidden="true" />

        {/* User Menu */}
        <DropdownMenu open={userOpen} onOpenChange={setUserOpen}>
          <DropdownMenuTrigger asChild>
            <Button
              variant="outline"
              size="sm"
              className="gap-2 text-white border-0 hover:text-white hover:opacity-90 transition-opacity"
              style={{ background: "linear-gradient(135deg, #1565a8 0%, #1c91d4 55%, #42b8ed 100%)" }}
              data-testid="button-user-menu"
            >
              <img
                src={avatarUrl ?? "/Images/Avatars/avatar-default.png"}
                alt=""
                className="h-5 w-5 rounded-full object-cover ring-1 ring-white/60"
              />
              <span className="hidden sm:inline truncate max-w-[100px]">
                {user?.fullName || user?.username}
              </span>
              <ChevronDown className="h-4 w-4 opacity-70" />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-48">
            <div className="px-2 py-1.5">
              <p className="text-sm font-semibold">{user?.fullName || user?.username}</p>
              <p className="text-xs text-muted-foreground truncate">{user?.email}</p>
            </div>
            <div className="h-px bg-border my-1" />
            <Link
              href="/connected-accounts"
              onClick={() => setUserOpen(false)}
              className="flex items-center gap-2 px-2 py-2 text-sm hover:bg-accent rounded cursor-pointer"
              data-testid="nav-connected-accounts"
            >
              <Link2 className="h-4 w-4" />
              <span>Connected Accounts</span>
            </Link>
            <Link
              href="/settings"
              onClick={() => setUserOpen(false)}
              className="flex items-center gap-2 px-2 py-2 text-sm hover:bg-accent rounded cursor-pointer"
              data-testid="nav-settings"
            >
              <Settings className="h-4 w-4" />
              <span>Settings</span>
            </Link>
            {isAdmin && (
              <>
                <div className="h-px bg-border my-1" />
                <div className="mx-1 my-0.5 px-2 py-1 flex items-center rounded bg-slate-700 dark:bg-slate-600">
                  <span className="text-xs font-semibold text-slate-100 uppercase tracking-wide">Admin</span>
                </div>
                {adminNavItems.map((item) => (
                  <Link
                    key={item.title}
                    href={item.url}
                    onClick={() => setUserOpen(false)}
                    className="flex items-center gap-2 px-2 py-2 text-sm hover:bg-accent rounded cursor-pointer"
                    data-testid={`nav-admin-${item.title.toLowerCase().replace(/\s/g, "-")}`}
                  >
                    <item.icon className="h-4 w-4 shrink-0" />
                    <span className="flex-1">{item.title}</span>
                    {(location === item.url || (item.url !== "/" && location.startsWith(item.url))) && (
                      <span className="text-primary">✓</span>
                    )}
                  </Link>
                ))}
              </>
            )}
            <div className="h-px bg-border my-1" />
            <button
              onClick={() => logout.mutate()}
              className="w-full flex items-center gap-2 px-2 py-2 text-sm text-red-600 dark:text-red-400 hover:bg-accent rounded"
              data-testid="button-logout"
            >
              <LogOut className="h-4 w-4" />
              <span>Sign Out</span>
            </button>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
    </header>
  );
}
