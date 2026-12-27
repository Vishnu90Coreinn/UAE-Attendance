import { useEffect, useState } from "react";
import { Download, HardDriveDownload, RefreshCw } from "lucide-react";
import { ApiError } from "../../api/client";
import { listBackups, startBackupDownload, type BackupList } from "../../api/backups";
import { useAuth } from "../../contexts/AuthContext";
import { Button, Card, EmptyState, LoadingState, PageHeader, Table, TableScroll, Td, THead, Th, TRow, notify } from "../../ui";
import { NoAccess } from "../auth/RequirePermission";
import { ActionFailure, LoadError } from "../workers/WorkersFeedback";

const WHEN = new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Dubai", day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit", hour12: false });

export function fileSize(bytes: number): string {
  const units = ["B", "KB", "MB", "GB", "TB"];
  let value = bytes;
  let unit = 0;
  while (value >= 1024 && unit < units.length - 1) { value /= 1024; unit++; }
  return `${unit ? value.toFixed(1) : value} ${units[unit]}`;
}

const failure = (error: unknown) => error instanceof ApiError ? error.message : "Something went wrong. Please try again.";

/** The server's backup files, each downloaded by the browser itself so that large ones can be paused and resumed. */
export function BackupsPage() {
  const { user } = useAuth();
  const administrator = user?.role === "Administrator";
  const [list, setList] = useState<BackupList | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [version, setVersion] = useState(0);

  useEffect(() => {
    if (!administrator) return;
    let cancelled = false;
    setLoadError(null);
    listBackups().then((l) => !cancelled && setList(l)).catch((e) => !cancelled && setLoadError(failure(e)));
    return () => { cancelled = true; };
  }, [administrator, version]);

  if (!administrator) return <NoAccess />;

  async function download(name: string) {
    setError(null);
    try {
      const { url } = await startBackupDownload(name);
      // A plain link, so the file goes straight to disk instead of through this page's memory.
      const link = document.createElement("a");
      link.href = url;
      link.download = name;
      link.click();
      notify.success("Download started. Follow it in your browser's downloads.");
    } catch (e) {
      setError(failure(e));
    }
  }

  return (
    <section className="space-y-4">
      <PageHeader title="Backups" description="Download the server's backup files. Keep downloaded copies somewhere only you can reach: they hold all pay and personal data."
        actions={<Button variant="secondary" icon={RefreshCw} onClick={() => setVersion((v) => v + 1)}>Refresh</Button>} />
      {error && <ActionFailure message={error} />}
      {loadError ? <LoadError message={loadError} onRetry={() => setVersion((v) => v + 1)} />
        : !list ? <LoadingState label="Loading backups..." />
        : list.files.length === 0 ? (
          <Card>
            <EmptyState icon={HardDriveDownload} title="No backups found"
              description={`${list.folderExists ? "Nothing is in" : "The server has no folder"} ${list.folder}. Backup files ending in .bak or .zip appear here.`} />
          </Card>
        ) : (
          <Card>
            <TableScroll>
              <Table aria-label="Backups">
                <THead>
                  <tr>
                    <Th>File</Th>
                    <Th className="max-md:hidden">Made</Th>
                    <Th className="max-md:hidden" align="right">Size</Th>
                    <Th align="right"><span className="sr-only">Download</span></Th>
                  </tr>
                </THead>
                <tbody>
                  {list.files.map((f) => (
                    <TRow key={f.name}>
                      <Td className="break-all font-medium text-ink-900">
                        {f.name}
                        <span className="block text-xs font-normal text-ink-600 md:hidden">{WHEN.format(new Date(f.modifiedUtc))} · {fileSize(f.sizeBytes)}</span>
                        {f.sha256 && <span className="block text-xs font-normal text-ink-500">SHA-256 {f.sha256}</span>}
                      </Td>
                      <Td className="whitespace-nowrap max-md:hidden">{WHEN.format(new Date(f.modifiedUtc))}</Td>
                      <Td className="whitespace-nowrap max-md:hidden" numeric>{fileSize(f.sizeBytes)}</Td>
                      <Td className="text-right">
                        {f.ready
                          ? <Button size="sm" variant="secondary" icon={Download} onClick={() => void download(f.name)} aria-label={`Download ${f.name}`}>Download</Button>
                          : <span className="text-sm text-ink-600">Still being written</span>}
                      </Td>
                    </TRow>
                  ))}
                </tbody>
              </Table>
            </TableScroll>
          </Card>
        )}
    </section>
  );
}
