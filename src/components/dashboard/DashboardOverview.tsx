'use client';

import React, { Suspense, useState, useMemo, useEffect } from 'react';
import { useSearchParams } from 'next/navigation';
import { AlertTriangle, Plus } from 'lucide-react';
import {
  LGUProject,
  ProjectCategory,
  ProjectFilterState,
  ProjectStatus,
} from '@/types/project';
import {
  computeSummaryMetrics,
  formatPHP,
  PROJECT_CATEGORIES,
} from '@/data/sampleProjects';
import { fetchLGUProjects, isSupabaseConfigured, type ProjectsDataResult } from '@/lib/supabase/client';
import { DashboardSidebar } from '@/components/dashboard/DashboardSidebar';
import { DashboardTopbar } from '@/components/dashboard/DashboardTopbar';
import { SummaryCards } from '@/components/dashboard/SummaryCards';
import {
  ProjectFilters,
  ProjectSortOption,
} from '@/components/dashboard/ProjectFilters';
import { ProjectTable } from '@/components/dashboard/ProjectTable';
import { ProjectCardGrid } from '@/components/dashboard/ProjectCardGrid';
import { ProjectDetailDrawer } from '@/components/dashboard/ProjectDetailDrawer';
import { Skeleton } from '@/components/ui/StateViews';
import { ProjectFormDialog } from '@/components/dashboard/ProjectFormDialog';
import { useCurrentProfile } from '@/lib/auth/CurrentProfileContext';
import { canEditProjects, isAdminRole } from '@/lib/auth/roles';
import { canEditInRegion } from '@/lib/projects/regions';
import { projectToFormValues } from '@/lib/projects/form';

/** The KPI row and project cards' shapes while records load, so the page does not jump when they arrive. */
function WorkspaceSkeleton() {
  return (
    <div className="space-y-6" aria-hidden="true">
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        {Array.from({ length: 4 }, (_, i) => (
          <div key={i} className="bg-surface border border-line rounded-card p-5 min-h-[124px] flex flex-col justify-between">
            <div className="flex items-center justify-between">
              <Skeleton className="h-3 w-28" />
              <Skeleton className="h-8 w-8 !rounded-lg" />
            </div>
            <div className="space-y-2.5">
              <Skeleton className="h-8 w-16" />
              <Skeleton className="h-3 w-40" />
            </div>
          </div>
        ))}
      </div>
      <Skeleton className="h-12 w-full !rounded-card" />
      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
        {Array.from({ length: 6 }, (_, i) => (
          <div key={i} className="bg-surface border border-line rounded-card p-5 space-y-3">
            <Skeleton className="h-3 w-24" />
            <Skeleton className="h-4 w-full" />
            <Skeleton className="h-4 w-3/4" />
            <Skeleton className="h-1.5 w-full mt-4" />
          </div>
        ))}
      </div>
    </div>
  );
}

function DashboardContent({ initialData }: { initialData?: ProjectsDataResult }) {
  const searchParams = useSearchParams();
  const initialModeParam = searchParams.get('mode');
  const initialSectionParam = searchParams.get('section');
  const initialProjectParam = searchParams.get('project');

  const [isPublicMode, setIsPublicMode] = useState<boolean>(
    initialModeParam === 'public'
  );
  const [activeSection, setActiveSection] = useState<
    'overview' | 'projects' | 'budget' | 'transparency'
  >(
    initialModeParam === 'public'
      ? 'transparency'
      : initialSectionParam === 'projects' || initialSectionParam === 'budget'
      ? initialSectionParam
      : 'overview'
  );

  const [mobileSidebarOpen, setMobileSidebarOpen] = useState(false);
  const [viewMode, setViewMode] = useState<'table' | 'grid'>('grid');
  const [sortBy, setSortBy] = useState<ProjectSortOption>('budget-desc');

  const [filters, setFilters] = useState<ProjectFilterState>({
    searchQuery: '',
    category: 'All',
    status: 'All',
    barangay: 'All',
  });

  const [selectedProject, setSelectedProject] = useState<LGUProject | null>(
    null
  );

  // Live project data from Supabase (RLS-filtered for the current session).
  // Starts empty/loading rather than pre-seeded with sample data, so the
  // bundled demo dataset is never shown without the disclosure banner below.
  // The server hands over the first load; the browser only refetches after a save (reload > 0).
  const [projects, setProjects] = useState<LGUProject[]>(initialData?.projects ?? []);
  const [isSampleData, setIsSampleData] = useState(initialData?.isSampleData ?? false);
  const [isLoadingData, setIsLoadingData] = useState(!initialData);
  const [dataError, setDataError] = useState<string | undefined>(initialData?.errorMessage);
  // Adding and editing projects by hand (LGU staff). `reload` refetches the list after a save.
  const profile = useCurrentProfile();
  const mayEditProjects = profile !== null && canEditProjects(profile.role);
  const [formState, setFormState] = useState<{ mode: 'create' } | { mode: 'edit'; project: LGUProject } | null>(null);
  const [reload, setReload] = useState(0);

  useEffect(() => {
    let active = true;
    if (reload === 0 && initialData) return; // already loaded on the server
    if (reload === 0) setIsLoadingData(true);
    fetchLGUProjects()
      .then((result) => {
        if (!active) return;
        setProjects(result.projects);
        setIsSampleData(result.isSampleData);
        setDataError(result.errorMessage);
        // Keep the open drawer showing the saved version of its project.
        setSelectedProject((current) => (current ? result.projects.find((p) => p.id === current.id) ?? current : current));
      })
      .finally(() => {
        if (active) setIsLoadingData(false);
      });
    return () => {
      active = false;
    };
  }, [reload]);

  /** The database is the authority; this only hides Edit on projects outside the person's region. */
  const canEditProject = (project: LGUProject) =>
    mayEditProjects && project.visibility !== undefined && canEditInRegion(profile!, project.region);

  useEffect(() => {
    if (initialModeParam === 'public') {
      setIsPublicMode(true);
      setActiveSection('transparency');
    } else if (
      initialSectionParam === 'projects' ||
      initialSectionParam === 'budget' ||
      initialSectionParam === 'overview'
    ) {
      setActiveSection(initialSectionParam);
    }
  }, [initialModeParam, initialSectionParam]);

  useEffect(() => {
    if (initialProjectParam) {
      const matched = projects.find((p) => p.id === initialProjectParam);
      if (matched) {
        setSelectedProject(matched);
      }
    }
  }, [initialProjectParam, projects]);

  const filteredProjects = useMemo(() => {
    const filtered = projects.filter((project) => {
      const matchesCategory =
        filters.category === 'All' || project.category === filters.category;
      const matchesStatus =
        filters.status === 'All' || project.status === filters.status;

      const query = filters.searchQuery.trim().toLowerCase();
      const matchesSearch =
        query === '' ||
        project.title.toLowerCase().includes(query) ||
        project.referenceCode.toLowerCase().includes(query) ||
        project.barangay.toLowerCase().includes(query) ||
        project.implementingOffice.toLowerCase().includes(query) ||
        project.category.toLowerCase().includes(query);

      return matchesCategory && matchesStatus && matchesSearch;
    });

    return [...filtered].sort((a, b) => {
      switch (sortBy) {
        case 'budget-desc':
          return b.allocatedBudget - a.allocatedBudget;
        case 'budget-asc':
          return a.allocatedBudget - b.allocatedBudget;
        case 'progress-desc':
          return b.progressPercentage - a.progressPercentage;
        case 'date-asc':
          return a.targetCompletionDate.localeCompare(b.targetCompletionDate);
        case 'title-asc':
          return a.title.localeCompare(b.title);
        default:
          return 0;
      }
    });
  }, [projects, filters, sortBy]);

  const summaryMetrics = useMemo(
    () => computeSummaryMetrics(filteredProjects),
    [filteredProjects]
  );

  const sectorBudgetBreakdown = useMemo(() => {
    return PROJECT_CATEGORIES.map((category) => {
      const categoryProjects = projects.filter(
        (p) => p.category === category
      );
      const allocated = categoryProjects.reduce(
        (sum, p) => sum + p.allocatedBudget,
        0
      );
      const disbursed = categoryProjects.reduce(
        (sum, p) => sum + p.disbursedBudget,
        0
      );
      return {
        category,
        projectCount: categoryProjects.length,
        allocated,
        disbursed,
        utilization:
          allocated > 0 ? Math.round((disbursed / allocated) * 100) : 0,
      };
    });
  }, [projects]);

  const handleResetFilters = () => {
    setFilters({
      searchQuery: '',
      category: 'All',
      status: 'All',
      barangay: 'All',
    });
  };

  const sectionMetadata: Record<
    'overview' | 'projects' | 'budget' | 'transparency',
    { title: string; description: string; breadcrumb: string }
  > = {
    overview: {
      title: 'Municipal Project Monitoring Dashboard',
      description:
        'Consolidated tracking of physical accomplishment, procurement stages, and financial allocations across priority local government programs.',
      breadcrumb: 'Monitoring Overview',
    },
    projects: {
      title: 'LGU Project Directory & Status Registry',
      description:
        'Search and filter individual infrastructure, education, health, and disaster resilience projects by sector, status, or barangay.',
      breadcrumb: 'Project Directory',
    },
    budget: {
      title: 'AIP Budget Allocation & Utilization Summary',
      description:
        'Sector-by-sector comparison of approved Annual Investment Program (AIP) appropriations and actual disbursed funds.',
      breadcrumb: 'Budget & Utilization',
    },
    transparency: {
      title: 'Public Transparency Portal — Bantay Proyekto',
      description:
        'Open-access citizen view of municipal infrastructure and community programs for public accountability and community oversight.',
      breadcrumb: 'Public Transparency Portal',
    },
  };

  const currentMeta = sectionMetadata[activeSection];

  return (
    <div className="min-h-screen flex bg-ground text-ink">
      {/* Reusable Sidebar Navigation */}
      <DashboardSidebar
        activeSection={activeSection}
        onSelectSection={(sec) => {
          setActiveSection(sec);
          if (sec === 'transparency') {
            setIsPublicMode(true);
          }
        }}
        selectedCategory={filters.category}
        onSelectCategory={(category: ProjectCategory | 'All') =>
          setFilters((prev) => ({ ...prev, category }))
        }
        isPublicMode={isPublicMode}
        mobileOpen={mobileSidebarOpen}
        onCloseMobile={() => setMobileSidebarOpen(false)}
      />

      {/* Main Workspace Area (Scrollable Right Pane) */}
      <div className="flex-1 flex flex-col min-w-0 lg:pl-64">
        <DashboardTopbar
          isPublicMode={isPublicMode}
          onToggleMode={(pub) => {
            setIsPublicMode(pub);
            setActiveSection(pub ? 'transparency' : 'overview');
          }}
          onOpenMobileSidebar={() => setMobileSidebarOpen(true)}
          activeSectionLabel={currentMeta.breadcrumb}
        />

        <main className="flex-1 p-4 sm:p-6 lg:p-8 max-w-7xl w-full mx-auto space-y-6">
          {/* Page Title & Description */}
          <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
            <div className="space-y-1">
              <h1 className="page-title text-[34px] sm:text-[42px] text-ink">
                {currentMeta.title}
              </h1>
              <p className="text-sm text-muted max-w-3xl leading-relaxed">
                {currentMeta.description}
              </p>
            </div>
            {mayEditProjects && !isPublicMode && !isSampleData && !isAdminRole(profile!.role) && !profile!.region && (
              <p role="note" className="max-w-xs rounded-xl border border-line bg-sunken px-3.5 py-2.5 text-[13px] leading-snug text-muted shrink-0">
                Your account has no region yet. Ask an administrator to assign one, then you can add and edit projects in it.
              </p>
            )}
            {mayEditProjects && !isPublicMode && !isSampleData && (isAdminRole(profile!.role) || profile!.region) && (
              <button
                type="button"
                onClick={() => setFormState({ mode: 'create' })}
                className="inline-flex items-center justify-center gap-2 h-11 px-5 rounded-full bg-ink text-on-ink text-sm font-semibold hover:bg-ink-soft transition-colors cursor-pointer shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-ink"
              >
                <Plus className="w-4 h-4" aria-hidden="true" /> Add project
              </button>
            )}
          </div>

          {/* Live-Data Disclosure: never blend sample/demo data in silently */}
          {!isLoadingData && isSampleData && (
            <div
              role="status"
              className="flex items-start gap-2.5 p-3.5 rounded-lg border border-warn-line bg-warn-soft text-xs text-warn-ink leading-relaxed"
            >
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-warn-ink" />
              <span>
                {!isSupabaseConfigured
                  ? 'Supabase is not connected in this environment — displaying bundled sample/demo data, not live LGU records.'
                  : dataError
                  ? 'Live LGU records could not be loaded right now — displaying bundled sample/demo data instead. Reload the page to try again.'
                  : 'Displaying bundled sample/demo data, not live LGU records.'}
              </span>
            </div>
          )}

          {isLoadingData ? (
            <div role="status" aria-busy="true">
              <span className="sr-only">Loading project records…</span>
              <WorkspaceSkeleton />
            </div>
          ) : (
            <>
              {/* KPI Summary Cards */}
              <SummaryCards metrics={summaryMetrics} />

              {/* Optional Sector Budget Breakdown when on Budget Section */}
              {activeSection === 'budget' && (
                <section
                  aria-label="Sector Budget Breakdown"
                  className="bg-surface border border-line rounded-card p-5 sm:p-6 space-y-4"
                >
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1">
                    <h2 className="font-display text-base font-bold text-ink">
                      Sector Appropriation &amp; Disbursement Breakdown
                      {isSampleData ? ' (Sample Data)' : ''}
                    </h2>
                    <span className="text-xs text-muted">
                      Click any sector to filter projects below
                    </span>
                  </div>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    {sectorBudgetBreakdown.map((item) => {
                      const isActive = filters.category === item.category;
                      return (
                        <button
                          key={item.category}
                          type="button"
                          onClick={() =>
                            setFilters((prev) => ({
                              ...prev,
                              category:
                                prev.category === item.category
                                  ? 'All'
                                  : item.category,
                            }))
                          }
                          className={`text-left p-4 rounded-lg border transition-all cursor-pointer ${
                            isActive
                              ? 'bg-ground border-accent'
                              : 'bg-surface border-line hover:border-muted'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2 text-xs text-muted">
                            <span className="font-semibold text-ink">
                              {item.category}
                            </span>
                            <span className="tabular-nums">
                              {item.projectCount} projects
                            </span>
                          </div>
                          <div className="mt-2 flex items-baseline justify-between gap-2 tabular-nums">
                            <span className="text-sm font-bold text-ink">
                              {formatPHP(item.allocated)}
                            </span>
                            <span className="text-xs text-[#16A34A] font-semibold">
                              {item.utilization}% disbursed (
                              {formatPHP(item.disbursed, true)})
                            </span>
                          </div>
                          <div className="mt-2.5 w-full h-1.5 bg-line rounded-full overflow-hidden">
                            <div
                              className="h-full bg-ink"
                              style={{ width: `${item.utilization}%` }}
                            />
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </section>
              )}

              {/* Search, Category/Status Filters, Sorting & View Switcher */}
              <ProjectFilters
                filters={filters}
                onSearchChange={(searchQuery) =>
                  setFilters((prev) => ({ ...prev, searchQuery }))
                }
                onCategoryChange={(category) =>
                  setFilters((prev) => ({ ...prev, category }))
                }
                onStatusChange={(status: ProjectStatus | 'All') =>
                  setFilters((prev) => ({ ...prev, status }))
                }
                onResetFilters={handleResetFilters}
                sortBy={sortBy}
                onSortChange={setSortBy}
                viewMode={viewMode}
                onViewModeChange={setViewMode}
                resultCount={filteredProjects.length}
                totalCount={projects.length}
              />

              {/* Project Display: Structured Table or Project Cards Grid */}
              {viewMode === 'table' ? (
                <ProjectTable
                  projects={filteredProjects}
                  onSelectProject={(project) => setSelectedProject(project)}
                  onResetFilters={handleResetFilters}
                />
              ) : (
                <ProjectCardGrid
                  projects={filteredProjects}
                  onSelectProject={(project) => setSelectedProject(project)}
                  onResetFilters={handleResetFilters}
                />
              )}
            </>
          )}
        </main>
      </div>

      {/* Project Details Slide-Over Drawer */}
      <ProjectDetailDrawer
        project={selectedProject}
        onClose={() => setSelectedProject(null)}
        staffUserId={profile?.id ?? null}
        onEdit={
          selectedProject && canEditProject(selectedProject)
            ? () => setFormState({ mode: 'edit', project: selectedProject })
            : undefined
        }
        canUpload={selectedProject ? canEditProject(selectedProject) : false}
        isAdmin={profile !== null && isAdminRole(profile.role)}
      />

      {formState && (
        <ProjectFormDialog
          mode={formState.mode}
          projectId={formState.mode === 'edit' ? formState.project.id : undefined}
          initial={formState.mode === 'edit' ? projectToFormValues(formState.project) : undefined}
          isAdmin={isAdminRole(profile!.role)}
          ownRegion={profile!.region}
          projectRegion={formState.mode === 'edit' ? formState.project.region ?? '' : ''}
          onClose={() => setFormState(null)}
          onSaved={() => {
            setFormState(null);
            setReload((n) => n + 1);
          }}
        />
      )}
    </div>
  );
}

export function DashboardOverview({ initialData }: { initialData?: ProjectsDataResult }) {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen flex items-center justify-center bg-ground text-sm font-medium text-muted">
          Loading LGU Tracker Monitoring Workspace...
        </div>
      }
    >
      <DashboardContent initialData={initialData} />
    </Suspense>
  );
}
