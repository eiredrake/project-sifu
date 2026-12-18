import { useEffect, useRef, useState, type ReactElement } from 'react';
import { ImageDialog } from '../engine/controls/imagePicker/ImagePickerView';
import { applyUpdate, fetchRelease, prepareUpdate, runningRelease, type Release } from './releaseUpdates';
import './updateDialog.css';

type Check = { status: 'checking' } | { status: 'ready'; release: Release } |
  { status: 'failed'; message: string };

type Prepared = { worker: ServiceWorker; buildId: string };

/** Lists the running and offered releases and coordinates an explicit shell update. */
export function UpdateDialog({ gameplayBusy, moduleNames, onClose }: {
  readonly gameplayBusy: boolean;
  readonly moduleNames: readonly { readonly id: string; readonly name: string }[];
  readonly onClose: () => void;
}): ReactElement {
  const [check, setCheck] = useState<Check>({ status: 'checking' });
  const [updating, setUpdating] = useState(false);
  const [prepared, setPrepared] = useState<Prepared>();
  const activating = useRef(false);

  /** Reports the failure and leaves the running shell available. */
  function reportFailure(error: unknown): void {
    setPrepared(undefined);
    setUpdating(false);
    setCheck({ status: 'failed', message: error instanceof Error ? error.message : 'Update failed.' });
  }

  useEffect(() => {
    if (check.status !== 'checking') return;
    let mounted = true;
    void fetchRelease().then(
      (release) => { if (mounted) setCheck({ status: 'ready', release }); },
      (error: unknown) => { if (mounted) reportFailure(error); },
    );
    return () => { mounted = false; };
  }, [check.status]);

  useEffect(() => {
    // Animated rolls and library writes settle before activation. Manual prompts are already saved.
    if (!prepared || gameplayBusy || activating.current) return;
    activating.current = true;
    void applyUpdate(prepared.worker, prepared.buildId).catch((error: unknown) => {
      activating.current = false;
      reportFailure(error);
    });
  }, [prepared, gameplayBusy]);

  const deployed = check.status === 'ready' ? check.release : undefined;
  const hasUpdate = deployed !== undefined && deployed.buildId !== runningRelease.buildId;
  const moduleIds = new Set([
    ...runningRelease.modules.map(({ id }) => id), ...(deployed?.modules.map(({ id }) => id) ?? []),
  ]);

  return <ImageDialog title="Check for Updates" className="update-dialog" busy={updating}
    onClose={onClose}>
    <dl className="update-versions">
      <div>
        <dt>Project Sifu</dt>
        <dd>{runningRelease.version}{hasUpdate && ' → ' + deployed.version}</dd>
      </div>
      <div>
        <dt>Build ID</dt>
        <dd>{runningRelease.buildId}{hasUpdate && ' → ' + deployed.buildId}</dd>
      </div>
      {[...moduleIds].map((id) => {
        const current = runningRelease.modules.find((item) => item.id === id)?.version;
        const next = deployed?.modules.find((item) => item.id === id)?.version;
        return <div key={id}>
          <dt>{moduleNames.find((module) => module.id === id)?.name ?? id}</dt>
          <dd>{current ?? 'Not bundled'}{hasUpdate && current !== next && ' → ' + (next ?? 'Not bundled')}</dd>
        </div>;
      })}
    </dl>
    <p role="status">
      {updating ? prepared && gameplayBusy ? 'Waiting for the current action to finish…' : 'Preparing update…'
        : check.status === 'checking' ? 'Checking for updates…'
        : check.status === 'failed' ? 'Could not check or apply the update. ' + check.message
        : hasUpdate ? 'Update available' : 'Up to date'}
    </p>
    <div className="update-actions">
      {check.status === 'failed' && <button type="button"
        onClick={() => setCheck({ status: 'checking' })}>Retry</button>}
      {hasUpdate && !updating && <>
        <button type="button" onClick={() => {
          setUpdating(true);
          void prepareUpdate(deployed.buildId).then(
            (worker) => setPrepared({ worker, buildId: deployed.buildId }), reportFailure,
          );
        }}>Update Now</button>
        <button type="button" onClick={onClose}>Later</button>
      </>}
    </div>
  </ImageDialog>;
}
