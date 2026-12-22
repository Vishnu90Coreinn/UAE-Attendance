import { useState, type FormEvent } from "react";
import { Trash2 } from "lucide-react";
import { Dialog } from "../../components/Dialog";
import { TextField } from "../../components/TextField";
import { ApiError } from "../../api/client";
import { createProject, updateProject, type SiteProject } from "../../api/siteProgress";
import { Button, cx } from "../../ui";

interface ProjectDialogProps {
  open: boolean;
  /** The project being renamed or deactivated; omit to create one. */
  project?: SiteProject;
  onDone: (project: SiteProject) => void;
  onClose: () => void;
  /** Given only to people who may delete projects; the page asks for confirmation before anything is removed. */
  onDelete?: (project: SiteProject) => void;
}

/** Managers create, rename, deactivate and delete projects. A deactivated project keeps its reports but takes no new ones. */
export function ProjectDialog({ open, project, onDone, onClose, onDelete }: ProjectDialogProps) {
  return (
    <Dialog open={open} onClose={onClose} title={project ? "Edit project" : "New project"}>
      <ProjectForm project={project} onDone={onDone} onClose={onClose} onDelete={onDelete} />
    </Dialog>
  );
}

function ProjectForm({ project, onDone, onClose, onDelete }: Omit<ProjectDialogProps, "open">) {
  const [name, setName] = useState(project?.name ?? "");
  const [isActive, setIsActive] = useState(project?.isActive ?? true);
  const [isBalustrade, setIsBalustrade] = useState(project?.isBalustrade ?? false);
  const [typeError, setTypeError] = useState<string | undefined>();
  const [error, setError] = useState<string | undefined>();
  const [failure, setFailure] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (name.trim() === "") {
      setError("Enter the project name.");
      return;
    }
    setError(undefined);
    setTypeError(undefined);
    setFailure(null);
    setPending(true);
    try {
      const saved = project ? await updateProject(project.id, name.trim(), isActive, isBalustrade) : await createProject(name.trim(), isBalustrade);
      onDone(saved);
    } catch (caught) {
      if (caught instanceof ApiError && caught.fieldErrors?.name) setError(caught.fieldErrors.name[0]);
      else if (caught instanceof ApiError && caught.fieldErrors?.isBalustrade) setTypeError(caught.fieldErrors.isBalustrade[0]);
      else setFailure(caught instanceof ApiError ? caught.message : "Something went wrong. Please try again.");
    } finally {
      setPending(false);
    }
  }

  return (
    <form onSubmit={submit} noValidate className="space-y-4">
      <TextField label="Project name" value={name} onChange={(e) => setName(e.target.value)} error={error} maxLength={120} autoFocus />
      <fieldset>
        <legend className="text-sm font-medium text-ink-800">Project type</legend>
        <div className="mt-2 grid gap-2">
          {([[false, "Glass, shutters and frames", "Counted floor by floor, claimed in m²"], [true, "Balustrade", "Glass by apartment, claimed in running metres"]] as const).map(([value, title, hint]) => (
            <label key={title} className={cx("flex min-h-11 cursor-pointer items-start gap-3 rounded-lg border p-3 text-sm", isBalustrade === value ? "border-brand-600 bg-brand-50" : "border-line hover:bg-ink-50")}>
              <input type="radio" name="projectType" checked={isBalustrade === value} onChange={() => { setIsBalustrade(value); setTypeError(undefined); }} className="mt-0.5 size-4 accent-brand-600" />
              <span><span className="block font-medium text-ink-900">{title}</span><span className="text-ink-600">{hint}</span></span>
            </label>
          ))}
        </div>
        {typeError && <p role="alert" className="mt-1 text-sm text-danger">{typeError}</p>}
      </fieldset>
      {project && (
        <label className="flex min-h-11 items-center gap-3 text-sm text-ink-800">
          <input type="checkbox" className="size-5" checked={isActive} onChange={(e) => setIsActive(e.target.checked)} />
          Active (inactive projects take no new reports)
        </label>
      )}
      {failure && (
        <p role="alert" className="text-sm text-danger">
          {failure}
        </p>
      )}
      <div className="flex flex-wrap justify-end gap-2 pt-2">
        {project && onDelete && (
          <Button variant="ghost" icon={Trash2} className="mr-auto text-danger!" onClick={() => onDelete(project)} disabled={pending}>
            Delete project
          </Button>
        )}
        <Button variant="secondary" onClick={onClose} disabled={pending}>
          Cancel
        </Button>
        <Button type="submit" disabled={pending}>
          {project ? "Save project" : "Create project"}
        </Button>
      </div>
    </form>
  );
}
