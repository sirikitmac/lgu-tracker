'use client';

import React from 'react';
import Link from 'next/link';
import { Menu, Globe } from 'lucide-react';
import { useCurrentProfile } from '@/lib/auth/CurrentProfileContext';

interface DashboardTopbarProps {
  /** No longer used: the public site is a separate page, linked from the top bar. */
  isPublicMode?: boolean;
  onToggleMode?: (publicMode: boolean) => void;
  onOpenMobileSidebar: () => void;
  activeSectionLabel: string;
}

export function DashboardTopbar({
  onOpenMobileSidebar,
  activeSectionLabel,
}: DashboardTopbarProps) {
  const profile = useCurrentProfile();

  return (
    <header className="sticky top-0 z-30 civic-glass-nav border-b border-line px-4 sm:px-6 lg:px-8 py-3">
      <div className="flex items-center justify-between gap-3">
        {/* Left: Mobile trigger + Breadcrumb trail */}
        <div className="flex items-center gap-3 min-w-0">
          <button
            type="button"
            onClick={onOpenMobileSidebar}
            aria-label="Open navigation sidebar"
            className="lg:hidden inline-flex items-center justify-center min-w-[40px] min-h-[40px] p-2 rounded-lg text-ink hover:bg-sunken border border-line transition-colors shrink-0"
          >
            <Menu className="w-5 h-5" />
          </button>

          <nav
            aria-label="Breadcrumb"
            className="flex items-center gap-2 text-sm min-w-0"
          >
            <Link
              href="/"
              className="text-muted hover:text-ink transition-colors whitespace-nowrap hidden sm:inline"
            >
              LGU Tracker
            </Link>
            <span
              className="text-muted hidden sm:inline"
              aria-hidden="true"
            >
              /
            </span>
            <span className="font-semibold text-ink truncate">
              {activeSectionLabel}
            </span>
          </nav>
        </div>

        {/* Right: Mode Switcher + LGU Sign In action */}
        <div className="flex items-center gap-2.5 sm:gap-3 shrink-0">
          {/* One link to the public site (a different area: no sign-in, read-only). */}
          <Link
            href="/projects"
            title="Open the public Projects directory, as visitors see it"
            className="inline-flex items-center gap-1.5 min-h-[38px] px-3 py-1.5 rounded-lg text-xs font-semibold text-ink bg-sunken hover:bg-line border border-line transition-colors whitespace-nowrap focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-ink"
          >
            <Globe className="w-3.5 h-3.5 text-accent-ink" />
            <span className="hidden sm:inline">View public site</span>
            <span className="sm:hidden">Public</span>
          </Link>

          {profile ? (
            <span
              title={`Signed in as ${profile.fullName}`}
              className="hidden sm:inline-flex items-center min-h-[34px] px-3 rounded-full text-xs font-semibold text-ink bg-sunken border border-line whitespace-nowrap"
            >
              {profile.role.split('_').map((w) => w.charAt(0).toUpperCase() + w.slice(1)).join(' ')}
            </span>
          ) : (
            <Link
              href="/login"
              className="inline-flex items-center justify-center min-h-[38px] px-3.5 py-2 text-xs font-semibold text-on-ink bg-ink hover:bg-ink-soft rounded-lg transition-colors whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-ink"
            >
              Staff Sign In
            </Link>
          )}
        </div>
      </div>
    </header>
  );
}
