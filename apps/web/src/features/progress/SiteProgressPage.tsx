import { useCallback, useEffect, useMemo, useState } from "react";
import { Clock, FileDown, FileSpreadsheet, HardHat, Pencil, Plus, Save, Search, SlidersHorizontal, Undo2 } from "lucide-react";
import { ApiError } from "../../api/client";
import {
  computeKpis,
  deleteProject,
  downloadReportCsv,
  downloadReportPdf,
  getReport,
  listProjects,
  saveReport,
  type SiteApartment,
  type SiteFloor,
  type SiteProject,
  type SiteReport,
} from "../../api/siteProgress";
import { useAuth } from "../../contexts/AuthContext";
import { can } from "../../permissions";
import { LoadingState, Button, Card, EmptyState, PageHeader, RowMenu, Select, cx } from "../../ui";
import { useIsDesktop } from "../../utils/useIsDesktop";
import { saveBlob } from "../payroll/downloadPdf";
import { ActionFailure, LoadError, SuccessRegion } from "../workers/WorkersFeedback";
import { BalustradeBoard } from "./BalustradeBoard";
import { FloorDialog } from "./FloorDialog";
import { ConfirmDialog } from "../../components/ConfirmDialog";
import { FloorList, type FloorRow } from "./FloorList";
import { ProgressHistory, ViewSwitch, type ProgressView } from "./ProgressHistory";
import { ProjectDialog } from "./ProjectDialog";
import { FloorAccordion, HandoverCard, ProgressSaveBar } from "./SiteProgressPhone";
import { Chip, ChipRow, PAGE_GAP, phoneButton, PhoneTitle } from "../../components/phoneUi";
import { SummaryBar } from "./SummaryBar";
import { PhoneToast } from "../../components/PhoneToast";
import { UnsavedChangesGuard } from "../../components/UnsavedChangesGuard";

type WirFilter = "all" | "approved" | "approvedComments" | "pending" | "rejected";
type CompletionFilter = "all" | "Completed" | "InProgress" | "NotStarted";
type AlignmentFilter = "all" | "Complete" | "UnderProcess" | "NotComplete";

function message(error: unknown): string {
  if (error instanceof ApiError) {
    if (error.fieldErrors) return Object.values(error.fieldErrors).flat().join(" ");
    return error.message;
  }
  return "Something went wrong. Please try again.";
}

/** When the report was last saved, in company time; falls back to the report's date. */
function lastUpdated(report: SiteReport): string {
  if (!report.updatedUtc) return report.date;
  return new Date(report.updatedUtc).toLocaleString("en-GB", {
    timeZone: "Asia/Dubai", day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit",
  });
}

const WARN_UNSAVED = "You have unsaved changes to this report. Leave without saving?";

export function SiteProgressPage({ guardNavigation = false }: { guardNavigation?: boolean } = {}) {
  const { user } = useAuth();
  const desktop = useIsDesktop();
  /** Supervisors, Managers and the Administrator enter progress; HR reads, prints and exports. */
  const canEdit = can(user, "progress.edit");
  const canSetup = can(user, "progress.apartments");
  const canExport = can(user, "progress.export");
  const canLock = can(user, "progress.lock");
  const canManage = can(user, "progress.projects");
  const canDelete = can(user, "progress.delete");

  const [projects, setProjects] = useState<SiteProject[] | null>(null);
  const [projectId, setProjectId] = useState<number | null>(null);
  const [report, setReport] = useState<SiteReport | null>(null);
  const [floors, setFloors] = useState<SiteFloor[]>([]);
  /** Balustrade apartments of the floors, saved with the report. */
  const [apartments, setApartments] = useState<SiteApartment[]>([]);
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [failure, setFailure] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [search, setSearch] = useState("");
  const [wirFilter, setWirFilter] = useState<WirFilter>("all");
  const [completionFilter, setCompletionFilter] = useState<CompletionFilter>("all");
  const [alignmentFilter, setAlignmentFilter] = useState<AlignmentFilter>("all");
  const [filtersOpen, setFiltersOpen] = useState(false);
  const activeFilters = [wirFilter, alignmentFilter, completionFilter].filter((v) => v !== "all").length;
  const [editing, setEditing] = useState<{ index: number | null } | null>(null);
  const [projectDialog, setProjectDialog] = useState<{ project?: SiteProject } | null>(null);
  /** What is waiting for a "yes": a saved floor or a whole project. */
  const [deletingFloor, setDeletingFloor] = useState<{ index: number; name: string } | null>(null);
  const [deletingProject, setDeletingProject] = useState<SiteProject | null>(null);
  const [deletePending, setDeletePending] = useState(false);
  /** True while a site note is being typed, so the floating save bar stays clear of the keyboard. */
  const [noting, setNoting] = useState(false);
  /** "history" is read-only; unsaved edits stay in memory behind it. */
  const [view, setView] = useState<ProgressView>("current");

  const project = projects?.find((p) => p.id === projectId) ?? null;
  /** A balustrade project shows floors, statuses and apartments as one board; other projects count frames, glass and shutters. */
  const isBalustrade = !!project?.isBalustrade;
  const dirty = useMemo(() => {
    if (!report) return false;
    if (!report.exists) return floors.length > 0 || apartments.length > 0;
    return JSON.stringify(floors) !== JSON.stringify(report.floors) || JSON.stringify(apartments) !== JSON.stringify(report.apartments ?? []);
  }, [floors, apartments, report]);

  /** How many floors differ from the saved report: edited, added or removed. */
  const changedFloors = useMemo(() => {
    if (!report) return 0;
    const saved = new Map(report.floors.map((f) => [f.floor, JSON.stringify(f)]));
    const edited = floors.filter((f) => saved.get(f.floor) !== JSON.stringify(f)).length;
    const gone = report.floors.filter((b) => !floors.some((f) => f.floor === b.floor)).length;
    return edited + gone;
  }, [floors, report]);

  /** How many apartments differ from the saved report: added, edited or removed. */
  const changedApartments = useMemo(() => {
    const key = (a: SiteApartment) => `${a.floor.toLowerCase()}|${a.apartment.toLowerCase()}`;
    const saved = new Map((report?.apartments ?? []).map((a) => [key(a), JSON.stringify(a)]));
    const edited = apartments.filter((a) => saved.get(key(a)) !== JSON.stringify(a)).length;
    return edited + (report?.apartments ?? []).filter((b) => !apartments.some((a) => key(a) === key(b))).length;
  }, [apartments, report]);

  const loadProjects = useCallback(async () => {
    try {
      const list = await listProjects(canManage);
      setProjects(list);
      setProjectId((current) => (current !== null && list.some((p) => p.id === current) ? current : (list.find((p) => p.isActive) ?? list[0])?.id ?? null));
    } catch (error) {
      setLoadError(message(error));
    }
  }, [canManage]);

  useEffect(() => {
    void loadProjects();
  }, [loadProjects]);

  const load = useCallback(async () => {
    if (projectId === null) return;
    setLoading(true);
    setLoadError(null);
    try {
      const loaded = await getReport(projectId);
      setReport(loaded);
      setFloors(loaded.floors);
      setApartments(loaded.apartments ?? []);
    } catch (error) {
      setReport(null);
      setLoadError(message(error));
    } finally {
      setLoading(false);
    }
  }, [projectId]);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    if (!dirty) return;
    const warn = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);

  /** Asks before throwing away unsaved edits when the project changes. */
  function guarded(change: () => void) {
    if (dirty && !window.confirm(WARN_UNSAVED)) return;
    setSuccess(null);
    setFailure(null);
    change();
  }

  const kpis = useMemo(() => computeKpis(floors), [floors]);
  const rows: FloorRow[] = useMemo(() => {
    const term = search.trim().toLowerCase();
    return floors
      .map((floor, index) => ({ floor, index }))
      .filter(({ floor }) => {
        if (term && !floor.floor.toLowerCase().includes(term)) return false;
        const approved = floor.wirStatus === "Approved" || floor.wirStatus === "ApprovedWithComments";
        if (wirFilter === "approved" && floor.wirStatus !== "Approved") return false;
        if (wirFilter === "approvedComments" && floor.wirStatus !== "ApprovedWithComments") return false;
        if (wirFilter === "pending" && approved) return false;
        if (wirFilter === "rejected" && floor.wirStatus !== "Rejected") return false;
        if (alignmentFilter !== "all" && floor.alignment !== alignmentFilter) return false;
        return completionFilter === "all" || floor.completion === completionFilter;
      });
  }, [floors, search, wirFilter, completionFilter, alignmentFilter]);

  async function save() {
    if (projectId === null) return;
    setSaving(true);
    setFailure(null);
    setSuccess(null);
    try {
      const saved = await saveReport(projectId, floors, apartments);
      setReport(saved);
      setFloors(saved.floors);
      setApartments(saved.apartments ?? []);
      setSuccess("Report saved.");
    } catch (error) {
      setFailure(message(error));
    } finally {
      setSaving(false);
    }
  }

  /**
   * A floor that was never saved just leaves the draft. A saved one is deleted for good, so it is confirmed first and the
   * report is saved straight away: nobody has to know about a second "Save report" step.
   */
  function askDeleteFloor(index: number) {
    const next = floors.filter((_, i) => i !== index);
    setSuccess(null);
    setFailure(null);
    if (report?.floors.every((saved) => next.some((f) => f.floor === saved.floor))) {
      setFloors(next);
      setApartments((current) => current.filter((a) => next.some((f) => f.floor === a.floor)));
    } else setDeletingFloor({ index, name: floors[index].floor });
  }

  async function confirmDeleteFloor() {
    if (projectId === null || !deletingFloor) return;
    setDeletePending(true);
    try {
      const kept = floors.filter((_, i) => i !== deletingFloor.index);
      const saved = await saveReport(projectId, kept, apartments.filter((a) => kept.some((f) => f.floor === a.floor)));
      setReport(saved);
      setFloors(saved.floors);
      setApartments(saved.apartments ?? []);
      setSuccess(`Deleted ${deletingFloor.name}.`);
    } catch (error) {
      setFailure(message(error));
    } finally {
      setDeletePending(false);
      setDeletingFloor(null);
    }
  }

  async function confirmDeleteProject() {
    if (!deletingProject) return;
    setDeletePending(true);
    setSuccess(null);
    setFailure(null);
    try {
      await deleteProject(deletingProject.id);
      setReport(null);
      setFloors([]);
      setApartments([]);
      setSuccess(`Deleted ${deletingProject.name}.`);
      await loadProjects();
    } catch (error) {
      setFailure(message(error));
    } finally {
      setDeletePending(false);
      setDeletingProject(null);
    }
  }

  async function download(kind: "pdf" | "csv") {
    if (projectId === null || !report) return;
    setFailure(null);
    try {
      const blob = kind === "pdf" ? await downloadReportPdf(projectId) : await downloadReportCsv(projectId);
      const stem = report.projectName.replace(/[^A-Za-z0-9-]+/g, "_").replace(/^_+|_+$/g, "");
      saveBlob(blob, `SiteProgress_${stem}_${report.date}.${kind}`);
    } catch (error) {
      setFailure(message(error));
    }
  }

  function applyFloor(floor: SiteFloor) {
    if (!editing) return;
    // A renamed floor takes its apartments with it.
    if (editing.index !== null && floors[editing.index].floor !== floor.floor) {
      const was = floors[editing.index].floor;
      setApartments((current) => current.map((a) => (a.floor === was ? { ...a, floor: floor.floor } : a)));
    }
    setFloors((current) => (editing.index === null ? [...current, floor] : current.map((f, i) => (i === editing.index ? floor : f))));
    setEditing(null);
    setSuccess(null);
  }

  const takenNames = floors.filter((_, i) => i !== editing?.index).map((f) => f.floor);

  function changeFloor(index: number, patch: Partial<SiteFloor>) {
    setFloors((current) => current.map((f, i) => (i === index ? { ...f, ...patch } : f)));
    setSuccess(null);
  }

  const board = (
    <BalustradeBoard
      key={projectId}
      floors={floors}
      apartments={apartments}
      canEdit={canEdit}
      canSetup={canSetup}
      canLock={canLock}
      onFloorChange={changeFloor}
      onAddFloor={(floor) => {
        setFloors((current) => [...current, { floor, frames: 0, glass: 0, shutters: 0, alignment: "NotComplete", completion: "NotStarted", wirStatus: "Pending", remarks: "" }]);
        setSuccess(null);
      }}
      onRenameFloor={(index) => setEditing({ index })}
      onDeleteFloor={askDeleteFloor}
      onApartmentsChange={(next) => { setApartments(next); setSuccess(null); }}
      onNoteFocus={setNoting}
    />
  );

  const toolbar = (
    <div className="payroll-controls flex flex-wrap items-center gap-2 p-3 sm:p-4">
      <div className="relative w-full sm:w-auto sm:min-w-56 sm:flex-1">
        <label htmlFor="floor-search" className="sr-only">
          Search floors
        </label>
        <Search aria-hidden="true" size={16} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
        <input
          id="floor-search"
          type="search"
          className="h-11 w-full rounded-xl border border-slate-200 bg-slate-50 pl-9 pr-3 text-sm placeholder:text-slate-500 focus:bg-white focus-visible:outline-2 focus-visible:outline-brand-500/40 md:h-10"
          placeholder="Search floor designation"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
      </div>
      <button
        type="button"
        className="flex min-h-11 flex-1 items-center justify-center gap-2 rounded-xl border border-slate-200 px-3 text-sm font-medium text-slate-700 hover:bg-slate-50 sm:hidden"
        aria-expanded={filtersOpen}
        onClick={() => setFiltersOpen((v) => !v)}
      >
        <SlidersHorizontal aria-hidden="true" size={16} />
        {activeFilters > 0 ? `Filters (${activeFilters})` : "Filters"}
      </button>
      <div className={cx("w-full flex-wrap items-center gap-2", filtersOpen ? "flex" : "hidden", "sm:contents")}>
        <div className="w-full sm:w-auto">
          <Select hideLabel label="WIR status" value={wirFilter} onChange={(e) => setWirFilter(e.target.value as WirFilter)}>
            <option value="all">All WIR statuses</option>
            <option value="approved">Approved only</option>
            <option value="approvedComments">Approved with comments</option>
            <option value="pending">Pending / unapproved</option>
            <option value="rejected">Rejected only</option>
          </Select>
        </div>
        <div className="w-full sm:w-auto">
          <Select hideLabel label="Alignment" value={alignmentFilter} onChange={(e) => setAlignmentFilter(e.target.value as AlignmentFilter)}>
            <option value="all">All alignment levels</option>
            <option value="Complete">Complete</option>
            <option value="UnderProcess">Under process</option>
            <option value="NotComplete">Not complete</option>
          </Select>
        </div>
        <div className="w-full sm:w-auto">
          <Select hideLabel label="Completion" value={completionFilter} onChange={(e) => setCompletionFilter(e.target.value as CompletionFilter)}>
            <option value="all">All completion levels</option>
            <option value="Completed">Completed</option>
            <option value="InProgress">In progress</option>
            <option value="NotStarted">Not started</option>
          </Select>
        </div>
      </div>
      {canEdit && (
        <Button icon={Plus} className="flex-1 sm:flex-none" onClick={() => setEditing({ index: null })}>
          Add floor
        </Button>
      )}
    </div>
  );

  const listContent =
    rows.length === 0 ? (
      <div className={desktop ? "" : "rounded-2xl border border-slate-200/80 bg-white shadow-sm"}>
        <EmptyState
          icon={HardHat}
          title={floors.length === 0 ? "No floors in this report" : "No matching floors"}
          description={floors.length === 0 ? (canEdit ? "Add a floor to start the report." : "Nothing has been recorded yet.") : "Change the search or the filters."}
        />
      </div>
    ) : (
      <FloorList
        rows={rows}
        desktop={desktop}
        canEdit={canEdit}
        canLock={canLock}
        onChange={changeFloor}
        onEdit={(index) => setEditing({ index })}
        onDelete={askDeleteFloor}
      />
    );

  const dialogs = (
    <>
      <FloorDialog open={editing !== null} floor={editing?.index != null ? floors[editing.index] : undefined} takenNames={takenNames} hideCounts={isBalustrade} onSave={applyFloor} onClose={() => setEditing(null)} />
      <ProjectDialog
        open={projectDialog !== null}
        project={projectDialog?.project}
        onClose={() => setProjectDialog(null)}
        onDone={(saved) => {
          setProjectDialog(null);
          setSuccess("Project saved.");
          setProjectId(saved.id);
          void loadProjects();
        }}
        onDelete={
          canDelete
            ? (target) => {
                setProjectDialog(null);
                setDeletingProject(target);
              }
            : undefined
        }
      />
      <ConfirmDialog
        open={deletingFloor !== null}
        title="Delete floor?"
        message={`${deletingFloor?.name ?? "This floor"}${apartments.some((a) => a.floor === deletingFloor?.name) ? " and its apartments are" : " is"} removed from the report straight away. Earlier days keep ${apartments.some((a) => a.floor === deletingFloor?.name) ? "them" : "it"} in their history.${dirty ? " Your other unsaved changes are saved with it." : ""}`}
        confirmLabel="Delete floor"
        pending={deletePending}
        onConfirm={() => void confirmDeleteFloor()}
        onCancel={() => setDeletingFloor(null)}
      />
      <ConfirmDialog
        open={deletingProject !== null}
        title="Delete project?"
        message={`${deletingProject?.name ?? "This project"} and all its daily reports are deleted for good. To keep the reports, mark the project inactive instead.`}
        confirmLabel="Delete project"
        pending={deletePending}
        onConfirm={() => void confirmDeleteProject()}
        onCancel={() => setDeletingProject(null)}
      />
    </>
  );

  if (projects === null && !loadError) {
    return (
      <LoadingState label="Loading..." withCards />
    );
  }

  if (!desktop) {
    const staleDays = report?.exists && report.updatedUtc ? Math.floor((Date.now() - Date.parse(report.updatedUtc)) / 86_400_000) : 0;
    const count = (test: (floor: SiteFloor) => boolean) => floors.filter(test).length;
    const wirOpen = (floor: SiteFloor) => floor.wirStatus !== "Approved" && floor.wirStatus !== "ApprovedWithComments";
    const chips: { label: string; on: boolean; n: number; toggle: () => void }[] = [
      {
        label: "All",
        on: completionFilter === "all" && wirFilter === "all",
        n: floors.length,
        toggle: () => {
          setCompletionFilter("all");
          setWirFilter("all");
        },
      },
      { label: "Not started", on: completionFilter === "NotStarted", n: count((f) => f.completion === "NotStarted"), toggle: () => setCompletionFilter(completionFilter === "NotStarted" ? "all" : "NotStarted") },
      { label: "In progress", on: completionFilter === "InProgress", n: count((f) => f.completion === "InProgress"), toggle: () => setCompletionFilter(completionFilter === "InProgress" ? "all" : "InProgress") },
      { label: "Completed", on: completionFilter === "Completed", n: count((f) => f.completion === "Completed"), toggle: () => setCompletionFilter(completionFilter === "Completed" ? "all" : "Completed") },
      { label: "WIR open", on: wirFilter === "pending", n: count(wirOpen), toggle: () => setWirFilter(wirFilter === "pending" ? "all" : "pending") },
    ];
    const menuItems = [
      ...(canExport && view === "current" && report?.exists
        ? [
            { label: "Download PDF", icon: FileDown, onSelect: () => void download("pdf") },
            { label: "Download CSV", icon: FileSpreadsheet, onSelect: () => void download("csv") },
          ]
        : []),
      ...(canManage
        ? [
            { label: "New project", icon: Plus, onSelect: () => setProjectDialog({}) },
            ...(project ? [{ label: "Edit project", icon: Pencil, onSelect: () => setProjectDialog({ project }) }] : []),
          ]
        : []),
    ];

    return (
      <section className={cx("min-w-0", PAGE_GAP, canEdit && dirty && !noting && "pb-28")}>
        {guardNavigation && <UnsavedChangesGuard dirty={dirty} pending={saving} subject="site progress changes" />}
        <div className="space-y-2">
          <PhoneTitle
            title="Site Progress"
            actions={menuItems.length > 0 ? <RowMenu label="More actions" items={menuItems} className="shrink-0" /> : undefined}
          />
          {report && (
            <p role="status" className="text-[0.8125rem] leading-snug text-ink-600">
              {report.exists ? `Last updated by ${report.updatedBy} on ${lastUpdated(report)}` : "Nothing saved for this project yet."}
              {staleDays >= 2 && (
                <span className="ml-2 inline-flex items-center gap-1 whitespace-nowrap rounded-full bg-amber-100 px-2 py-0.5 text-xs font-semibold text-amber-900">
                  <Clock aria-hidden="true" size={12} />
                  {staleDays} days ago
                </span>
              )}
            </p>
          )}
        </div>

        {loadError && <LoadError message={loadError} onRetry={() => void (projects ? load() : loadProjects())} />}
        {projects && projects.length === 0 && !loadError && (
          <Card>
            <EmptyState
              icon={HardHat}
              title="No projects yet"
              description={canManage ? "Create the first project to start recording progress." : "A manager needs to create a project first."}
              action={canManage ? <Button icon={Plus} onClick={() => setProjectDialog({})}>New project</Button> : undefined}
            />
          </Card>
        )}

        {projects && projects.length > 0 && (
          <>
            {projects.length === 1 ? (
              <p className="flex min-h-12 items-center gap-2 rounded-2xl border border-line bg-white px-4 text-base font-semibold text-ink-900 shadow-card">
                <HardHat aria-hidden="true" size={18} className="shrink-0 text-brand-700" />
                <span className="sr-only">Project: </span>
                {projects[0].name}
              </p>
            ) : (
              <div>
                <label htmlFor="project-select" className="sr-only">
                  Project
                </label>
                <select
                  id="project-select"
                  value={projectId ?? ""}
                  onChange={(e) => guarded(() => setProjectId(Number(e.target.value)))}
                  className="block min-h-12 w-full rounded-2xl border border-line bg-white px-4 text-base font-semibold text-ink-900 shadow-card focus-visible:outline-2 focus-visible:outline-brand-500/40"
                >
                  {projects.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                      {p.isActive ? "" : " (inactive)"}
                    </option>
                  ))}
                </select>
              </div>
            )}

            {failure && <ActionFailure message={failure} />}
            <ViewSwitch view={view} onChange={setView} />
            {view === "history" && projectId !== null && <ProgressHistory key={projectId} projectId={projectId} projectName={project?.name ?? ""} balustrade={isBalustrade} />}
            {view === "current" && loading && !report && <LoadingState label="Loading report..." rows={5} />}

            {view === "current" && report && (
              <>
                {isBalustrade ? board : (
                  <>
                    <HandoverCard kpis={kpis} floorCount={floors.length} />

                    {floors.length > 8 && (
                      <div className="relative">
                        <label htmlFor="floor-search" className="sr-only">
                          Search floors
                        </label>
                        <Search aria-hidden="true" size={20} className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-ink-500" />
                        <input
                          id="floor-search"
                          type="search"
                          value={search}
                          onChange={(e) => setSearch(e.target.value)}
                          placeholder="Search floors"
                          className="block min-h-12 w-full rounded-2xl border border-line bg-white pl-11 pr-4 text-base text-ink-900 shadow-card placeholder:text-ink-500 focus-visible:outline-2 focus-visible:outline-brand-500/30"
                        />
                      </div>
                    )}
                    {floors.length > 0 && (
                      <ChipRow label="Filter floors">
                        {chips.map((item) => (
                          <Chip key={item.label} on={item.on} count={item.n} onClick={item.toggle}>
                            {item.label}
                          </Chip>
                        ))}
                      </ChipRow>
                    )}

                    {rows.length === 0 ? (
                      <div className="rounded-3xl border border-line bg-white shadow-card">
                        <EmptyState
                          icon={HardHat}
                          title={floors.length === 0 ? "No floors in this report" : "No matching floors"}
                          description={floors.length === 0 ? (canEdit ? "Add a floor to start the report." : "Nothing has been recorded yet.") : "Change the search or the filters."}
                          action={
                            canEdit && floors.length === 0 ? (
                              <Button icon={Plus} onClick={() => setEditing({ index: null })}>
                                Add floor
                              </Button>
                            ) : undefined
                          }
                        />
                      </div>
                    ) : (
                      <FloorAccordion
                        rows={rows}
                        canEdit={canEdit}
                        canLock={canLock}
                   
                        onChange={changeFloor}
                        onEdit={(index) => setEditing({ index })}
                        onNoteFocus={setNoting}
                        onDelete={askDeleteFloor}
                      />
                    )}

                    {canEdit && floors.length > 0 && (
                      <button
                        type="button"
                        onClick={() => setEditing({ index: null })}
                        className={phoneButton("secondary", "md", "w-full")}
                      >
                        <Plus aria-hidden="true" size={18} />
                        Add floor
                      </button>
                    )}
                  </>
                )}

                {canEdit && dirty && !noting && (
                  <ProgressSaveBar
                    changed={changedFloors}
                    apartmentsChanged={changedApartments}
                    saving={saving}
                    canSave={floors.length > 0}
                    onDiscard={() => { setFloors(report.floors); setApartments(report.apartments ?? []); }}
                    onSave={() => void save()}
                  />
                )}
                <PhoneToast message={success} lift={canEdit && dirty && !noting} onDone={() => setSuccess(null)} />
              </>
            )}
          </>
        )}

        {dialogs}
      </section>
    );
  }

  return (
    <div className="payroll-page">
      {guardNavigation && <UnsavedChangesGuard dirty={dirty} pending={saving} subject="site progress changes" />}
      <div className="payroll-controls">
        <PageHeader
          title="Site Progress"
          description={view === "history" ? "What was recorded on each day, and the total for the month." : isBalustrade ? "Balustrade: each floor's statuses and apartments in one place." : "Current installation, alignment and inspection (WIR) status for each floor."}
          actions={
            canExport && view === "current" && report?.exists ? (
              <>
                <Button variant="secondary" icon={FileDown} onClick={() => void download("pdf")}>
                  PDF
                </Button>
                <Button variant="secondary" icon={FileSpreadsheet} onClick={() => void download("csv")}>
                  CSV
                </Button>
              </>
            ) : undefined
          }
        />
      </div>

      {loadError && <LoadError message={loadError} onRetry={() => void (projects ? load() : loadProjects())} />}
      {projects && projects.length === 0 && !loadError && (
        <Card>
          <EmptyState
            icon={HardHat}
            title="No projects yet"
            description={canManage ? "Create the first project to start recording progress." : "A manager needs to create a project first."}
            action={canManage ? <Button icon={Plus} onClick={() => setProjectDialog({})}>New project</Button> : undefined}
          />
        </Card>
      )}

      {projects && projects.length > 0 && (
        <>
          <div className="payroll-controls mb-4 flex flex-wrap items-end justify-between gap-x-6 gap-y-2">
            <div className="flex w-full items-end gap-2 sm:w-auto">
              <div className="min-w-0 flex-1 sm:w-72 sm:flex-none">
                  <Select
                    label="Project"
                    value={projectId ?? ""}
                    onChange={(e) => guarded(() => setProjectId(Number(e.target.value)))}
                  >
                    {projects.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name}
                        {p.isActive ? "" : " (inactive)"}
                      </option>
                    ))}
                  </Select>
                </div>
                {canManage && (
                  <>
                    <Button variant="secondary" icon={Plus} aria-label="New project" title="New project" onClick={() => setProjectDialog({})} />
                    {project && (
                      <Button variant="secondary" icon={Pencil} aria-label="Edit project" title="Edit project" onClick={() => setProjectDialog({ project })} />
                    )}
                  </>
                )}
            </div>
            {report && (
              <p role="status" className="pb-2.5 text-sm text-ink-600">
                {report.exists ? `Last updated by ${report.updatedBy} on ${lastUpdated(report)}` : "Nothing saved for this project yet."}
              </p>
            )}
          </div>

          <div className="hidden print:block">
            <h1 className="text-xl font-semibold">Site Progress Report</h1>
            <p className="text-sm">
              {report?.projectName}
              {report?.exists ? ` - last updated ${lastUpdated(report)}` : ""}
            </p>
          </div>

          <SuccessRegion message={success} />
          {failure && <ActionFailure message={failure} />}

          <div className="payroll-controls mb-4">
            <ViewSwitch view={view} onChange={setView} />
          </div>
          {view === "history" && projectId !== null && <ProgressHistory key={projectId} projectId={projectId} projectName={project?.name ?? ""} balustrade={isBalustrade} />}

          {view === "current" && loading && !report && (
            <LoadingState label="Loading report..." rows={5} />
          )}

          {view === "current" && report && (
            <div className={cx("payroll-report", canEdit && dirty && "pb-24")}>
              {isBalustrade ? board : (
                <>
                  <SummaryBar kpis={kpis} floorCount={floors.length} />

                  {desktop ? (
                    <section className="overflow-hidden rounded-2xl border border-slate-200/80 bg-white shadow-sm">
                      <div className="border-b border-slate-100">{toolbar}</div>
                      {listContent}
                    </section>
                  ) : (
                    <>
                      <div className="payroll-controls mb-3 rounded-2xl border border-slate-200/80 bg-white shadow-sm">{toolbar}</div>
                      {listContent}
                    </>
                  )}
                </>
              )}

              {canEdit &&
                (dirty ? (
                  <div className="payroll-controls sticky bottom-20 z-20 mt-4 flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-slate-900 px-4 py-3 text-white shadow-xl md:bottom-4">
                    <p role="status" className="text-sm font-medium">
                      Unsaved changes
                    </p>
                    <div className="flex flex-wrap gap-2">
                      <Button variant="secondary" icon={Undo2} onClick={() => { setFloors(report.floors); setApartments(report.apartments ?? []); }} disabled={saving}>
                        Discard changes
                      </Button>
                      <Button icon={Save} onClick={() => void save()} disabled={saving || floors.length === 0}>
                        Save report
                      </Button>
                    </div>
                  </div>
                ) : (
                  <p role="status" className="payroll-controls mt-3 text-sm text-slate-500">
                    {report.exists ? `Saved by ${report.updatedBy}` : "Not saved yet"}
                  </p>
                ))}

              <div className="mt-16 hidden grid-cols-3 gap-8 text-center text-xs print:grid">
                {["Site Engineer / Subcontractor", "QA/QC Inspector", "Consultant Approval"].map((role) => (
                  <div key={role} className="border-t border-black pt-2">
                    <p className="font-semibold">{role}</p>
                    <p>Signature &amp; Date</p>
                  </div>
                ))}
              </div>
            </div>
          )}
        </>
      )}

      {dialogs}
    </div>
  );
}
