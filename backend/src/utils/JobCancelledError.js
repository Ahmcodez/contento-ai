/**
 * Thrown when a pipeline stage (or a URL-import stage) tries to move something the user has cancelled. A cancelled job
 * is final: stages that were already queued or running when Cancel was pressed must stop
 * instead of carrying the job on (or turning it back into COMPLETED). The worker wrapper
 * treats this as "stop quietly": not a failure, not retried.
 */
class JobCancelledError extends Error {
  constructor(jobId, kind = 'Processing job') {
    super(`${kind} ${jobId} was cancelled`);
    this.name = 'JobCancelledError';
    this.jobId = jobId;
  }
}

module.exports = JobCancelledError;
