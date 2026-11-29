'use client';

import { useState } from 'react';
import Card from '@/components/ui/Card';
import Button from '@/components/ui/Button';
import CancelButton from '@/components/ui/CancelButton';
import StatusBadge from '@/components/StatusBadge';
import PipelineTimeline from '@/components/PipelineTimeline';
import { cancelJob, retryJob } from '@/lib/api/jobs';

export default function JobStatusPanel({ job, onChanged }) {
  const [retrying, setRetrying] = useState(false);
  const [retryError, setRetryError] = useState(null);
  const isActive = !['completed', 'failed', 'cancelled'].includes(job.stateGroup);

  // CancelButton asks first and shows any error itself.
  async function handleCancel() {
    await cancelJob(job.id);
    onChanged?.();
  }

  async function handleRetry() {
    setRetrying(true);
    setRetryError(null);
    try {
      await retryJob(job.id);
      onChanged?.(); // the job is active again, so the page needs to start polling it
    } catch (err) {
      setRetryError(err.message || 'Could not retry this job. Please try again.');
    } finally {
      setRetrying(false);
    }
  }

  return (
    <Card className="p-4 sm:p-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <StatusBadge stateGroup={job.stateGroup} />
            {isActive && <span className="font-mono text-[12px] tabular text-steel">{job.progressPercent}%</span>}
          </div>
          {job.errorMessage && (
            <p role="alert" className="mt-2 max-w-md text-[13px] leading-relaxed text-tally">{job.errorMessage}</p>
          )}
          {retryError && (
            <p role="alert" className="mt-2 max-w-md text-[13px] leading-relaxed text-tally">{retryError}</p>
          )}
        </div>
        {isActive && (
          <CancelButton
            onCancel={handleCancel}
            question="Stop processing this video? This can’t be undone."
            confirmLabel="Yes, stop it"
            className="ml-auto"
          />
        )}
        {job.stateGroup === 'failed' && (
          <Button size="sm" onClick={handleRetry} loading={retrying} className="shrink-0">
            Retry
          </Button>
        )}
      </div>

      <div className="mt-8">
        <PipelineTimeline
          stateGroup={job.stateGroup}
          failed={job.stateGroup === 'failed'}
          cancelled={job.stateGroup === 'cancelled'}
        />
      </div>

      {job.stateGroup === 'failed' && (
        <p className="mt-6 text-center text-[12px] text-steel">
          Retry picks up where it stopped, so work that already finished isn&apos;t redone.
        </p>
      )}
    </Card>
  );
}
